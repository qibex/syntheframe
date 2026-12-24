import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import {
  MIN_VIDEO_DURATION_SEC,
  estimateEpisodeTokens,
  type EpisodeDsl,
} from "@syntheframe/dsl";
import {
  resolveRendersDir,
  type SingleThreadRenderQueue,
} from "../services/render-worker";

export async function handleQueueAndProjectsRoutes(
  req: Request,
  pathname: string,
  db: Database,
  dbPath: string,
  renderQueue: SingleThreadRenderQueue,
  corsHeaders: Record<string, string>,
  jsonResponse: (payload: unknown, status?: number) => Response
): Promise<Response | null> {
  // POST /api/episodes — створення нового епізоду ("+ Новий епізод")
  if (req.method === "POST" && pathname === "/api/episodes") {
    const body = (await req.json().catch(() => ({}))) as {
      title?: string;
      projectId?: string;
    };

    const projectRow = db
      .query<{ id: string }, []>("SELECT id FROM projects ORDER BY created_at ASC LIMIT 1")
      .get();
    const projectId = body.projectId ?? projectRow?.id ?? "proj_neon_kitchen";

    const countRow = db
      .query<{ count: number }, []>("SELECT COUNT(*) as count FROM episodes")
      .get();
    const epNum = (countRow?.count ?? 1) + 14;
    const epId = `ep_${epNum}_${Date.now().toString(36)}`;
    const title =
      body.title?.trim() || `Еп. ${epNum} — Нічний експеримент`;

    const charRows = db
      .query<{ meta_json: string }, []>(
        "SELECT meta_json FROM assets WHERE kind = 'character' ORDER BY name ASC LIMIT 2"
      )
      .all();
    const dbCharIds = charRows
      .map((row) => {
        try {
          const meta = JSON.parse(row.meta_json) as { id?: string };
          return typeof meta.id === "string" ? meta.id.trim() : "";
        } catch {
          return "";
        }
      })
      .filter(Boolean);
    const firstCharId = dbCharIds[0] || "ray";
    const secondCharId = dbCharIds[1] || firstCharId;

    const bgRow = db
      .query<{ meta_json: string }, []>(
        "SELECT meta_json FROM assets WHERE kind = 'background' ORDER BY name ASC LIMIT 1"
      )
      .get();
    let firstBgId = "lab_workbench";
    if (bgRow) {
      try {
        const meta = JSON.parse(bgRow.meta_json) as { id?: string };
        if (typeof meta.id === "string" && meta.id.trim()) firstBgId = meta.id.trim();
      } catch {
        // fallback на lab_workbench
      }
    }

    const line1Id = "s01_l1";
    const line2Id = "s01_l2";
    const cast = [
      { id: firstCharId, slot: "left" as const, flip: false },
      { id: secondCharId, slot: "right" as const, flip: true },
    ];
    const lines = [
      {
        id: line1Id,
        who: firstCharId,
        e: "calm" as const,
        t: "Камера пише? Перевіряємо новий вертикальний епізод.",
      },
      {
        id: line2Id,
        who: secondCharId,
        e: "joy" as const,
        t: "Звук у нормі, можна запускати автоматичний рендер!",
      },
    ];
    const acts = [
      { id: "a1", at: line1Id, dt: 0, dur: 0.6, do: "cam" as const, shot: "zoom_in" as const, target: firstCharId },
      { id: "a2", at: `after:${line1Id}`, dt: 0.1, dur: 0.4, do: "sfx" as const, sound: "whoosh", gain: 0.9 },
    ];

    const dsl: EpisodeDsl = {
      id: epId,
      title,
      bg: firstBgId,
      cam: "wide",
      cast,
      lines,
      acts,
      scenes: [
        {
          id: "sc_01",
          title: "Сцена 01",
          bg: firstBgId,
          cam: "wide",
          cast,
          lines,
          acts,
        },
      ],
      subtitles: {
        enabled: true,
        style: "dynamic",
        highlightColor: "#FACC15",
        position: "bottom",
      },
    };

    const tokens = estimateEpisodeTokens(dsl);
    db.query(
      `INSERT INTO episodes (id, project_id, title, status, dsl_json, dirty_lines_json, estimated_tokens, duration_sec)
       VALUES (?1, ?2, ?3, 'draft', ?4, ?5, ?6, ?7)`
    ).run(
      epId,
      projectId,
      title,
      JSON.stringify(dsl),
      JSON.stringify([line1Id, line2Id]),
      tokens,
      MIN_VIDEO_DURATION_SEC
    );

    return jsonResponse({
      ok: true,
      episode: {
        id: epId,
        project_id: projectId,
        title,
        status: "draft",
        estimated_tokens: tokens,
        duration_sec: MIN_VIDEO_DURATION_SEC,
        dsl,
        dirtyLines: [line1Id, line2Id],
      },
    }, 201);
  }

  // GET /api/render-jobs — стан черги та телеметрія RAM
  if (req.method === "GET" && pathname === "/api/render-jobs") {
    const mem = process.memoryUsage();
    return jsonResponse({
      jobs: renderQueue.listJobs(),
      telemetry: {
        concurrencyLimit: 1,
        ramRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
        rendersDir: resolveRendersDir(dbPath),
      },
    });
  }

  // POST /api/render-jobs — поставити епізод у однопотокову чергу рендеру MP4
  if (req.method === "POST" && pathname === "/api/render-jobs") {
    const body = (await req.json()) as {
      episodeId?: string;
      ttsProvider?: string;
      geminiApiKey?: string;
      geminiModel?: string;
    };
    const episodeId = (body.episodeId ?? "").trim();
    if (!episodeId) {
      return jsonResponse({ error: "Вкажіть episodeId" }, 400);
    }
    const provider = body.ttsProvider?.trim() || undefined;
    const geminiApiKey = body.geminiApiKey?.trim() || undefined;
    const geminiModel = body.geminiModel?.trim() || undefined;
    const job = renderQueue.enqueueEpisode(
      episodeId,
      provider || geminiApiKey || geminiModel
        ? { provider, geminiApiKey, geminiModel }
        : undefined
    );
    return jsonResponse({ ok: true, job }, 201);
  }

  // POST /api/render-jobs/:id/cancel — скасувати активне або заплановане завдання рендеру
  const cancelMatch = pathname.match(/^\/api\/render-jobs\/([^/]+)\/cancel$/);
  if (req.method === "POST" && cancelMatch?.[1]) {
    const jobId = decodeURIComponent(cancelMatch[1]);
    const job = renderQueue.cancelJob(jobId);
    if (!job) {
      return jsonResponse({ error: "Завдання рендеру не знайдено" }, 404);
    }
    if (job.status !== "cancelled") {
      return jsonResponse(
        { error: "Завдання вже завершено — скасувати неможливо", job },
        409
      );
    }
    return jsonResponse({ ok: true, job });
  }

  // POST /api/render-jobs/:id/open-folder — відкрити папку з готовим .mp4 у файловому менеджері ОС
  const openFolderMatch = pathname.match(/^\/api\/render-jobs\/([^/]+)\/open-folder$/);
  if (req.method === "POST" && openFolderMatch?.[1]) {
    const jobId = decodeURIComponent(openFolderMatch[1]);
    const job = renderQueue.getJob(jobId);
    const folderPath = job?.output_path
      ? dirname(job.output_path)
      : resolveRendersDir(dbPath);

    const opener =
      process.platform === "darwin"
        ? "open"
        : process.platform === "win32"
          ? "explorer"
          : "xdg-open";

    const bin = Bun.which(opener);
    if (bin && existsSync(folderPath)) {
      try {
        Bun.spawn([bin, folderPath], {
          stdout: "ignore",
          stderr: "ignore",
        });
      } catch {
        // Ігноруємо помилку headless-середовища без X11/Wayland
      }
    }

    return jsonResponse({
      ok: true,
      folderPath,
      outputPath: job?.output_path ?? null,
    });
  }

  // GET /api/render-jobs/:id/video.mp4 — потокова віддача MP4 з підтримкою Range для <video>
  const videoMatch = pathname.match(/^\/api\/render-jobs\/([^/]+)\/video\.mp4$/);
  if (req.method === "GET" && videoMatch?.[1]) {
    const jobId = decodeURIComponent(videoMatch[1]);
    const job = renderQueue.getJob(jobId);
    if (!job?.output_path || !existsSync(job.output_path)) {
      return jsonResponse({ error: "Файл MP4 ще не готовий" }, 404);
    }
    const file = Bun.file(job.output_path);
    const total = file.size;
    const range = req.headers.get("range");
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      const start = m?.[1] ? parseInt(m[1], 10) : 0;
      const end = m?.[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
      return new Response(file.slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": String(end - start + 1),
          ...corsHeaders,
        },
      });
    }
    return new Response(file, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(total),
        "Content-Disposition": `inline; filename="${job.episode_id}.mp4"`,
        ...corsHeaders,
      },
    });
  }

  return null;
}
