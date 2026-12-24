import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  MIN_VIDEO_DURATION_SEC,
  EpisodeDslSchema,
  estimateEpisodeTokens,
  type EpisodeDsl,
} from "@syntheframe/dsl";
import { getTableCounts, listExistingTables } from "../db/client";
import {
  importManualBeatAudio,
  lookupCachedBeatsForDsl,
  resolveCacheDir,
  syncSingleBeat,
} from "../services/beat-sync";
import {
  detectMimeType,
  resolveSafeAssetFilePath,
  resolveWorkspaceAssetsDir,
} from "../services/asset-storage";
import { detectRenderCapabilities } from "../services/render-capabilities";
import { SingleThreadRenderQueue } from "../services/render-worker";
import { handleAssetsRoutes } from "./assets";
import { handleQueueAndProjectsRoutes } from "./render-and-projects";
import { handleScenesRoutes } from "./scenes";
import { handleSkillsRoutes } from "./skills";

export interface EpisodeRow {
  id: string;
  project_id: string;
  title: string;
  status: string;
  dsl_json: string;
  dirty_lines_json: string;
  estimated_tokens: number;
  duration_sec: number;
  output_mp4_path: string | null;
  updated_at: string;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function findLineInEpisodeDb(
  db: Database,
  lineId: string,
  episodeId?: string
): { episodeId: string; who: string; e: string; t: string } | null {
  const rows = episodeId
    ? db
        .query<EpisodeRow, [string]>("SELECT * FROM episodes WHERE id = ?1 LIMIT 1")
        .all(episodeId)
    : db.query<EpisodeRow, []>("SELECT * FROM episodes").all();

  for (const row of rows) {
    try {
      const dsl = JSON.parse(row.dsl_json) as EpisodeDsl;
      const lines =
        dsl.scenes && dsl.scenes.length > 0
          ? dsl.scenes.flatMap((s) => s.lines)
          : dsl.lines;
      const match = lines.find((l) => l.id === lineId);
      if (match) {
        return { episodeId: row.id, who: match.who, e: match.e, t: match.t };
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return null;
}

export function createApiHandler(
  db: Database,
  dbPath: string,
  externalQueue?: SingleThreadRenderQueue
) {
  const cacheRootDir = resolveCacheDir(dbPath);
  const assetsRootDir = resolveWorkspaceAssetsDir(dbPath);
  const renderQueue = externalQueue ?? new SingleThreadRenderQueue(db, dbPath);

  return async function handleRequest(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(req.url);
    const { pathname } = url;

    if (req.method === "GET" && pathname === "/api/health") {
      const mem = process.memoryUsage();
      return jsonResponse({
        ok: true,
        service: "syntheframe-sidecar",
        runtime: `Bun ${Bun.version}`,
        dbPath,
        cacheRootDir,
        tables: listExistingTables(db),
        counts: getTableCounts(db),
        renderConcurrency: 1,
        ramRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
        renderCapabilities: detectRenderCapabilities(),
      });
    }

    // Роздача згенерованих .wav із кешу tts_cache
    const mediaMatch = pathname.match(/^\/api\/media\/cache\/([a-f0-9]{64})\/audio\.wav$/);
    if (req.method === "GET" && mediaMatch?.[1]) {
      const wavFilePath = join(cacheRootDir, mediaMatch[1], "audio.wav");
      if (!existsSync(wavFilePath)) {
        return jsonResponse({ error: "Аудіофайл не знайдено в кеші" }, 404);
      }
      return new Response(Bun.file(wavFilePath), {
        status: 200,
        headers: {
          "Content-Type": "audio/wav",
          "Cache-Control": "public, max-age=31536000, immutable",
          "Accept-Ranges": "bytes",
          ...CORS_HEADERS,
        },
      });
    }

    // POST /api/beats/:id/sync — синхронізація однієї репліки (TTS -> Whisper -> Rhubarb -> tts_cache)
    const beatSyncMatch = pathname.match(/^\/api\/beats\/([^/]+)\/sync$/);
    if (req.method === "POST" && beatSyncMatch?.[1]) {
      const lineId = decodeURIComponent(beatSyncMatch[1]);
      let body: {
        episodeId?: string;
        character?: string;
        emotion?: string;
        text?: string;
        provider?: string;
        geminiApiKey?: string;
        geminiModel?: string;
        voiceStyle?: string;
        manualAudioHash?: string;
        force?: boolean;
      } = {};
      try {
        body = (await req.json()) as typeof body;
      } catch {
        // дозволяємо порожнє тіло, якщо репліка вже збережена в episodes
      }

      const fallbackLine =
        !body.character || !body.text
          ? findLineInEpisodeDb(db, lineId, body.episodeId)
          : null;

      const character = (body.character ?? fallbackLine?.who ?? "").trim();
      const emotion = (body.emotion ?? fallbackLine?.e ?? "calm").trim();
      const text = (body.text ?? fallbackLine?.t ?? "").trim();
      const episodeId = body.episodeId ?? fallbackLine?.episodeId;

      if (!character || !text) {
        return jsonResponse(
          { error: "Не вказано character або text для синхронізації репліки" },
          400
        );
      }

      const artifact = await syncSingleBeat(db, cacheRootDir, {
        lineId,
        episodeId,
        character,
        emotion,
        text,
        provider: body.provider,
        geminiApiKey: body.geminiApiKey,
        geminiModel: body.geminiModel,
        voiceStyle: body.voiceStyle,
        manualAudioHash: body.manualAudioHash,
        force: body.force,
      });

      return jsonResponse({ ok: true, beat: artifact });
    }

    // POST /api/beats/:id/upload-audio — ручне завантаження озвучки (напр. з Google AI Studio)
    const beatUploadMatch = pathname.match(/^\/api\/beats\/([^/]+)\/upload-audio$/);
    if (req.method === "POST" && beatUploadMatch?.[1]) {
      const lineId = decodeURIComponent(beatUploadMatch[1]);
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return jsonResponse({ error: "Оберіть аудіофайл (.wav, .mp3, .ogg, .m4a)" }, 400);
      }
      const episodeId = String(form.get("episodeId") ?? "").trim() || undefined;
      const fallbackLine = findLineInEpisodeDb(db, lineId, episodeId);
      const character = String(form.get("character") ?? fallbackLine?.who ?? "kai").trim();
      const emotion = String(form.get("emotion") ?? fallbackLine?.e ?? "calm").trim();
      const text = String(form.get("text") ?? fallbackLine?.t ?? "").trim() || "Репліка";
      const trimSilence = String(form.get("trimSilence") ?? "false") === "true";
      const normalize = String(form.get("normalize") ?? "true") === "true";
      const speed = Number(form.get("speed") ?? 1);
      const gainDb = Number(form.get("gainDb") ?? 0);

      try {
        const audioBytes = new Uint8Array(await file.arrayBuffer());
        const artifact = await importManualBeatAudio(db, cacheRootDir, {
          lineId,
          episodeId: episodeId ?? fallbackLine?.episodeId,
          character,
          emotion,
          text,
          audioBytes,
          fileName: file.name,
          trimSilence,
          speed,
          gainDb,
          normalize,
        });
        return jsonResponse({
          ok: true,
          beat: artifact,
          manualAudioHash: artifact.hash,
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Помилка імпорту аудіо" },
          400
        );
      }
    }

    if (req.method === "GET" && pathname === "/api/projects") {
      const projects = db
        .query("SELECT * FROM projects ORDER BY updated_at DESC")
        .all();
      return jsonResponse({ projects });
    }

    // Безпечна роздача локальних файлів асетів (PNG/WebP/SVG/JSON) з workspace/assets
    if (req.method === "GET" && pathname.startsWith("/api/media/assets/")) {
      const rel = decodeURIComponent(pathname.slice("/api/media/assets/".length));
      const fullPath = resolveSafeAssetFilePath(assetsRootDir, rel);
      if (!fullPath || !existsSync(fullPath)) {
        return jsonResponse({ error: "Файл асету не знайдено" }, 404);
      }
      return new Response(Bun.file(fullPath), {
        status: 200,
        headers: {
          "Content-Type": detectMimeType(fullPath),
          "Cache-Control": "no-cache",
          ...CORS_HEADERS,
        },
      });
    }

    const assetsRes = await handleAssetsRoutes(
      req,
      pathname,
      db,
      assetsRootDir,
      jsonResponse
    );
    if (assetsRes) {
      return assetsRes;
    }

    const scenesRes = await handleScenesRoutes(req, pathname, db, jsonResponse);
    if (scenesRes) {
      return scenesRes;
    }

    const skillsRes = await handleSkillsRoutes(
      req,
      pathname,
      url,
      db,
      jsonResponse
    );
    if (skillsRes) {
      return skillsRes;
    }

    const queueRes = await handleQueueAndProjectsRoutes(
      req,
      pathname,
      db,
      dbPath,
      renderQueue,
      CORS_HEADERS,
      jsonResponse
    );
    if (queueRes) {
      return queueRes;
    }

    if (req.method === "GET" && pathname === "/api/episodes") {
      const rows = db
        .query<EpisodeRow, []>("SELECT * FROM episodes ORDER BY updated_at DESC")
        .all();
      const episodes = rows.map((row) => ({
        ...row,
        dsl: JSON.parse(row.dsl_json),
        dirtyLines: JSON.parse(row.dirty_lines_json),
      }));
      return jsonResponse({ episodes });
    }

    const episodeMatch = pathname.match(/^\/api\/episodes\/([^/]+)$/);
    if (episodeMatch?.[1]) {
      const episodeId = decodeURIComponent(episodeMatch[1]);

      if (req.method === "GET") {
        const row = db
          .query<EpisodeRow, [string]>(
            "SELECT * FROM episodes WHERE id = ?1 LIMIT 1"
          )
          .get(episodeId);
        if (!row) {
          return jsonResponse({ error: "Епізод не знайдено" }, 404);
        }
        const dsl = JSON.parse(row.dsl_json) as EpisodeDsl;
        const audioCache = lookupCachedBeatsForDsl(db, cacheRootDir, dsl);

        return jsonResponse({
          episode: {
            ...row,
            dsl,
            dirtyLines: JSON.parse(row.dirty_lines_json),
            audioCache,
          },
        });
      }

      if (req.method === "PUT") {
        const body = (await req.json()) as {
          dsl?: unknown;
          dirtyLines?: string[];
          title?: string;
        };
        const parsed = EpisodeDslSchema.safeParse(body.dsl);
        if (!parsed.success) {
          return jsonResponse(
            { error: "Помилка валідації DSL", issues: parsed.error.issues },
            400
          );
        }
        const dsl = parsed.data;
        const tokens = estimateEpisodeTokens(dsl);
        const title = body.title ?? dsl.title ?? episodeId;
        const dirtyList = Array.isArray(body.dirtyLines) ? body.dirtyLines : [];
        const nextStatus = dirtyList.length > 0 ? "draft" : "voiced";
        const allLines =
          dsl.scenes && dsl.scenes.length > 0
            ? dsl.scenes.flatMap((s) => s.lines)
            : dsl.lines;
        const approxDuration = Math.max(
          MIN_VIDEO_DURATION_SEC,
          Math.round(
            allLines.reduce(
              (acc, l) => acc + Math.max(1.4, l.t.length * 0.055),
              0
            ) * 10
          ) / 10
        );

        db.query(
          `UPDATE episodes
           SET title = ?1,
               status = ?2,
               dsl_json = ?3,
               dirty_lines_json = ?4,
               estimated_tokens = ?5,
               duration_sec = ?6,
               updated_at = datetime('now')
           WHERE id = ?7`
        ).run(
          title,
          nextStatus,
          JSON.stringify(dsl),
          JSON.stringify(dirtyList),
          tokens,
          approxDuration,
          episodeId
        );

        return jsonResponse({
          ok: true,
          id: episodeId,
          status: nextStatus,
          estimatedTokens: tokens,
          durationSec: approxDuration,
        });
      }

      if (req.method === "DELETE") {
        const existing = db
          .query<{ id: string }, [string]>(
            "SELECT id FROM episodes WHERE id = ?1 LIMIT 1"
          )
          .get(episodeId);
        if (!existing) {
          return jsonResponse({ error: "Епізод не знайдено" }, 404);
        }
        db.query("DELETE FROM render_jobs WHERE episode_id = ?1").run(episodeId);
        db.query("DELETE FROM episodes WHERE id = ?1").run(episodeId);
        return jsonResponse({ ok: true, deletedId: episodeId });
      }
    }

    return jsonResponse({ error: "Маршрут не знайдено" }, 404);
  };
}
