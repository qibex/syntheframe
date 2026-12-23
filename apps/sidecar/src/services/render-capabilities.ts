import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { resolveGeminiApiKey, resolveGeminiTtsModel } from "./tts-provider";

export interface RenderCapabilities {
  compositor: {
    chromium: string | null;
    desktopDist: string | null;
    active: "chromium-stage2d" | "ffmpeg-placeholder";
  };
  tts: {
    geminiTts: {
      configured: boolean;
      model: string;
    };
    edgeTts: string | null;
    piper: string | null;
    piperModel: string | null;
    espeakNg: string | null;
    active: "gemini-tts" | "edge-tts" | "piper" | "espeak-ng" | "synthetic-pcm";
  };
  whisper: {
    bin: string | null;
    model: string | null;
    ready: boolean;
    fallback: "pcm-word-aligner";
  };
  rhubarb: {
    bin: string | null;
    ready: boolean;
    fallback: "uk-phonetic-pcm";
  };
  ffmpeg: {
    bin: string | null;
    ffprobe: string | null;
    vaapiDevice: string | null;
    vaapi: boolean;
  };
}

function resolveBin(envKey: string, names: string[]): string | null {
  const explicit = process.env[envKey]?.trim();
  if (explicit) return existsSync(explicit) ? explicit : null;
  for (const name of names) {
    const found = Bun.which(name);
    if (found) return found;
  }
  return null;
}

function resolveModel(envKey: string): string | null {
  const explicit = process.env[envKey]?.trim();
  if (!explicit) return null;
  return existsSync(explicit) ? explicit : null;
}

export function detectChromiumBin(): string | null {
  return resolveBin("SYNTHEFRAME_CHROMIUM_BIN", [
    "chromium-browser",
    "chromium",
    "google-chrome",
    "google-chrome-stable",
  ]);
}

export function resolveDesktopDistDir(): string | null {
  const explicit = process.env.SYNTHEFRAME_DESKTOP_DIST_DIR?.trim();
  if (explicit) {
    return existsSync(join(explicit, "index.html")) ? resolve(explicit) : null;
  }
  const candidate = resolve(import.meta.dir, "../../../desktop/dist");
  return existsSync(join(candidate, "index.html")) ? candidate : null;
}

/** Визначає, які реальні CLI-інструменти рендеру доступні, а які працюють через fallback. */
export function detectRenderCapabilities(): RenderCapabilities {
  const chromium = detectChromiumBin();
  const desktopDist = resolveDesktopDistDir();
  const hasStageUrl = Boolean(process.env.SYNTHEFRAME_RENDER_STAGE_URL?.trim());
  const forcePlaceholder = process.env.SYNTHEFRAME_COMPOSITOR === "placeholder";
  const compositorActive =
    !forcePlaceholder && chromium && (desktopDist || hasStageUrl)
      ? "chromium-stage2d"
      : "ffmpeg-placeholder";

  const geminiConfigured = Boolean(resolveGeminiApiKey());
  const geminiModel = resolveGeminiTtsModel();
  const edgeTts = resolveBin("SYNTHEFRAME_EDGE_TTS_BIN", ["edge-tts"]);
  const piper = resolveBin("SYNTHEFRAME_PIPER_BIN", ["piper"]);
  const piperModel = resolveModel("SYNTHEFRAME_PIPER_MODEL");
  const espeakNg = resolveBin("SYNTHEFRAME_ESPEAK_BIN", ["espeak-ng", "espeak"]);

  const activeTts: RenderCapabilities["tts"]["active"] = geminiConfigured
    ? "gemini-tts"
    : edgeTts
      ? "edge-tts"
      : piper && piperModel
        ? "piper"
        : espeakNg
          ? "espeak-ng"
          : "synthetic-pcm";

  const whisperBin = resolveBin("SYNTHEFRAME_WHISPER_BIN", [
    "whisper-cli",
    "whisper-cpp",
  ]);
  const whisperModel = resolveModel("SYNTHEFRAME_WHISPER_MODEL");

  const rhubarbBin = resolveBin("SYNTHEFRAME_RHUBARB_BIN", ["rhubarb"]);
  const ffmpegBin = resolveBin("SYNTHEFRAME_FFMPEG_BIN", ["ffmpeg"]);
  const ffprobeBin = resolveBin("SYNTHEFRAME_FFPROBE_BIN", ["ffprobe"]);
  const vaapiDevice = existsSync("/dev/dri/renderD128")
    ? "/dev/dri/renderD128"
    : null;

  return {
    compositor: {
      chromium,
      desktopDist,
      active: compositorActive,
    },
    tts: {
      geminiTts: {
        configured: geminiConfigured,
        model: geminiModel,
      },
      edgeTts,
      piper,
      piperModel,
      espeakNg,
      active: activeTts,
    },
    whisper: {
      bin: whisperBin,
      model: whisperModel,
      ready: Boolean(whisperBin && whisperModel),
      fallback: "pcm-word-aligner",
    },
    rhubarb: {
      bin: rhubarbBin,
      ready: Boolean(rhubarbBin),
      fallback: "uk-phonetic-pcm",
    },
    ffmpeg: {
      bin: ffmpegBin,
      ffprobe: ffprobeBin,
      vaapiDevice,
      vaapi: Boolean(ffmpegBin && vaapiDevice),
    },
  };
}

export function formatCapabilitiesSummary(caps: RenderCapabilities): string {
  const tts = caps.tts.active;
  const whisper = caps.whisper.ready
    ? "whisper.cpp"
    : `fallback:${caps.whisper.fallback}`;
  const rhubarb = caps.rhubarb.ready
    ? "rhubarb"
    : `fallback:${caps.rhubarb.fallback}`;
  const ffmpeg = caps.ffmpeg.bin
    ? caps.ffmpeg.vaapi
      ? "ffmpeg+vaapi"
      : "ffmpeg"
    : "missing";
  const comp =
    caps.compositor.active === "chromium-stage2d"
      ? "Chromium-2D"
      : "placeholder";
  return `Stage=${comp} · TTS=${tts} · Whisper=${whisper} · Rhubarb=${rhubarb} · FFmpeg=${ffmpeg}`;
}
