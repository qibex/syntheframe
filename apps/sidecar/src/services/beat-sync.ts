import type { Database } from "bun:sqlite";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  DEFAULT_CHARACTER_RIGS,
  type BeatSyncArtifact,
  type Emotion,
  type EpisodeDsl,
  type VisemeCue,
  type WordTiming,
} from "@syntheframe/dsl";
import { extractVisemeCues } from "./rhubarb-adapter";
import {
  computeTtsCacheHash,
  getTtsCacheByHash,
  upsertTtsCacheEntry,
  type TtsCacheRecord,
} from "./tts-cache";
import {
  resolveEffectiveTtsProvider,
  synthesizeBeatWav,
} from "./tts-provider";
import { analyzePcmWavFile } from "./wav-analyzer";
import { extractWordTimings } from "./whisper-adapter";

/**
 * Читає `ttsVoice` персонажа з таблиці `assets` (`meta_json.rig.ttsVoice`),
 * з фолбеком на вбудований пресет рига.
 */
export function resolveCharacterTtsVoice(
  db: Database,
  characterId: string
): string {
  const normId = characterId.trim().toLowerCase();
  const row = db
    .query<{ meta_json: string }, [string, string]>(
      "SELECT meta_json FROM assets WHERE kind = 'character' AND (lower(id) = ?1 OR lower(id) = ?2) LIMIT 1"
    )
    .get(normId, `char_${normId}`);
  if (row?.meta_json) {
    try {
      const meta = JSON.parse(row.meta_json) as {
        ttsVoice?: string;
        rig?: { ttsVoice?: string };
      };
      const voice = meta.rig?.ttsVoice?.trim() || meta.ttsVoice?.trim();
      if (voice) return voice;
    } catch {
      // ignore malformed meta_json
    }
  }
  const def = DEFAULT_CHARACTER_RIGS.find((r) => r.id === normId);
  return def?.ttsVoice?.trim() || "uk-UA-OstapNeural";
}

export interface SyncBeatRequest {
  lineId: string;
  episodeId?: string;
  character: string;
  emotion: Emotion | string;
  text: string;
  provider?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  voiceStyle?: string;
  manualAudioHash?: string;
  force?: boolean;
}

export interface ManualBeatAudioImportRequest {
  lineId: string;
  episodeId?: string;
  character: string;
  emotion: Emotion | string;
  text: string;
  audioBytes: Uint8Array;
  fileName?: string;
  trimSilence?: boolean;
  speed?: number;
  gainDb?: number;
  normalize?: boolean;
}

/** Сувора черга 1 задача синтезу за раз (захист 8 ГБ RAM) */
let synthesisChain: Promise<unknown> = Promise.resolve();

function enqueueSerial<T>(task: () => Promise<T>): Promise<T> {
  const next = synthesisChain.then(task, task);
  synthesisChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function resolveCacheDir(dbPath: string): string {
  if (process.env.SYNTHEFRAME_CACHE_DIR) {
    return process.env.SYNTHEFRAME_CACHE_DIR;
  }
  if (dbPath === ":memory:") {
    return resolve("/tmp/syntheframe-test-tts-cache");
  }
  return join(dirname(dbPath), "cache");
}

function clearEpisodeDirtyLine(
  db: Database,
  episodeId: string | undefined,
  lineId: string
): void {
  if (!episodeId) return;
  const row = db
    .query<{ dirty_lines_json: string }, [string]>(
      "SELECT dirty_lines_json FROM episodes WHERE id = ?1 LIMIT 1"
    )
    .get(episodeId);
  if (!row) return;

  try {
    const prev = JSON.parse(row.dirty_lines_json) as string[];
    const next = Array.isArray(prev) ? prev.filter((id) => id !== lineId) : [];
    const nextStatus = next.length === 0 ? "voiced" : "draft";
    db.query(
      `UPDATE episodes
       SET dirty_lines_json = ?1, status = ?2, updated_at = datetime('now')
       WHERE id = ?3`
    ).run(JSON.stringify(next), nextStatus, episodeId);
  } catch {
    // Ігноруємо пошкоджений масив dirty_lines_json
  }
}

function recordToArtifact(
  lineId: string,
  rec: TtsCacheRecord,
  entryDir: string,
  cached: boolean,
  elapsedMs: number
): BeatSyncArtifact {
  return {
    lineId,
    hash: rec.hash,
    cached,
    elapsedMs,
    provider: rec.provider,
    wavPath: rec.wav_path,
    wordsPath: join(entryDir, "words.json"),
    visemesPath: join(entryDir, "visemes.json"),
    audioUrl: `/api/media/cache/${rec.hash}/audio.wav`,
    durationSec: rec.duration_sec,
    waveform: JSON.parse(rec.waveform_json) as number[],
    words: JSON.parse(rec.words_json) as WordTiming[],
    visemes: JSON.parse(rec.visemes_json) as VisemeCue[],
  };
}

export async function syncSingleBeat(
  db: Database,
  cacheRootDir: string,
  req: SyncBeatRequest
): Promise<BeatSyncArtifact> {
  const t0 = performance.now();

  // 0. Якщо для репліки прикріплено ручну озвучку (напр. з Google AI Studio) — беремо її
  if (!req.force && req.manualAudioHash) {
    const manualHit = getTtsCacheByHash(db, req.manualAudioHash);
    const manualDir = join(cacheRootDir, req.manualAudioHash);
    if (
      manualHit &&
      existsSync(manualHit.wav_path) &&
      existsSync(join(manualDir, "words.json")) &&
      existsSync(join(manualDir, "visemes.json"))
    ) {
      clearEpisodeDirtyLine(db, req.episodeId, req.lineId);
      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      return recordToArtifact(req.lineId, manualHit, manualDir, true, elapsedMs);
    }
  }

  const effectiveProvider = resolveEffectiveTtsProvider(
    req.provider,
    req.geminiApiKey,
    req.geminiModel
  );
  const resolvedVoice = resolveCharacterTtsVoice(db, req.character);
  const hash = computeTtsCacheHash(
    req.character,
    req.emotion,
    req.text,
    effectiveProvider,
    resolvedVoice
  );
  const entryDir = join(cacheRootDir, hash);
  const wavPath = join(entryDir, "audio.wav");
  const wordsPath = join(entryDir, "words.json");
  const visemesPath = join(entryDir, "visemes.json");

  // 1. Швидка перевірка кешу (< 1–2 мс)
  if (!req.force) {
    const hit = getTtsCacheByHash(db, hash);
    if (
      hit &&
      existsSync(hit.wav_path) &&
      existsSync(wordsPath) &&
      existsSync(visemesPath)
    ) {
      clearEpisodeDirtyLine(db, req.episodeId, req.lineId);
      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      return recordToArtifact(req.lineId, hit, entryDir, true, elapsedMs);
    }
  }

  // 2. Послідовний синтез 1 потік за раз (TTS -> WAV аналіз -> Whisper -> Rhubarb -> SQLite)
  return enqueueSerial(async () => {
    if (!req.force) {
      const hitAfterWait = getTtsCacheByHash(db, hash);
      if (
        hitAfterWait &&
        existsSync(hitAfterWait.wav_path) &&
        existsSync(wordsPath) &&
        existsSync(visemesPath)
      ) {
        clearEpisodeDirtyLine(db, req.episodeId, req.lineId);
        const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
        return recordToArtifact(req.lineId, hitAfterWait, entryDir, true, elapsedMs);
      }
    }

    mkdirSync(entryDir, { recursive: true });

    const ttsRes = await synthesizeBeatWav({
      character: req.character,
      emotion: req.emotion,
      text: req.text,
      outWavPath: wavPath,
      preferredProvider: req.provider,
      ttsVoice: resolvedVoice,
      geminiApiKey: req.geminiApiKey,
      geminiModel: req.geminiModel,
      voiceStyle: req.voiceStyle,
    });

    const wavInfo = await analyzePcmWavFile(wavPath, 24);

    let whisperRes: { words: WordTiming[]; engineUsed: string };
    if (ttsRes.wordTimings && ttsRes.wordTimings.length > 0) {
      await Bun.write(wordsPath, JSON.stringify(ttsRes.wordTimings, null, 2));
      whisperRes = { words: ttsRes.wordTimings, engineUsed: "edge-tts-vtt" };
    } else {
      whisperRes = await extractWordTimings(
        wavPath,
        wordsPath,
        req.text,
        wavInfo.durationSec,
        wavInfo.rms20ms
      );
    }

    const rhubarbRes = await extractVisemeCues(
      wavPath,
      visemesPath,
      req.text,
      whisperRes.words,
      wavInfo.durationSec,
      wavInfo.rms20ms
    );

    const saved = upsertTtsCacheEntry(db, {
      hash,
      character: req.character,
      emotion: req.emotion,
      text: req.text,
      provider: ttsRes.engineUsed,
      voice: resolvedVoice,
      wavPath,
      words: whisperRes.words,
      visemes: rhubarbRes.visemes,
      waveform: wavInfo.waveform,
      durationSec: wavInfo.durationSec,
    });

    clearEpisodeDirtyLine(db, req.episodeId, req.lineId);
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

    return {
      ...recordToArtifact(req.lineId, saved, entryDir, false, elapsedMs),
      engines: {
        tts: ttsRes.engineUsed,
        whisper: whisperRes.engineUsed,
        rhubarb: rhubarbRes.engineUsed,
      },
    };
  });
}

/**
 * Миттєво повертає всі вже закешовані репліки епізоду з `tts_cache` без запуску TTS.
 */
export function lookupCachedBeatsForDsl(
  db: Database,
  cacheRootDir: string,
  dsl: EpisodeDsl,
  preferredProvider?: string
): Record<string, BeatSyncArtifact> {
  const allLines =
    dsl.scenes && dsl.scenes.length > 0
      ? dsl.scenes.flatMap((s) => s.lines)
      : dsl.lines;

  const effectiveProvider = resolveEffectiveTtsProvider(preferredProvider);
  const voiceByChar = new Map<string, string>();
  const result: Record<string, BeatSyncArtifact> = {};
  for (const line of allLines) {
    if (line.manualAudioHash) {
      const manualHit = getTtsCacheByHash(db, line.manualAudioHash);
      const manualDir = join(cacheRootDir, line.manualAudioHash);
      if (manualHit && existsSync(manualHit.wav_path)) {
        result[line.id] = recordToArtifact(line.id, manualHit, manualDir, true, 0);
        continue;
      }
    }
    const normChar = line.who.trim().toLowerCase();
    let voice = voiceByChar.get(normChar);
    if (!voice) {
      voice = resolveCharacterTtsVoice(db, line.who);
      voiceByChar.set(normChar, voice);
    }
    const hash = computeTtsCacheHash(
      line.who,
      line.e,
      line.t,
      effectiveProvider,
      voice
    );
    const hit = getTtsCacheByHash(db, hash);
    const entryDir = join(cacheRootDir, hash);
    if (hit && existsSync(hit.wav_path)) {
      result[line.id] = recordToArtifact(line.id, hit, entryDir, true, 0);
    }
  }
  return result;
}

function attachManualHashToEpisodeLine(
  db: Database,
  episodeId: string | undefined,
  lineId: string,
  manualHash: string | undefined
): void {
  if (!episodeId) return;
  const row = db
    .query<{ dsl_json: string }, [string]>(
      "SELECT dsl_json FROM episodes WHERE id = ?1 LIMIT 1"
    )
    .get(episodeId);
  if (!row) return;
  try {
    const dsl = JSON.parse(row.dsl_json) as EpisodeDsl;
    const patchLine = <T extends { id: string; manualAudioHash?: string }>(l: T): T => {
      if (l.id !== lineId) return l;
      const next = { ...l };
      if (manualHash) next.manualAudioHash = manualHash;
      else delete next.manualAudioHash;
      return next;
    };
    const nextDsl: EpisodeDsl = {
      ...dsl,
      lines: dsl.lines.map(patchLine),
      scenes: dsl.scenes?.map((sc) => ({
        ...sc,
        lines: sc.lines.map(patchLine),
      })),
    };
    db.query(
      "UPDATE episodes SET dsl_json = ?1, updated_at = datetime('now') WHERE id = ?2"
    ).run(JSON.stringify(nextDsl), episodeId);
  } catch {
    // ignore malformed DSL
  }
}

/**
 * Імпортує вручну завантажений аудіофайл озвучки (напр. з Google AI Studio),
 * застосовує опціональну обробку FFmpeg (trim silence, speed, gain, loudnorm),
 * вирівнює слова + запускає Rhubarb Lip Sync та зберігає артефакт у `tts_cache`.
 */
export async function importManualBeatAudio(
  db: Database,
  cacheRootDir: string,
  req: ManualBeatAudioImportRequest
): Promise<BeatSyncArtifact> {
  const t0 = performance.now();
  const trimSilence = Boolean(req.trimSilence);
  const speed = Math.max(0.6, Math.min(1.6, Number(req.speed ?? 1) || 1));
  const gainDb = Math.max(-18, Math.min(18, Number(req.gainDb ?? 0) || 0));
  const normalize = Boolean(req.normalize);

  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update("manual-v1|");
  hasher.update(req.audioBytes);
  hasher.update(`|${trimSilence}|${speed.toFixed(2)}|${gainDb.toFixed(1)}|${normalize}`);
  const hash = hasher.digest("hex");

  const entryDir = join(cacheRootDir, hash);
  const wavPath = join(entryDir, "audio.wav");
  const wordsPath = join(entryDir, "words.json");
  const visemesPath = join(entryDir, "visemes.json");

  return enqueueSerial(async () => {
    mkdirSync(entryDir, { recursive: true });
    const ext = (req.fileName?.split(".").pop() ?? "wav").toLowerCase().replace(/[^a-z0-9]/g, "") || "wav";
    const tmpInput = join(entryDir, `upload.${ext}`);
    await Bun.write(tmpInput, req.audioBytes);

    try {
      const ffmpegBin = process.env.SYNTHEFRAME_FFMPEG_BIN || Bun.which("ffmpeg");
      if (ffmpegBin) {
        const filters: string[] = [];
        if (trimSilence) {
          filters.push(
            "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-42dB",
            "areverse",
            "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-42dB",
            "areverse"
          );
        }
        if (Math.abs(speed - 1) > 0.01) {
          filters.push(`atempo=${speed.toFixed(2)}`);
        }
        if (Math.abs(gainDb) > 0.1) {
          filters.push(`volume=${gainDb.toFixed(1)}dB`);
        }
        if (normalize) {
          filters.push("loudnorm=I=-16:TP=-1.5:LRA=11");
        }

        const args = [
          "-y",
          "-loglevel",
          "error",
          "-i",
          tmpInput,
          ...(filters.length > 0 ? ["-af", filters.join(",")] : []),
          "-ar",
          "16000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          wavPath,
        ];
        const proc = Bun.spawn([ffmpegBin, ...args], {
          stdout: "ignore",
          stderr: "pipe",
        });
        const stderrText = await new Response(proc.stderr).text();
        const code = await proc.exited;
        if (code !== 0 || !existsSync(wavPath)) {
          throw new Error(`FFmpeg не зміг обробити аудіо: ${stderrText.slice(0, 220)}`);
        }
      } else {
        await Bun.write(wavPath, req.audioBytes);
      }
    } finally {
      try {
        if (existsSync(tmpInput)) unlinkSync(tmpInput);
      } catch {
        // ignore cleanup error
      }
    }

    const wavInfo = await analyzePcmWavFile(wavPath, 24);
    const whisperRes = await extractWordTimings(
      wavPath,
      wordsPath,
      req.text,
      wavInfo.durationSec,
      wavInfo.rms20ms
    );
    const rhubarbRes = await extractVisemeCues(
      wavPath,
      visemesPath,
      req.text,
      whisperRes.words,
      wavInfo.durationSec,
      wavInfo.rms20ms
    );

    const saved = upsertTtsCacheEntry(db, {
      hash,
      character: req.character,
      emotion: req.emotion,
      text: req.text,
      provider: "manual-upload",
      voice: "manual",
      wavPath,
      words: whisperRes.words,
      visemes: rhubarbRes.visemes,
      waveform: wavInfo.waveform,
      durationSec: wavInfo.durationSec,
    });

    attachManualHashToEpisodeLine(db, req.episodeId, req.lineId, hash);
    clearEpisodeDirtyLine(db, req.episodeId, req.lineId);
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

    return {
      ...recordToArtifact(req.lineId, saved, entryDir, false, elapsedMs),
      engines: {
        tts: "manual-upload",
        whisper: whisperRes.engineUsed,
        rhubarb: rhubarbRes.engineUsed,
      },
    };
  });
}
