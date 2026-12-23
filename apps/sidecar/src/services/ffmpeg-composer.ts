import { existsSync } from "node:fs";

export interface FfmpegComposeOptions {
  durationSec: number;
  assFilePath: string;
  voiceSfxWavPath: string;
  musicBedWavPath: string;
  outMp4Path: string;
  preferVaApi?: boolean;
  signal?: AbortSignal;
  onLog: (line: string) => void;
}

export interface FfmpegComposeResult {
  encoderUsed: "h264_vaapi" | "libx264" | "mpeg4";
  outMp4Path: string;
}

export interface FfmpegPipedComposeOptions {
  fps: number;
  frameCodec?: "mjpeg" | "png";
  assFilePath: string;
  voiceSfxWavPath: string;
  musicBedWavPath: string;
  outMp4Path: string;
  preferVaApi?: boolean;
  signal?: AbortSignal;
  onLog: (line: string) => void;
  /** Подає JPEG/PNG-кадри послідовно у stdin FFmpeg */
  feedFrames: (writeFrame: (frameBytes: Uint8Array) => Promise<void>) => Promise<void>;
}

function createAbortError(): Error {
  const err = new Error("Рендер скасовано");
  err.name = "AbortError";
  return err;
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/,/g, "\\,");
}

function buildAudioDuckingAndLufsFilter(): string {
  // Дакінг музики під голос/SFX (sidechaincompress) + нормалізація гучності -14 LUFS
  return [
    "[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=2[v_sc][v_main]",
    "[2:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[m_in]",
    "[m_in][v_sc]sidechaincompress=threshold=0.025:ratio=6:attack=15:release=260[m_ducked]",
    "[v_main][m_ducked]amix=inputs=2:duration=first:weights=1.0 0.35,loudnorm=I=-14:TP=-1.5:LRA=11[aout]",
  ].join(";");
}

function buildBaseVideoFilter(assFilePath: string): string {
  const escapedAss = escapeFilterPath(assFilePath);
  return [
    "drawbox=x=64:y=260:w=952:h=1260:color=0x141418@0.92:t=fill",
    "drawbox=x=64:y=260:w=952:h=1260:color=0x3E90FF@0.35:t=4",
    "drawbox=x=350:y=660:w=380:h=460:color=0x1C1C22@0.95:t=fill",
    `ass='${escapedAss}'`,
  ].join(",");
}

async function runFfmpegArgs(args: string[]): Promise<{ ok: boolean; stderr: string }> {
  const ffmpegBin = process.env.SYNTHEFRAME_FFMPEG_BIN || Bun.which("ffmpeg") || "ffmpeg";
  const proc = Bun.spawn([ffmpegBin, ...args], {
    stdout: "ignore",
    stderr: "pipe",
  });
  const stderrText = await new Response(proc.stderr).text();
  const code = await proc.exited;
  return { ok: code === 0, stderr: stderrText };
}

/**
 * Зводить фінальний 9:16 (1080×1920, 24fps) `.mp4` із SFX, sidechain-дакінгом музики,
 * EBU R128 нормалізацією `-14 LUFS` та апаратним прискоренням `VA-API` (із авто-фолбеком на `libx264`).
 */
export async function composeFinalEpisodeMp4(
  opts: FfmpegComposeOptions
): Promise<FfmpegComposeResult> {
  if (opts.signal?.aborted) throw createAbortError();
  const durStr = Math.max(1.0, Math.round(opts.durationSec * 100) / 100).toFixed(2);
  const baseVf = buildBaseVideoFilter(opts.assFilePath);
  const audioAf = buildAudioDuckingAndLufsFilter();

  const vaDevice = "/dev/dri/renderD128";
  const canTryVaApi = (opts.preferVaApi ?? true) && existsSync(vaDevice);

  // 1. Спроба апаратного кодування VA-API (1080x1920 @ 24fps)
  if (canTryVaApi) {
    opts.onLog("FFmpeg: спроба апаратного кодування h264_vaapi (/dev/dri/renderD128)...");
    const vaFilter = `[0:v]${baseVf},format=nv12,hwupload[vout];${audioAf}`;
    const vaRes = await runFfmpegArgs([
      "-y",
      "-loglevel",
      "error",
      "-vaapi_device",
      vaDevice,
      "-f",
      "lavfi",
      "-i",
      `color=c=0x0A0A0C:s=1080x1920:r=24:d=${durStr}`,
      "-i",
      opts.voiceSfxWavPath,
      "-i",
      opts.musicBedWavPath,
      "-filter_complex",
      vaFilter,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "h264_vaapi",
      "-qp",
      "24",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      "-shortest",
      opts.outMp4Path,
    ]);

    if (vaRes.ok && existsSync(opts.outMp4Path)) {
      opts.onLog("FFmpeg: VA-API рендер завершено успішно (-14 LUFS + дакінг).");
      return { encoderUsed: "h264_vaapi", outMp4Path: opts.outMp4Path };
    }
    opts.onLog("FFmpeg: VA-API недоступний у поточному оточенні, перехід на libx264 (2 потоки RAM-guard)...");
  }

  // 2. Надійний фолбек libx264 (обмежено -threads 2 під 8 ГБ RAM)
  const swFilter = `[0:v]${baseVf},format=yuv420p[vout];${audioAf}`;
  const x264Res = await runFfmpegArgs([
    "-y",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x0A0A0C:s=1080x1920:r=24:d=${durStr}`,
    "-i",
    opts.voiceSfxWavPath,
    "-i",
    opts.musicBedWavPath,
    "-filter_complex",
    swFilter,
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-crf",
    "23",
    "-threads",
    "2",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    "-shortest",
    opts.outMp4Path,
  ]);

  if (x264Res.ok && existsSync(opts.outMp4Path)) {
    opts.onLog("FFmpeg: x264 рендер 1080×1920 24fps (-14 LUFS + дакінг) завершено.");
    return { encoderUsed: "libx264", outMp4Path: opts.outMp4Path };
  }

  throw new Error(`Помилка FFmpeg: ${x264Res.stderr.slice(0, 320)}`);
}

/**
 * Приймає потік PNG-кадрів 1080×1920 напряму через `stdin` (`image2pipe`),
 * накладає ASS-субтитри, зводить голос/SFX + sidechain-дакінг музики (-14 LUFS)
 * та кодує у H.264 MP4 (VA-API або libx264 `-threads 2`).
 */
export async function composePipedFramesEpisodeMp4(
  opts: FfmpegPipedComposeOptions
): Promise<FfmpegComposeResult> {
  const ffmpegBin =
    process.env.SYNTHEFRAME_FFMPEG_BIN || Bun.which("ffmpeg") || "ffmpeg";
  const escapedAss = escapeFilterPath(opts.assFilePath);
  const audioAf = buildAudioDuckingAndLufsFilter();
  const fpsStr = String(opts.fps || 24);
  const vaDevice = "/dev/dri/renderD128";
  const useVaApi = (opts.preferVaApi ?? true) && existsSync(vaDevice);

  // Для piped-потоку обираємо libx264 (або VA-API якщо явно підтримано, але libx264
  // гарантує 1 прохід без перезапуску Chromium у разі помилки драйвера VA-API).
  const tryVaApi = useVaApi && process.env.SYNTHEFRAME_PIPE_VAAPI === "1";

  const inputCodec = opts.frameCodec ?? "mjpeg";
  const args = tryVaApi
    ? [
        "-y",
        "-loglevel",
        "error",
        "-vaapi_device",
        vaDevice,
        "-f",
        "image2pipe",
        "-vcodec",
        inputCodec,
        "-framerate",
        fpsStr,
        "-i",
        "pipe:0",
        "-i",
        opts.voiceSfxWavPath,
        "-i",
        opts.musicBedWavPath,
        "-filter_complex",
        `[0:v]scale=1080:1920:flags=lanczos,ass='${escapedAss}',format=nv12,hwupload[vout];${audioAf}`,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "h264_vaapi",
        "-qp",
        "24",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "-shortest",
        opts.outMp4Path,
      ]
    : [
        "-y",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-vcodec",
        inputCodec,
        "-framerate",
        fpsStr,
        "-i",
        "pipe:0",
        "-i",
        opts.voiceSfxWavPath,
        "-i",
        opts.musicBedWavPath,
        "-filter_complex",
        `[0:v]scale=1080:1920:flags=lanczos,ass='${escapedAss}',format=yuv420p[vout];${audioAf}`,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-threads",
        "2",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "-shortest",
        opts.outMp4Path,
      ];

  opts.onLog(
    `FFmpeg pipe: кодування 1080×1920 @ ${fpsStr}fps (${tryVaApi ? "h264_vaapi" : "libx264 -threads 2"}) + ASS + -14 LUFS...`
  );

  if (opts.signal?.aborted) throw createAbortError();
  const proc = Bun.spawn([ffmpegBin, ...args], {
    stdin: "pipe",
    stdout: "ignore",
    stderr: "pipe",
  });

  const stderrPromise = new Response(proc.stderr).text();
  const onAbort = () => {
    try {
      proc.kill("SIGKILL");
    } catch {
      // process already exited
    }
  };
  opts.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    await opts.feedFrames(async (pngBytes) => {
      if (opts.signal?.aborted) throw createAbortError();
      proc.stdin.write(pngBytes);
      await proc.stdin.flush();
    });
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
    if (opts.signal?.aborted) onAbort();
    try {
      await proc.stdin.end();
    } catch {
      // ignore if already closed
    }
  }

  const [code, stderrText] = await Promise.all([proc.exited, stderrPromise]);
  if (opts.signal?.aborted) throw createAbortError();
  if (code === 0 && existsSync(opts.outMp4Path)) {
    const encoderUsed = tryVaApi ? "h264_vaapi" : "libx264";
    opts.onLog(
      `FFmpeg pipe: рендер 2D-сцени 1080×1920 (${encoderUsed}, -14 LUFS) завершено.`
    );
    return { encoderUsed, outMp4Path: opts.outMp4Path };
  }

  throw new Error(`Помилка FFmpeg pipe (code=${code}): ${stderrText.slice(0, 360)}`);
}
