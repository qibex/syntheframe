import type { Database } from "bun:sqlite";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  DEFAULT_CHARACTER_RIGS,
  MIN_VIDEO_DURATION_SEC,
  buildScopedLineKey,
  extractEpisodeScenes,
  resolveEpisodeTimeline,
  type CharacterRig,
  type EpisodeDsl,
  type LineAudioMeta,
} from "@syntheframe/dsl";
import { resolveWorkspaceAssetsDir } from "./asset-storage";
import { resolveCacheDir, syncSingleBeat } from "./beat-sync";
import {
  composeFinalEpisodeMp4,
  composePipedFramesEpisodeMp4,
} from "./ffmpeg-composer";
import {
  renderStageFramesWithChromium,
  type HeadlessStageAssetBundle,
} from "./headless-compositor";
import {
  detectRenderCapabilities,
  formatCapabilitiesSummary,
} from "./render-capabilities";
import {
  buildMasterAudioTracks,
  generateHyperFramesAss,
  type AssCharacterProfile,
} from "./hyperframes-ass";

export type RenderStepName =
  | "tts"
  | "whisper"
  | "rhubarb"
  | "hyperframes"
  | "ffmpeg"
  | "done";

export interface RenderJobRecord {
  id: string;
  episode_id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  step: RenderStepName;
  progress: number;
  logs_text: string;
  output_path: string | null;
  error_text: string | null;
  created_at: string;
  updated_at: string;
}

export interface RenderJobTtsOptions {
  provider?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export function resolveRendersDir(dbPath: string): string {
  if (process.env.SYNTHEFRAME_RENDERS_DIR) return process.env.SYNTHEFRAME_RENDERS_DIR;
  if (dbPath === ":memory:") return resolve("/tmp/syntheframe-test-renders");
  return join(dirname(dbPath), "renders");
}

/** Мінімальна тривалість готового MP4 (за замовчуванням 61с; env override для тестів). */
export function resolveMinRenderDurationSec(): number {
  const raw = process.env.SYNTHEFRAME_MIN_RENDER_DURATION_SEC;
  if (raw !== undefined && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.max(0, parsed);
  }
  return MIN_VIDEO_DURATION_SEC;
}

const nowStamp = (): string => new Date().toTimeString().slice(0, 8);

function createAbortError(): Error {
  const err = new Error("Рендер скасовано");
  err.name = "AbortError";
  return err;
}

/** Однопотоковий воркер черги рендеру (суворо 1 задача за раз під 8 ГБ RAM). */
export class SingleThreadRenderQueue {
  private activePromise: Promise<void> | null = null;
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly jobTtsOptions = new Map<string, RenderJobTtsOptions>();
  private readonly cacheRootDir: string;
  private readonly rendersDir: string;
  private readonly assetsRootDir: string;

  constructor(private readonly db: Database, dbPath: string) {
    this.cacheRootDir = resolveCacheDir(dbPath);
    this.rendersDir = resolveRendersDir(dbPath);
    this.assetsRootDir = resolveWorkspaceAssetsDir(dbPath);
    mkdirSync(this.rendersDir, { recursive: true });
  }

  private loadStageAssets(): {
    bundle: HeadlessStageAssetBundle;
    assProfiles: Record<string, AssCharacterProfile>;
  } {
    const rigsById: Record<string, CharacterRig> = {};
    const assProfiles: Record<string, AssCharacterProfile> = {};

    for (const defRig of DEFAULT_CHARACTER_RIGS) {
      rigsById[defRig.id] = defRig;
      assProfiles[defRig.id.toLowerCase()] = {
        nameUk: defRig.nameUk,
        accentHex: defRig.palette.primary,
      };
    }

    const assetRows = this.db
      .query<
        { id: string; kind: string; name: string; file_path: string; meta_json: string; is_valid: number },
        []
      >("SELECT id, kind, name, file_path, meta_json, is_valid FROM assets")
      .all();

    const backgrounds: HeadlessStageAssetBundle["backgrounds"] = [];

    for (const row of assetRows) {
      let meta: Record<string, unknown> = {};
      try {
        meta = JSON.parse(row.meta_json) as Record<string, unknown>;
      } catch {
        // ignore invalid meta_json
      }

      if (row.kind === "character") {
        const candidateRig =
          meta.rig && typeof meta.rig === "object"
            ? (meta.rig as CharacterRig)
            : typeof meta.id === "string" && Array.isArray(meta.layers)
              ? (meta as unknown as CharacterRig)
              : null;
        if (candidateRig) {
          rigsById[candidateRig.id] = candidateRig;
          assProfiles[candidateRig.id.toLowerCase()] = {
            nameUk: candidateRig.nameUk || row.name,
            accentHex: candidateRig.palette?.primary || "#3E90FF",
          };
        }
      } else if (row.kind === "background") {
        backgrounds.push({
          id: row.id,
          kind: row.kind,
          name: row.name,
          file_path: row.file_path,
          is_valid: row.is_valid,
          meta: {
            filePath:
              typeof meta.filePath === "string" ? meta.filePath : row.file_path,
            ambientTint:
              typeof meta.ambientTint === "string" ? meta.ambientTint : undefined,
            tintOpacity:
              typeof meta.tintOpacity === "number" ? meta.tintOpacity : undefined,
          },
        });
      }
    }

    const presetRows = this.db
      .query<
        {
          id: string;
          name: string;
          description_uk: string;
          gsap_config_json: string;
          fallback_action: string;
        },
        []
      >("SELECT id, name, description_uk, gsap_config_json, fallback_action FROM custom_presets")
      .all();

    const customPresets: HeadlessStageAssetBundle["customPresets"] =
      presetRows.map((p) => {
        let gsapConfig: Record<string, unknown> = {};
        try {
          gsapConfig = JSON.parse(p.gsap_config_json) as Record<string, unknown>;
        } catch {
          // ignore
        }
        return {
          id: p.id,
          name: p.name,
          description_uk: p.description_uk,
          gsapConfig,
          fallback_action: p.fallback_action,
        };
      });

    return {
      bundle: { rigsById, customPresets, backgrounds },
      assProfiles,
    };
  }

  enqueueEpisode(episodeId: string, ttsOptions?: RenderJobTtsOptions): RenderJobRecord {
    const existing = this.db
      .query<RenderJobRecord, [string]>(
        "SELECT * FROM render_jobs WHERE episode_id = ?1 AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1"
      )
      .get(episodeId);
    if (existing) {
      if (ttsOptions) this.jobTtsOptions.set(existing.id, ttsOptions);
      this.kickWorker();
      return existing;
    }

    const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const initLog = `[${nowStamp()}] Додано до черги рендеру (ліміт: 1 потік · профіль 8 ГБ RAM)`;
    this.db
      .query("INSERT INTO render_jobs (id, episode_id, status, step, progress, logs_text) VALUES (?1, ?2, 'queued', 'tts', 0, ?3)")
      .run(jobId, episodeId, initLog);
    this.db
      .query("UPDATE episodes SET status = 'rendering', updated_at = datetime('now') WHERE id = ?1")
      .run(episodeId);

    if (ttsOptions) this.jobTtsOptions.set(jobId, ttsOptions);
    const created = this.getJob(jobId)!;
    this.kickWorker();
    return created;
  }

  private restoreEpisodeAfterCancel(episodeId: string): void {
    const row = this.db
      .query<{ dirty_lines_json: string }, [string]>(
        "SELECT dirty_lines_json FROM episodes WHERE id = ?1 LIMIT 1"
      )
      .get(episodeId);
    if (!row) return;
    let hasDirty = false;
    try {
      const parsed = JSON.parse(row.dirty_lines_json) as unknown;
      hasDirty = Array.isArray(parsed) && parsed.length > 0;
    } catch {
      hasDirty = false;
    }
    this.db
      .query(
        "UPDATE episodes SET status = ?1, updated_at = datetime('now') WHERE id = ?2"
      )
      .run(hasDirty ? "draft" : "voiced", episodeId);
  }

  cancelJob(jobId: string): RenderJobRecord | null {
    const job = this.getJob(jobId);
    if (!job) return null;
    if (job.status !== "queued" && job.status !== "running") return job;

    this.abortControllers.get(jobId)?.abort();
    const logLine = `[${nowStamp()}] Скасовано користувачем`;
    this.db
      .query(
        "UPDATE render_jobs SET status = 'cancelled', error_text = NULL, logs_text = logs_text || char(10) || ?1, updated_at = datetime('now') WHERE id = ?2 AND status IN ('queued', 'running')"
      )
      .run(logLine, jobId);
    this.restoreEpisodeAfterCancel(job.episode_id);
    return this.getJob(jobId);
  }

  getJob(jobId: string): RenderJobRecord | null {
    return this.db.query<RenderJobRecord, [string]>("SELECT * FROM render_jobs WHERE id = ?1 LIMIT 1").get(jobId) ?? null;
  }

  listJobs(): Array<RenderJobRecord & { episode_title: string }> {
    return this.db
      .query<RenderJobRecord & { episode_title: string }, []>(
        `SELECT j.*, COALESCE(e.title, j.episode_id) as episode_title
         FROM render_jobs j LEFT JOIN episodes e ON e.id = j.episode_id
         ORDER BY CASE j.status WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END, j.created_at DESC`
      )
      .all();
  }

  async waitForIdle(): Promise<void> {
    while (this.activePromise) await this.activePromise;
  }

  private kickWorker(): void {
    if (this.activePromise) return;
    this.activePromise = this.drainLoop().finally(() => {
      this.activePromise = null;
    });
  }

  private async drainLoop(): Promise<void> {
    while (true) {
      const nextJob = this.db
        .query<RenderJobRecord, []>("SELECT * FROM render_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1")
        .get();
      if (!nextJob) break;
      await this.processSingleJob(nextJob);
    }
  }

  private updateJobState(
    jobId: string,
    step: RenderStepName,
    progress: number,
    logLine?: string,
    status: RenderJobRecord["status"] = "running"
  ): void {
    if (status === "running" && this.abortControllers.get(jobId)?.signal.aborted) {
      if (logLine) {
        this.db
          .query(
            "UPDATE render_jobs SET logs_text = logs_text || char(10) || ?1, updated_at = datetime('now') WHERE id = ?2"
          )
          .run(`[${nowStamp()}] ${logLine}`, jobId);
      }
      return;
    }
    if (logLine) {
      this.db
        .query(
          "UPDATE render_jobs SET status = ?1, step = ?2, progress = ?3, logs_text = logs_text || char(10) || ?4, updated_at = datetime('now') WHERE id = ?5"
        )
        .run(status, step, progress, `[${nowStamp()}] ${logLine}`, jobId);
    } else {
      this.db
        .query("UPDATE render_jobs SET status = ?1, step = ?2, progress = ?3, updated_at = datetime('now') WHERE id = ?4")
        .run(status, step, progress, jobId);
    }
  }

  private appendJobLog(jobId: string, logLine: string): void {
    this.db
      .query(
        "UPDATE render_jobs SET logs_text = logs_text || char(10) || ?1, updated_at = datetime('now') WHERE id = ?2"
      )
      .run(`[${nowStamp()}] ${logLine}`, jobId);
  }

  private async processSingleJob(job: RenderJobRecord): Promise<void> {
    const tmpDir = join(this.rendersDir, `tmp_${job.id}`);
    mkdirSync(tmpDir, { recursive: true });
    const controller = new AbortController();
    this.abortControllers.set(job.id, controller);
    const { signal } = controller;
    const throwIfCancelled = () => {
      if (signal.aborted) throw createAbortError();
    };
    let outMp4Path: string | null = null;
    const ttsOptions = this.jobTtsOptions.get(job.id);

    try {
      throwIfCancelled();
      const epRow = this.db
        .query<{ id: string; title: string; dsl_json: string; updated_at: string }, [string]>(
          "SELECT id, title, dsl_json, updated_at FROM episodes WHERE id = ?1 LIMIT 1"
        )
        .get(job.episode_id);
      if (!epRow) throw new Error(`Епізод ${job.episode_id} не знайдено в БД`);
      const renderStartUpdatedAt = epRow.updated_at;

      const dsl = JSON.parse(epRow.dsl_json) as EpisodeDsl;
      const scenes = extractEpisodeScenes(dsl);
      const totalLinesCount = scenes.reduce((acc, s) => acc + s.lines.length, 0);

      const capabilities = detectRenderCapabilities();
      this.updateJobState(
        job.id,
        "tts",
        8,
        `Старт конвеєра для «${epRow.title}» (${scenes.length} сцен, ${totalLinesCount} реплік) · ${formatCapabilitiesSummary(capabilities)}`
      );

      const audioByLineId: Record<string, LineAudioMeta> = {};
      const wavPathsByLineId: Record<string, string> = {};
      let cacheHits = 0;
      let processedLines = 0;

      for (const scene of scenes) {
        for (const line of scene.lines) {
          throwIfCancelled();
          const scopedKey = buildScopedLineKey(scene.id, line.id);
          const art = await syncSingleBeat(this.db, this.cacheRootDir, {
            lineId: line.id,
            episodeId: epRow.id,
            character: line.who,
            emotion: line.e,
            text: line.t,
            voiceStyle: line.voiceStyle,
            manualAudioHash: line.manualAudioHash,
            provider: ttsOptions?.provider,
            geminiApiKey: ttsOptions?.geminiApiKey,
            geminiModel: ttsOptions?.geminiModel,
          });
          if (art.cached) cacheHits++;
          wavPathsByLineId[scopedKey] = art.wavPath;
          audioByLineId[scopedKey] = {
            durationSec: art.durationSec,
            words: art.words,
            visemes: art.visemes,
            waveform: art.waveform,
          };
          throwIfCancelled();
          processedLines++;
          this.updateJobState(
            job.id,
            "tts",
            10 + Math.round((processedLines / Math.max(1, totalLinesCount)) * 30)
          );
        }
      }

      this.updateJobState(job.id, "whisper", 48, `TTS/Кеш готово (${cacheHits}/${totalLinesCount} з кешу). Таймінги слів Whisper вирівняно.`);
      const totalVisemes = Object.values(audioByLineId).reduce((acc, m) => acc + (m.visemes?.length ?? 0), 0);
      this.updateJobState(job.id, "rhubarb", 60, `Rhubarb Lip Sync: підготовлено ${totalVisemes} кейфреймів візем (A–H, X).`);

      throwIfCancelled();
      const timeline = resolveEpisodeTimeline(dsl, {
        fps: 24,
        lineGapSec: 0.2,
        sceneGapSec: 0.25,
        audioByLineId,
        minDurationSec: resolveMinRenderDurationSec(),
      });
      this.updateJobState(job.id, "hyperframes", 72, `HyperFrames: ${timeline.scenes.length} сцен 1080×1920 @ 24fps (${timeline.totalFrames} кадрів, ${timeline.totalDurationSec.toFixed(1)}с)...`);

      const { bundle: stageAssets, assProfiles } = this.loadStageAssets();
      const useChromiumStage = capabilities.compositor.active === "chromium-stage2d";

      const assPath = join(tmpDir, "stage.ass");
      const voiceSfxWav = join(tmpDir, "voice_sfx.wav");
      const musicBedWav = join(tmpDir, "music_bed.wav");
      await Bun.write(
        assPath,
        generateHyperFramesAss(dsl, timeline, {
          includePlaceholderCards: !useChromiumStage,
          characterProfiles: assProfiles,
        })
      );
      await buildMasterAudioTracks(
        timeline,
        wavPathsByLineId,
        voiceSfxWav,
        musicBedWav,
        this.assetsRootDir
      );

      outMp4Path = join(this.rendersDir, `${epRow.id}_${job.id}.mp4`);
      throwIfCancelled();
      this.updateJobState(
        job.id,
        "ffmpeg",
        78,
        useChromiumStage
          ? "Headless Chromium → FFmpeg pipe: покадровий 2D-рендер (GSAP + риги + камера) + -14 LUFS..."
          : "FFmpeg (placeholder-режим): зведення SFX, sidechain-дакінг музики та нормалізація -14 LUFS..."
      );

      const composed = useChromiumStage
        ? await composePipedFramesEpisodeMp4({
            fps: timeline.fps,
            assFilePath: assPath,
            voiceSfxWavPath: voiceSfxWav,
            musicBedWavPath: musicBedWav,
            outMp4Path,
            preferVaApi: true,
            signal,
            // Прогрес ffmpeg-пайплайну ведуть onFrame-події (78→96); логи не мають його відкочувати.
            onLog: (msg) => this.appendJobLog(job.id, msg),
            feedFrames: async (writeFrame) => {
              await renderStageFramesWithChromium({
                episode: dsl,
                timeline,
                assets: stageAssets,
                assetsRootDir: this.assetsRootDir,
                tmpDir,
                signal,
                // Логи Chromium не мають відкочувати step/progress назад із ffmpeg→hyperframes.
                onLog: (msg) => this.appendJobLog(job.id, msg),
                onFrame: async (pngBytes, frameIdx, totalFrames) => {
                  throwIfCancelled();
                  await writeFrame(pngBytes);
                  if (frameIdx === 0 || (frameIdx + 1) % 6 === 0 || frameIdx === totalFrames - 1) {
                    const pct = 78 + Math.round(((frameIdx + 1) / Math.max(1, totalFrames)) * 18);
                    const frameNote = `Кадр ${frameIdx + 1}/${totalFrames} 2D-сцени`;
                    this.updateJobState(
                      job.id,
                      "ffmpeg",
                      Math.min(96, pct),
                      frameIdx === totalFrames - 1
                        ? `Захоплено ${totalFrames}/${totalFrames} кадрів 2D-сцени, фіналізація MP4...`
                        : `${frameNote} (${pct}%)`
                    );
                  }
                },
              });
            },
          })
        : await composeFinalEpisodeMp4({
            durationSec: timeline.totalDurationSec,
            assFilePath: assPath,
            voiceSfxWavPath: voiceSfxWav,
            musicBedWavPath: musicBedWav,
            outMp4Path,
            preferVaApi: true,
            onLog: (msg) => this.updateJobState(job.id, "ffmpeg", 90, msg),
          });

      throwIfCancelled();
      this.updateJobState(job.id, "done", 100, `Готово! Кодек: ${composed.encoderUsed} · Файл: ${outMp4Path}`, "completed");
      this.db.query("UPDATE render_jobs SET output_path = ?1 WHERE id = ?2").run(outMp4Path, job.id);

      // Захист від гонки статусів: якщо епізод редагували під час рендеру, зберігаємо нові dirty_lines
      const latestEp = this.db
        .query<{ dirty_lines_json: string; updated_at: string }, [string]>(
          "SELECT dirty_lines_json, updated_at FROM episodes WHERE id = ?1 LIMIT 1"
        )
        .get(epRow.id);
      let remainingDirty: string[] = [];
      if (latestEp && latestEp.updated_at !== renderStartUpdatedAt) {
        try {
          const parsed = JSON.parse(latestEp.dirty_lines_json) as unknown;
          if (Array.isArray(parsed)) {
            remainingDirty = parsed.filter((x): x is string => typeof x === "string");
          }
        } catch {
          remainingDirty = [];
        }
      }
      const finalEpStatus = remainingDirty.length > 0 ? "draft" : "ready";
      this.db
        .query(
          "UPDATE episodes SET status = ?1, dirty_lines_json = ?2, duration_sec = ?3, output_mp4_path = ?4, updated_at = datetime('now') WHERE id = ?5"
        )
        .run(finalEpStatus, JSON.stringify(remainingDirty), timeline.totalDurationSec, outMp4Path, epRow.id);
    } catch (err) {
      if (signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        this.db
          .query(
            "UPDATE render_jobs SET status = 'cancelled', error_text = NULL, logs_text = logs_text || char(10) || ?1, updated_at = datetime('now') WHERE id = ?2"
          )
          .run(`[${nowStamp()}] Рендер зупинено та ресурси звільнено`, job.id);
        this.restoreEpisodeAfterCancel(job.episode_id);
        if (outMp4Path && existsSync(outMp4Path)) rmSync(outMp4Path, { force: true });
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        this.db
          .query("UPDATE render_jobs SET status = 'failed', error_text = ?1, logs_text = logs_text || char(10) || ?2, updated_at = datetime('now') WHERE id = ?3")
          .run(msg, `[${nowStamp()}] ПОМИЛКА: ${msg}`, job.id);
        this.db.query("UPDATE episodes SET status = 'failed', updated_at = datetime('now') WHERE id = ?1").run(job.episode_id);
      }
    } finally {
      this.abortControllers.delete(job.id);
      this.jobTtsOptions.delete(job.id);
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}
