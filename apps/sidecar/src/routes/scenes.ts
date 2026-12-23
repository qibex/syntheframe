import type { Database } from "bun:sqlite";
import {
  SceneDslSchema,
  estimateEpisodeTokens,
  slugifyLatinId,
  type EpisodeDsl,
  type SceneDsl,
} from "@syntheframe/dsl";

interface EpisodeRow {
  id: string;
  title: string;
  dsl_json: string;
  dirty_lines_json: string;
}

function extractScenes(dsl: EpisodeDsl): SceneDsl[] {
  if (dsl.scenes && dsl.scenes.length > 0) return dsl.scenes;
  return [
    {
      id: "sc_01",
      title: "Сцена 01",
      bg: dsl.bg,
      cam: dsl.cam,
      cast: dsl.cast,
      lines: dsl.lines,
      acts: dsl.acts,
    },
  ];
}

export async function handleScenesRoutes(
  req: Request,
  pathname: string,
  db: Database,
  jsonResponse: (payload: unknown, status?: number) => Response
): Promise<Response | null> {
  // POST /api/episodes/:episodeId/scenes — додати нову сцену в DSL епізоду
  const createMatch = pathname.match(/^\/api\/episodes\/([^/]+)\/scenes$/);
  if (req.method === "POST" && createMatch?.[1]) {
    const episodeId = decodeURIComponent(createMatch[1]);
    const row = db
      .query<EpisodeRow, [string]>("SELECT id, title, dsl_json, dirty_lines_json FROM episodes WHERE id = ?1 LIMIT 1")
      .get(episodeId);
    if (!row) {
      return jsonResponse({ error: "Епізод не знайдено" }, 404);
    }

    const body = (await req.json()) as Partial<SceneDsl>;
    const existingDsl = JSON.parse(row.dsl_json) as EpisodeDsl;
    const scenes = extractScenes(existingDsl);
    const nextIdx = scenes.length + 1;
    const rawId = body.id?.trim() || `${episodeId}_s${String(nextIdx).padStart(2, "0")}`;
    const safeId = slugifyLatinId(rawId, `scene_${nextIdx}`);

    const candidate = {
      id: scenes.some((s) => s.id === safeId) ? `${safeId}_${Date.now().toString(36)}` : safeId,
      title: body.title?.trim() || `Сцена ${String(nextIdx).padStart(2, "0")}`,
      bg: body.bg?.trim() || "lab_workbench",
      cam: body.cam ?? { shot: "wide", zoom: 1, x: 0, y: 0 },
      cast:
        Array.isArray(body.cast) && body.cast.length > 0
          ? body.cast
          : [{ id: "kai", slot: "left", flip: false, face: "right" }],
      lines: Array.isArray(body.lines) ? body.lines : [],
      acts: Array.isArray(body.acts) ? body.acts : [],
    };

    const parsed = SceneDslSchema.safeParse(candidate);
    if (!parsed.success) {
      return jsonResponse(
        { error: "Помилка валідації нової сцени", issues: parsed.error.issues },
        400
      );
    }

    const newScene = parsed.data;
    const nextScenes = [...scenes, newScene];
    const nextDsl: EpisodeDsl = { ...existingDsl, scenes: nextScenes };
    const tokens = estimateEpisodeTokens(nextDsl);

    db.query(
      "UPDATE episodes SET dsl_json = ?1, estimated_tokens = ?2, updated_at = datetime('now') WHERE id = ?3"
    ).run(JSON.stringify(nextDsl), tokens, episodeId);

    return jsonResponse(
      { ok: true, scene: newScene, sceneIndex: nextScenes.length - 1, dsl: nextDsl },
      201
    );
  }

  // PATCH /api/episodes/:episodeId/scenes/:sceneId — редагування фону, камери та cast сцени
  const patchMatch = pathname.match(/^\/api\/episodes\/([^/]+)\/scenes\/([^/]+)$/);
  if (req.method === "PATCH" && patchMatch?.[1] && patchMatch?.[2]) {
    const episodeId = decodeURIComponent(patchMatch[1]);
    const sceneId = decodeURIComponent(patchMatch[2]);

    const row = db
      .query<EpisodeRow, [string]>("SELECT id, title, dsl_json, dirty_lines_json FROM episodes WHERE id = ?1 LIMIT 1")
      .get(episodeId);
    if (!row) {
      return jsonResponse({ error: "Епізод не знайдено" }, 404);
    }

    const existingDsl = JSON.parse(row.dsl_json) as EpisodeDsl;
    const scenes = extractScenes(existingDsl);
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) {
      return jsonResponse({ error: "Сцену не знайдено" }, 404);
    }

    const patch = (await req.json()) as Partial<SceneDsl>;
    const current = scenes[idx]!;
    const merged = {
      ...current,
      title: patch.title ?? current.title,
      bg: patch.bg ?? current.bg,
      cam: patch.cam ?? current.cam,
      cast: patch.cast ?? current.cast,
    };

    const parsed = SceneDslSchema.safeParse(merged);
    if (!parsed.success) {
      return jsonResponse(
        { error: "Некоректні параметри сцени", issues: parsed.error.issues },
        400
      );
    }

    const nextScenes = scenes.map((s, i) => (i === idx ? parsed.data : s));
    const nextDsl: EpisodeDsl = { ...existingDsl, scenes: nextScenes };
    const tokens = estimateEpisodeTokens(nextDsl);

    db.query(
      "UPDATE episodes SET dsl_json = ?1, estimated_tokens = ?2, updated_at = datetime('now') WHERE id = ?3"
    ).run(JSON.stringify(nextDsl), tokens, episodeId);

    return jsonResponse({ ok: true, scene: parsed.data, dsl: nextDsl });
  }

  // DELETE /api/episodes/:episodeId/scenes/:sceneId — видалити сцену з епізоду
  const deleteMatch = pathname.match(/^\/api\/episodes\/([^/]+)\/scenes\/([^/]+)$/);
  if (req.method === "DELETE" && deleteMatch?.[1] && deleteMatch?.[2]) {
    const episodeId = decodeURIComponent(deleteMatch[1]);
    const sceneId = decodeURIComponent(deleteMatch[2]);

    const row = db
      .query<EpisodeRow, [string]>(
        "SELECT id, title, dsl_json, dirty_lines_json FROM episodes WHERE id = ?1 LIMIT 1"
      )
      .get(episodeId);
    if (!row) {
      return jsonResponse({ error: "Епізод не знайдено" }, 404);
    }

    const existingDsl = JSON.parse(row.dsl_json) as EpisodeDsl;
    const scenes = extractScenes(existingDsl);
    if (scenes.length <= 1) {
      return jsonResponse(
        { error: "Неможливо видалити єдину сцену епізоду" },
        400
      );
    }

    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) {
      return jsonResponse({ error: "Сцену не знайдено" }, 404);
    }

    const nextScenes = scenes.filter((s) => s.id !== sceneId);
    const first = nextScenes[0]!;
    const nextDsl: EpisodeDsl = {
      ...existingDsl,
      bg: first.bg,
      cam: first.cam,
      cast: first.cast,
      lines: first.lines.length > 0 ? first.lines : existingDsl.lines,
      acts: first.acts,
      scenes: nextScenes,
    };
    const tokens = estimateEpisodeTokens(nextDsl);

    db.query(
      "UPDATE episodes SET dsl_json = ?1, estimated_tokens = ?2, updated_at = datetime('now') WHERE id = ?3"
    ).run(JSON.stringify(nextDsl), tokens, episodeId);

    return jsonResponse({ ok: true, deletedSceneId: sceneId, dsl: nextDsl });
  }

  return null;
}
