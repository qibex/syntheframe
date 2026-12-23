import { invoke } from "@tauri-apps/api/core";
import { Command } from "@tauri-apps/plugin-shell";
import {
  EpisodeDslSchema,
  type BeatSyncArtifact,
  type Emotion,
  type EpisodeDsl,
} from "@syntheframe/dsl";

export interface SidecarHealth {
  ok: boolean;
  service: string;
  runtime: string;
  dbPath: string;
  cacheRootDir?: string;
  tables: string[];
  counts: {
    projects: number;
    episodes: number;
    assets: number;
    tts_cache: number;
    custom_presets: number;
    render_jobs: number;
  };
  renderConcurrency: number;
  ramRssMb: number;
  renderCapabilities?: {
    compositor?: { active: string; chromium: string | null };
    tts: {
      active: string;
      edgeTts?: string | null;
      geminiTts?: { configured: boolean; model: string };
    };
    whisper: { ready: boolean; fallback: string };
    rhubarb: { ready: boolean; fallback: string };
    ffmpeg: { bin: string | null; vaapi: boolean };
  };
}

export interface StoredEpisodePayload {
  id: string;
  project_id: string;
  title: string;
  status: string;
  estimated_tokens: number;
  duration_sec: number;
  dsl: EpisodeDsl;
  dirtyLines: string[];
  audioCache: Record<string, BeatSyncArtifact>;
}

export interface SaveEpisodeResult {
  ok: boolean;
  persistedToSqlite: boolean;
  estimatedTokens?: number;
  durationSec?: number;
}

export interface SyncBeatClientInput {
  lineId: string;
  episodeId: string;
  character: string;
  emotion: Emotion;
  text: string;
  provider?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  voiceStyle?: string;
  manualAudioHash?: string;
  force?: boolean;
}

export interface UploadManualBeatAudioInput {
  lineId: string;
  episodeId: string;
  character: string;
  emotion: Emotion;
  text: string;
  file: File;
  trimSilence?: boolean;
  speed?: number;
  gainDb?: number;
  normalize?: boolean;
}

const DEFAULT_SIDECAR_URL = "http://127.0.0.1:4317";
const LOCAL_CACHE_PREFIX = "syntheframe_episode_backup_";
let resolvedBaseUrl: string | null = null;
let sidecarBootAttempted = false;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getSidecarBaseUrl(): Promise<string> {
  if (resolvedBaseUrl) {
    return resolvedBaseUrl;
  }

  if (isTauriRuntime()) {
    try {
      const urlFromRust = await invoke<string>("get_sidecar_url");
      if (urlFromRust) {
        resolvedBaseUrl = urlFromRust;
        return urlFromRust;
      }
    } catch {
      // Fallback до локального порту sidecar
    }
  }

  const envUrl = import.meta.env.VITE_SIDECAR_URL;
  const fallbackUrl =
    typeof envUrl === "string" && envUrl.trim().length > 0
      ? envUrl.trim()
      : DEFAULT_SIDECAR_URL;
  resolvedBaseUrl = fallbackUrl;
  return fallbackUrl;
}

function absolutizeAudioUrl(baseUrl: string, audioUrl: string): string {
  if (!audioUrl) return "";
  if (audioUrl.startsWith("http://") || audioUrl.startsWith("https://")) {
    return audioUrl;
  }
  return `${baseUrl.replace(/\/$/, "")}${audioUrl.startsWith("/") ? "" : "/"}${audioUrl}`;
}

async function trySpawnTauriSidecarIfNeeded(baseUrl: string): Promise<void> {
  if (!isTauriRuntime() || sidecarBootAttempted) {
    return;
  }
  sidecarBootAttempted = true;

  try {
    const ping = await fetch(`${baseUrl}/api/health`);
    if (ping.ok) return;
  } catch {
    try {
      const cmd = Command.sidecar("binaries/syntheframe-sidecar");
      await cmd.spawn();
      await new Promise((r) => setTimeout(r, 450));
    } catch {
      // У режимі dev sidecar запускається через bun run dev:sidecar
    }
  }
}

export async function fetchSidecarHealth(): Promise<SidecarHealth> {
  const baseUrl = await getSidecarBaseUrl();
  await trySpawnTauriSidecarIfNeeded(baseUrl);

  const res = await fetch(`${baseUrl}/api/health`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as SidecarHealth;
}

export async function fetchEpisodeById(
  episodeId: string
): Promise<StoredEpisodePayload> {
  const baseUrl = await getSidecarBaseUrl();
  await trySpawnTauriSidecarIfNeeded(baseUrl);

  const res = await fetch(
    `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}`
  );
  if (!res.ok) {
    throw new Error(`Не вдалося завантажити епізод (${res.status})`);
  }
  const data = (await res.json()) as {
    episode: StoredEpisodePayload & {
      audioCache?: Record<string, BeatSyncArtifact>;
    };
  };
  const validatedDsl = EpisodeDslSchema.parse(data.episode.dsl);

  const normalizedCache: Record<string, BeatSyncArtifact> = {};
  for (const [k, art] of Object.entries(data.episode.audioCache ?? {})) {
    normalizedCache[k] = {
      ...art,
      audioUrl: absolutizeAudioUrl(baseUrl, art.audioUrl),
    };
  }

  return {
    ...data.episode,
    dsl: validatedDsl,
    dirtyLines: Array.isArray(data.episode.dirtyLines)
      ? data.episode.dirtyLines
      : [],
    audioCache: normalizedCache,
  };
}

export async function syncBeatWithSidecar(
  input: SyncBeatClientInput
): Promise<BeatSyncArtifact> {
  const baseUrl = await getSidecarBaseUrl();
  await trySpawnTauriSidecarIfNeeded(baseUrl);

  const res = await fetch(
    `${baseUrl}/api/beats/${encodeURIComponent(input.lineId)}/sync`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        episodeId: input.episodeId,
        character: input.character,
        emotion: input.emotion,
        text: input.text,
        provider: input.provider,
        geminiApiKey: input.geminiApiKey,
        geminiModel: input.geminiModel,
        voiceStyle: input.voiceStyle,
        manualAudioHash: input.manualAudioHash,
        force: input.force,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Помилка синхронізації (${res.status}): ${errText}`);
  }

  const body = (await res.json()) as { ok: boolean; beat: BeatSyncArtifact };
  return {
    ...body.beat,
    audioUrl: absolutizeAudioUrl(baseUrl, body.beat.audioUrl),
  };
}

export async function uploadManualBeatAudioWithSidecar(
  input: UploadManualBeatAudioInput
): Promise<{ beat: BeatSyncArtifact; manualAudioHash: string }> {
  const baseUrl = await getSidecarBaseUrl();
  await trySpawnTauriSidecarIfNeeded(baseUrl);

  const form = new FormData();
  form.append("file", input.file);
  form.append("episodeId", input.episodeId);
  form.append("character", input.character);
  form.append("emotion", input.emotion);
  form.append("text", input.text);
  form.append("trimSilence", String(Boolean(input.trimSilence)));
  form.append("speed", String(input.speed ?? 1));
  form.append("gainDb", String(input.gainDb ?? 0));
  form.append("normalize", String(input.normalize ?? true));

  const res = await fetch(
    `${baseUrl}/api/beats/${encodeURIComponent(input.lineId)}/upload-audio`,
    {
      method: "POST",
      body: form,
    }
  );

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errBody.error ?? `Помилка завантаження озвучки (${res.status})`
    );
  }

  const body = (await res.json()) as {
    ok: boolean;
    beat: BeatSyncArtifact;
    manualAudioHash: string;
  };
  return {
    beat: {
      ...body.beat,
      audioUrl: absolutizeAudioUrl(baseUrl, body.beat.audioUrl),
    },
    manualAudioHash: body.manualAudioHash,
  };
}

export async function saveEpisodeToSidecar(
  episodeId: string,
  dsl: EpisodeDsl,
  dirtyLines: string[]
): Promise<SaveEpisodeResult> {
  const validated = EpisodeDslSchema.parse(dsl);

  try {
    localStorage.setItem(
      `${LOCAL_CACHE_PREFIX}${episodeId}`,
      JSON.stringify({ dsl: validated, dirtyLines })
    );
  } catch {
    // Ігноруємо обмеження приватного режиму WebView
  }

  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: validated.title,
          dsl: validated,
          dirtyLines,
        }),
      }
    );
    if (!res.ok) {
      return { ok: false, persistedToSqlite: false };
    }
    const body = (await res.json()) as {
      ok: boolean;
      estimatedTokens?: number;
      durationSec?: number;
    };
    return {
      ok: Boolean(body.ok),
      persistedToSqlite: true,
      estimatedTokens: body.estimatedTokens,
      durationSec: body.durationSec,
    };
  } catch {
    return { ok: true, persistedToSqlite: false };
  }
}

export function loadLocalEpisodeBackup(
  episodeId: string
): { dsl: EpisodeDsl; dirtyLines: string[] } | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${episodeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { dsl: unknown; dirtyLines?: string[] };
    return {
      dsl: EpisodeDslSchema.parse(parsed.dsl),
      dirtyLines: Array.isArray(parsed.dirtyLines) ? parsed.dirtyLines : [],
    };
  } catch {
    return null;
  }
}
