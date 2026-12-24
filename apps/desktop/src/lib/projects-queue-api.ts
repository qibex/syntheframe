import {
  MIN_VIDEO_DURATION_SEC,
  SAMPLE_EPISODE_DSL,
  estimateEpisodeTokens,
  type EpisodeDsl,
} from "@syntheframe/dsl";
import { getSidecarBaseUrl } from "./sidecar";

export type EpisodeStatusCode =
  | "draft"
  | "voiced"
  | "rendering"
  | "ready"
  | "failed";

export interface EpisodeSummaryItem {
  id: string;
  project_id: string;
  title: string;
  status: EpisodeStatusCode;
  estimated_tokens: number;
  duration_sec: number;
  output_mp4_path: string | null;
  updated_at: string;
  dsl: EpisodeDsl;
  dirtyLines: string[];
}

export type RenderStepCode =
  | "tts"
  | "whisper"
  | "rhubarb"
  | "hyperframes"
  | "ffmpeg"
  | "done";

export interface RenderJobItem {
  id: string;
  episode_id: string;
  episode_title: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  step: RenderStepCode;
  progress: number;
  logs_text: string;
  output_path: string | null;
  error_text: string | null;
  created_at: string;
  updated_at: string;
}

export interface RenderQueueSnapshot {
  jobs: RenderJobItem[];
  telemetry: {
    concurrencyLimit: number;
    ramRssMb: number;
    rendersDir: string;
  };
  baseUrl: string;
}

export async function fetchEpisodesList(): Promise<EpisodeSummaryItem[]> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/episodes`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { episodes: EpisodeSummaryItem[] };
    return body.episodes;
  } catch {
    return [
      {
        id: SAMPLE_EPISODE_DSL.id,
        project_id: "proj_neon_kitchen",
        title: SAMPLE_EPISODE_DSL.title ?? "Еп. 14 — Розумний тостер",
        status: "voiced",
        estimated_tokens: estimateEpisodeTokens(SAMPLE_EPISODE_DSL),
        duration_sec: MIN_VIDEO_DURATION_SEC,
        output_mp4_path: null,
        updated_at: new Date().toISOString(),
        dsl: SAMPLE_EPISODE_DSL,
        dirtyLines: ["l2"],
      },
    ];
  }
}

export async function createNewEpisodeApi(
  title?: string
): Promise<EpisodeSummaryItem | null> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/episodes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { episode: EpisodeSummaryItem };
    return body.episode;
  } catch {
    return null;
  }
}

export interface RenderJobTtsConfig {
  ttsProvider?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export async function enqueueRenderJobApi(
  episodeId: string,
  ttsConfig?: RenderJobTtsConfig
): Promise<RenderJobItem | null> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/render-jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ episodeId, ...ttsConfig }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { job: RenderJobItem };
    return body.job;
  } catch {
    return null;
  }
}

export async function fetchRenderQueueSnapshot(): Promise<RenderQueueSnapshot> {
  const baseUrl = await getSidecarBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/render-jobs`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as Omit<RenderQueueSnapshot, "baseUrl">;
    return { ...body, baseUrl };
  } catch {
    return {
      jobs: [],
      telemetry: { concurrencyLimit: 1, ramRssMb: 0, rendersDir: "apps/sidecar/data/renders" },
      baseUrl,
    };
  }
}

export async function cancelRenderJobApi(
  jobId: string
): Promise<{ ok: boolean; job?: RenderJobItem; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/render-jobs/${encodeURIComponent(jobId)}/cancel`,
      { method: "POST" }
    );
    const body = (await res.json().catch(() => ({}))) as {
      job?: RenderJobItem;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, job: body.job, error: body.error ?? `HTTP ${res.status}` };
    }
    return { ok: true, job: body.job };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Offline" };
  }
}

export interface StudioProjectItem {
  id: string;
  title: string;
  description: string;
  fps: number;
  width: number;
  height: number;
}

export async function fetchProjectsList(): Promise<StudioProjectItem[]> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/projects`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { projects: StudioProjectItem[] };
    return body.projects;
  } catch {
    return [];
  }
}

export async function deleteEpisodeApi(
  episodeId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Offline" };
  }
}

export async function openRenderFolderApi(
  jobId: string
): Promise<{ ok: boolean; folderPath?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/render-jobs/${encodeURIComponent(jobId)}/open-folder`,
      { method: "POST" }
    );
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; folderPath?: string };
  } catch {
    return { ok: false };
  }
}
