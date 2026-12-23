import { existsSync, mkdirSync, rmSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import type {
  CharacterRig,
  EpisodeDsl,
  ResolvedEpisodeTimeline,
} from "@syntheframe/dsl";
import {
  detectMimeType,
  resolveSafeAssetFilePath,
} from "./asset-storage";
import {
  detectChromiumBin,
  resolveDesktopDistDir,
} from "./render-capabilities";

export interface HeadlessStageAssetBundle {
  rigsById: Record<string, CharacterRig>;
  customPresets: Array<{
    id: string;
    name: string;
    description_uk: string;
    gsapConfig: Record<string, unknown>;
    fallback_action: string;
  }>;
  backgrounds: Array<{
    id: string;
    kind: string;
    name: string;
    file_path: string;
    is_valid: number;
    meta?: {
      filePath?: string;
      ambientTint?: string;
      tintOpacity?: number;
    };
  }>;
}

export interface HeadlessRenderFramesOptions {
  episode: EpisodeDsl;
  timeline: ResolvedEpisodeTimeline;
  assets: HeadlessStageAssetBundle;
  assetsRootDir: string;
  tmpDir: string;
  signal?: AbortSignal;
  frameFormat?: "jpeg" | "png";
  onFrame: (frameBytes: Uint8Array, frameIndex: number, totalFrames: number) => Promise<void> | void;
  onLog?: (msg: string) => void;
}

function distMimeType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".woff") return "font/woff";
  return detectMimeType(filePath);
}

class MinimalCdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (val: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          id?: number;
          result?: Record<string, unknown>;
          error?: { message?: string };
        };
        if (typeof msg.id === "number") {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message ?? "CDP error"));
            } else {
              entry.resolve(msg.result ?? {});
            }
          }
        }
      } catch {
        // ignore malformed CDP message
      }
    });
    ws.addEventListener("close", () => {
      for (const [, entry] of this.pending) {
        entry.reject(new Error("CDP WebSocket закрито до завершення запиту"));
      }
      this.pending.clear();
    });
  }

  static connect(wsUrl: string): Promise<MinimalCdpClient> {
    return new Promise((resolveClient, rejectClient) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        rejectClient(new Error(`Таймаут підключення до CDP: ${wsUrl}`));
      }, 10_000);

      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolveClient(new MinimalCdpClient(ws));
      });
      ws.addEventListener("error", () => {
        clearTimeout(timer);
        rejectClient(new Error(`Не вдалося підключитися до CDP: ${wsUrl}`));
      });
    });
  }

  send(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    return new Promise((resolveCmd, rejectCmd) => {
      this.pending.set(id, { resolve: resolveCmd, reject: rejectCmd });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T = unknown>(
    expression: string,
    awaitPromise = false
  ): Promise<T> {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    const exc = res.exceptionDetails as
      | { text?: string; exception?: { description?: string } }
      | undefined;
    if (exc) {
      throw new Error(
        `Stage JS error: ${exc.exception?.description ?? exc.text ?? "unknown"}`
      );
    }
    const result = res.result as { value?: T } | undefined;
    return result?.value as T;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function waitForDevToolsPort(
  stderrStream: ReadableStream<Uint8Array>,
  timeoutMs = 15_000
): Promise<number> {
  const reader = stderrStream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      const remaining = Math.max(50, deadline - Date.now());
      const chunk = await Promise.race([
        reader.read(),
        new Promise<{ done: true; value: undefined }>((res) =>
          setTimeout(() => res({ done: true, value: undefined }), remaining)
        ),
      ]);
      if (chunk.value) {
        buffer += decoder.decode(chunk.value, { stream: true });
        const match = buffer.match(
          /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//
        );
        if (match?.[1]) {
          return parseInt(match[1], 10);
        }
      }
      if (chunk.done) break;
    }
  } finally {
    reader.releaseLock();
  }
  throw new Error(
    `Chromium не відкрив DevTools порт. Лог: ${buffer.slice(0, 320)}`
  );
}

async function resolvePageTargetWsUrl(port: number): Promise<string> {
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const res = await fetch(`${base}/json/list`);
      if (res.ok) {
        const targets = (await res.json()) as Array<{
          type?: string;
          webSocketDebuggerUrl?: string;
        }>;
        const page = targets.find(
          (t) => t.type === "page" && t.webSocketDebuggerUrl
        );
        if (page?.webSocketDebuggerUrl) {
          return page.webSocketDebuggerUrl;
        }
      }
    } catch {
      // retry
    }
    await Bun.sleep(120);
  }
  throw new Error(`Не знайдено CDP page-target на порту ${port}`);
}

function startEphemeralStageServer(
  distDir: string,
  assetsRootDir: string
): ReturnType<typeof Bun.serve> {
  const distRoot = resolve(distDir);
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      const { pathname } = url;

      if (pathname.startsWith("/api/media/assets/")) {
        const rel = decodeURIComponent(
          pathname.slice("/api/media/assets/".length)
        );
        const full = resolveSafeAssetFilePath(assetsRootDir, rel);
        if (!full || !existsSync(full)) {
          return new Response("Not found", { status: 404 });
        }
        return new Response(Bun.file(full), {
          headers: { "Content-Type": detectMimeType(full) },
        });
      }

      if (pathname === "/render-stage" || pathname === "/") {
        return new Response(Bun.file(join(distRoot, "index.html")), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      const candidate = resolve(distRoot, pathname.replace(/^\/+/, ""));
      if (candidate.startsWith(`${distRoot}/`) && existsSync(candidate)) {
        return new Response(Bun.file(candidate), {
          headers: { "Content-Type": distMimeType(candidate) },
        });
      }

      return new Response(Bun.file(join(distRoot, "index.html")), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    },
  });
}

/**
 * Рендерить кожен кадр 2D-сцени (`HyperFramesStage2D` + GSAP) через Headless Chromium
 * у 1080×1920 (360×640 @ 3x DPR) і передає сирі PNG-байти напряму у колбек (для pipe в FFmpeg).
 */
export async function renderStageFramesWithChromium(
  opts: HeadlessRenderFramesOptions
): Promise<{ renderedFrames: number }> {
  const chromiumBin = detectChromiumBin();
  if (!chromiumBin) {
    throw new Error("Headless Chromium не знайдено в системі");
  }

  const explicitUrl = process.env.SYNTHEFRAME_RENDER_STAGE_URL?.trim();
  const distDir = explicitUrl ? null : resolveDesktopDistDir();
  if (!explicitUrl && !distDir) {
    throw new Error(
      "Збірка apps/desktop/dist не знайдена (виконайте bun run build)"
    );
  }

  const server = distDir
    ? startEphemeralStageServer(distDir, opts.assetsRootDir)
    : null;
  const stageUrl = explicitUrl || `http://127.0.0.1:${server!.port}/render-stage`;
  const profileDir = join(opts.tmpDir, "chromium-profile");
  mkdirSync(profileDir, { recursive: true });
  const useGpuRaster =
    process.env.SYNTHEFRAME_CHROMIUM_GL !== "0" &&
    process.platform === "linux" &&
    existsSync("/dev/dri/renderD128");

  opts.onLog?.(
    `Headless Chromium: запуск сцени 1080×1920 (360×640@3x) · ${opts.timeline.totalFrames} кадрів...`
  );

  const proc = Bun.spawn(
    [
      chromiumBin,
      "--headless=new",
      "--no-sandbox",
      ...(useGpuRaster
        ? [
            "--use-gl=angle",
            "--use-angle=gl",
            "--ignore-gpu-blocklist",
            "--enable-gpu-rasterization",
            "--enable-zero-copy",
          ]
        : []),
      "--disable-gpu-sandbox",
      "--disable-dev-shm-usage",
      "--disable-crash-reporter",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--hide-scrollbars",
      "--mute-audio",
      "--window-size=1080,1920",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    {
      stdout: "ignore",
      stderr: "pipe",
      env: {
        ...process.env,
        HOME: profileDir,
        XDG_CONFIG_HOME: join(profileDir, ".config"),
        XDG_CACHE_HOME: join(profileDir, ".cache"),
        XDG_DATA_HOME: join(profileDir, ".local", "share"),
      },
    }
  );

  let cdp: MinimalCdpClient | null = null;
  try {
    const port = await waitForDevToolsPort(proc.stderr);
    const wsUrl = await resolvePageTargetWsUrl(port);
    cdp = await MinimalCdpClient.connect(wsUrl);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 360,
      height: 640,
      deviceScaleFactor: 3,
      mobile: false,
    });

    await cdp.send("Page.navigate", { url: stageUrl });

    // Чекаємо ініціалізації /render-stage
    let ready = false;
    for (let i = 0; i < 120; i++) {
      try {
        ready = Boolean(
          await cdp.evaluate<boolean>("Boolean(window.__SYNTHEFRAME_READY__)")
        );
        if (ready) break;
      } catch {
        // page still loading
      }
      await Bun.sleep(125);
    }
    if (!ready) {
      throw new Error(`Сторінка ${stageUrl} не ініціалізувала __SYNTHEFRAME_READY__`);
    }

    const payload = {
      episode: opts.episode,
      timeline: opts.timeline,
      rigsById: opts.assets.rigsById,
      customPresets: opts.assets.customPresets,
      backgrounds: opts.assets.backgrounds,
    };

    await cdp.evaluate(
      `window.__SYNTHEFRAME_LOAD__(${JSON.stringify(payload)})`,
      true
    );

    const frameFormat = opts.frameFormat ?? "jpeg";
    const totalFrames = Math.max(1, opts.timeline.totalFrames);
    const renderStartedAt = performance.now();
    let seekMs = 0;
    let captureMs = 0;
    let deliverMs = 0;
    const throwIfCancelled = () => {
      if (opts.signal?.aborted) {
        const err = new Error("Рендер скасовано");
        err.name = "AbortError";
        throw err;
      }
    };
    for (let frame = 0; frame < totalFrames; frame++) {
      throwIfCancelled();
      const tSeek = performance.now();
      await cdp.evaluate(`window.__SYNTHEFRAME_SEEK__(${frame})`, true);
      seekMs += performance.now() - tSeek;

      throwIfCancelled();
      const tCapture = performance.now();
      const shot = await cdp.send(
        "Page.captureScreenshot",
        frameFormat === "png"
          ? { format: "png", fromSurface: true }
          : { format: "jpeg", quality: 85, fromSurface: true }
      );
      captureMs += performance.now() - tCapture;

      throwIfCancelled();
      const base64 = String(shot.data ?? "");
      if (!base64) {
        throw new Error(`Порожній кадр ${frame} від Chromium`);
      }
      const frameBytes = Buffer.from(base64, "base64");
      const tDeliver = performance.now();
      await opts.onFrame(frameBytes, frame, totalFrames);
      deliverMs += performance.now() - tDeliver;
    }

    const totalMs = performance.now() - renderStartedAt;
    opts.onLog?.(
      `Headless Chromium: ${totalFrames} кадрів за ${(totalMs / 1000).toFixed(1)}с (${(totalMs / totalFrames).toFixed(0)} мс/кадр; seek ${seekMs.toFixed(0)}мс, capture ${captureMs.toFixed(0)}мс, ffmpeg-pipe ${deliverMs.toFixed(0)}мс)`
    );
    return { renderedFrames: totalFrames };
  } finally {
    cdp?.close();
    try {
      proc.kill();
    } catch {
      // ignore
    }
    await proc.exited.catch(() => undefined);
    server?.stop(true);
    rmSync(profileDir, { recursive: true, force: true });
  }
}
