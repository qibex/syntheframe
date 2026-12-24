import { useEffect, useMemo, useRef, useState } from "react";
import {
  type CharacterRig,
  type EpisodeDsl,
  type ResolvedEpisodeTimeline,
  type ResolvedSceneSegment,
} from "@syntheframe/dsl";
import { HyperFramesStage2D } from "../../components/preview/HyperFramesStage2D";
import type { CustomPresetItem, SimpleAssetItem } from "../../lib/assets-api";

export interface RenderStagePayload {
  episode: EpisodeDsl;
  timeline: ResolvedEpisodeTimeline;
  rigsById: Record<string, CharacterRig>;
  customPresets: CustomPresetItem[];
  backgrounds: SimpleAssetItem[];
}

declare global {
  interface Window {
    __SYNTHEFRAME_READY__?: boolean;
    __SYNTHEFRAME_LOAD__?: (
      payload: RenderStagePayload
    ) => Promise<{ totalFrames: number; fps: number; scenes: number }>;
    __SYNTHEFRAME_SEEK__?: (frame: number) => Promise<{
      frame: number;
      sceneId: string;
      localTimeSec: number;
    }>;
  }
}

function singlePaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function doublePaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

const preloadedImageCache: HTMLImageElement[] = [];

function collectPayloadImageUrls(payload: RenderStagePayload): string[] {
  const urls = new Set<string>();
  const add = (u?: string) => {
    if (!u) return;
    const t = u.trim();
    if (!t) return;
    if (t.startsWith("/api/") || t.startsWith("http://") || t.startsWith("https://")) {
      urls.add(t);
    } else if (t.startsWith("workspace/assets/")) {
      urls.add(`/api/media/${t.slice("workspace/".length)}`);
    } else if (t.startsWith("assets/")) {
      urls.add(`/api/media/${t}`);
    }
  };

  const activeCharIds = new Set<string>();
  const scenes =
    payload.episode.scenes && payload.episode.scenes.length > 0
      ? payload.episode.scenes
      : [payload.episode];
  for (const sc of scenes) {
    for (const c of sc.cast ?? []) {
      activeCharIds.add(typeof c === "string" ? c : c.id);
    }
  }

  for (const bg of payload.backgrounds ?? []) {
    add(bg.meta?.filePath);
    add(bg.file_path);
  }
  for (const [charId, rig] of Object.entries(payload.rigsById ?? {})) {
    if (activeCharIds.size > 0 && !activeCharIds.has(charId) && !activeCharIds.has(rig.id)) {
      continue;
    }
    for (const layer of rig.layers ?? []) {
      add(layer.src);
      add(layer.spritesheet?.src);
    }
    if (rig.mimicry) {
      add(rig.mimicry.blinkSrc);
      for (const v of Object.values(rig.mimicry.eyesByEmotion ?? {})) add(v);
      for (const v of Object.values(rig.mimicry.browsByEmotion ?? {})) add(v);
      for (const v of Object.values(rig.mimicry.mouthByViseme ?? {})) add(v);
      for (const v of Object.values(rig.mimicry.fxByKey ?? {})) add(v);
    }
    for (const p of Object.values(rig.poses ?? {})) {
      add(p.fullSrc);
      add(p.torsoSrc);
      add(p.armLeftSrc);
      add(p.armRightSrc);
    }
  }
  return [...urls];
}

async function preloadAllPayloadAssets(payload: RenderStagePayload): Promise<void> {
  preloadedImageCache.length = 0;
  const urls = collectPayloadImageUrls(payload);
  await Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          preloadedImageCache.push(img);
          const done = () => resolve();
          img.onload = done;
          img.onerror = done;
          window.setTimeout(done, 800);
          img.src = url;
        })
    )
  );
}

async function waitForAllImages(): Promise<void> {
  const imgs = Array.from(document.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        window.setTimeout(done, 1500);
      });
    })
  );
}

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function OutroStageOverlay({
  title,
  outroTimeSec,
  outroDurationSec,
}: {
  title: string;
  outroTimeSec: number;
  outroDurationSec: number;
}) {
  const enter = easeOutCubic(outroTimeSec / 0.7);
  const exit = easeOutCubic(Math.max(0, outroDurationSec - outroTimeSec) / 0.45);
  const opacity = Math.min(1, Math.max(0, enter * exit));
  const lineProgress = easeOutCubic((outroTimeSec - 0.25) / 0.9);
  const pulse = 0.72 + 0.28 * Math.sin(outroTimeSec * 2.4);
  const cardShiftPx = (1 - enter) * 22;

  return (
    <div
      data-outro-card="true"
      className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden px-7 text-center"
      style={{ opacity }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 78% 56% at 50% 44%, rgba(14,18,28,0.76) 0%, rgba(7,9,14,0.93) 72%, rgba(4,5,8,0.98) 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-40"
        style={{
          background:
            "radial-gradient(ellipse 70% 90% at 50% 0%, rgba(62,144,255,0.22) 0%, transparent 72%)",
          opacity: pulse,
        }}
      />
      <div
        className="relative flex w-full max-w-[300px] flex-col items-center"
        style={{
          transform: `translateY(${cardShiftPx.toFixed(2)}px) scale(${(0.96 + 0.04 * enter).toFixed(4)})`,
        }}
      >
        <span
          className="text-[8px] font-semibold uppercase tracking-[0.42em] text-primary"
          style={{ textShadow: "0 0 14px rgba(62,144,255,0.65)" }}
        >
          SyntheFrame
        </span>
        <div
          className="mt-3 h-[1.5px] overflow-hidden rounded-full bg-white/10"
          style={{ width: `${Math.round(lineProgress * 100)}%` }}
        >
          <div className="h-full w-full bg-gradient-to-r from-primary via-[#64D2FF] to-transparent" />
        </div>
        <h1 className="mt-4 max-w-[280px] text-pretty font-display text-[24px] font-semibold leading-[1.14] text-white">
          {title}
        </h1>
        <p className="mt-3 text-[10px] font-medium uppercase tracking-[0.28em] text-white/55">
          Далі буде…
        </p>
        <div
          className="mt-5 flex items-center gap-1.5"
          aria-hidden="true"
        >
          {[0, 1, 2, 3, 4].map((idx) => {
            const wave = 0.35 + 0.65 * Math.abs(Math.sin(outroTimeSec * 2.2 + idx * 0.9));
            return (
              <span
                key={idx}
                className="w-[2px] rounded-full bg-primary"
                style={{ height: `${Math.round(4 + wave * 12)}px`, opacity: wave }}
              />
            );
          })}
        </div>
        <span className="mt-3 text-[8px] tracking-[0.18em] text-white/35">
          9:16 · 1080×1920 · 24 FPS
        </span>
      </div>
    </div>
  );
}

function pickActiveSegment(
  segments: ResolvedSceneSegment[],
  globalTimeSec: number
): ResolvedSceneSegment | undefined {
  if (segments.length === 0) return undefined;
  for (const seg of segments) {
    if (globalTimeSec >= seg.startSec && globalTimeSec < seg.endSec) {
      return seg;
    }
  }
  // Якщо кадр потрапив у коротку паузу між сценами — лишаємося на попередній сцені
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i]!;
    if (globalTimeSec >= seg.startSec) {
      return seg;
    }
  }
  return segments[0];
}

export function RenderStagePage() {
  const [payload, setPayload] = useState<RenderStagePayload | null>(null);
  const [frame, setFrame] = useState(0);
  const payloadRef = useRef<RenderStagePayload | null>(null);
  const lastSceneIdRef = useRef<string | null>(null);

  useEffect(() => {
    window.__SYNTHEFRAME_LOAD__ = async (nextPayload: RenderStagePayload) => {
      payloadRef.current = nextPayload;
      lastSceneIdRef.current = null;
      setPayload(nextPayload);
      setFrame(0);
      await preloadAllPayloadAssets(nextPayload);
      await doublePaint();
      await waitForAllImages();
      await singlePaint();
      return {
        totalFrames: nextPayload.timeline.totalFrames,
        fps: nextPayload.timeline.fps,
        scenes: nextPayload.timeline.scenes.length,
      };
    };

    window.__SYNTHEFRAME_SEEK__ = async (nextFrame: number) => {
      const current = payloadRef.current;
      const safeFrame = Math.max(0, Math.floor(nextFrame));
      setFrame(safeFrame);
      await singlePaint();

      if (!current) {
        return { frame: safeFrame, sceneId: "", localTimeSec: 0 };
      }
      const fps = current.timeline.fps || 24;
      const globalTimeSec = safeFrame / fps;
      const seg = pickActiveSegment(current.timeline.scenes, globalTimeSec);
      const sceneId = seg?.sceneId ?? "";
      if (sceneId && sceneId !== lastSceneIdRef.current) {
        lastSceneIdRef.current = sceneId;
        await waitForAllImages();
        await singlePaint();
      }
      const localTimeSec = seg
        ? Math.max(0, Math.min(seg.durationSec, globalTimeSec - seg.startSec))
        : 0;
      return { frame: safeFrame, sceneId, localTimeSec };
    };

    window.__SYNTHEFRAME_READY__ = true;

    return () => {
      window.__SYNTHEFRAME_READY__ = false;
      delete window.__SYNTHEFRAME_LOAD__;
      delete window.__SYNTHEFRAME_SEEK__;
    };
  }, []);

  const stageState = useMemo(() => {
    if (!payload || payload.timeline.scenes.length === 0) return null;
    const fps = payload.timeline.fps || 24;
    const globalTimeSec = frame / fps;
    const outroStartSec = payload.timeline.outroStartSec;
    const isOutro =
      outroStartSec !== undefined && globalTimeSec >= outroStartSec - 1e-6;
    const segment = pickActiveSegment(payload.timeline.scenes, globalTimeSec);
    if (!segment) return null;

    const localTimeSec = Math.max(
      0,
      Math.min(segment.durationSec, globalTimeSec - segment.startSec)
    );

    if (isOutro) {
      return {
        segment,
        localTimeSec: segment.durationSec,
        activeLine: undefined,
        isOutro: true,
        outroTimeSec: Math.max(0, globalTimeSec - (outroStartSec ?? 0)),
        outroDurationSec: payload.timeline.outroDurationSec,
      };
    }

    const activeTiming = segment.localTimeline.lines.find(
      (l) => localTimeSec >= l.startSec && localTimeSec <= l.endSec
    );
    const activeLine = activeTiming
      ? segment.scene.lines.find((l) => l.id === activeTiming.lineId)
      : undefined;

    return {
      segment,
      localTimeSec,
      activeLine,
      isOutro: false,
      outroTimeSec: 0,
      outroDurationSec: 0,
    };
  }, [payload, frame]);

  return (
    <div
      data-render-stage="true"
      className="relative h-screen w-screen overflow-hidden bg-[#0A0A0C]"
    >
      {payload && stageState ? (
        <div className="relative h-full w-full overflow-hidden">
          <HyperFramesStage2D
            key={stageState.segment.sceneId}
            scene={stageState.segment.scene}
            resolvedTimeline={stageState.segment.localTimeline}
            activeLine={stageState.activeLine}
            currentTimeSec={stageState.localTimeSec}
            isPlaying={true}
            deterministic={true}
            rigsById={payload.rigsById}
            customPresets={payload.customPresets}
            backgrounds={payload.backgrounds}
          />
          {stageState.isOutro && (
            <OutroStageOverlay
              title={payload.episode.title ?? payload.episode.id}
              outroTimeSec={stageState.outroTimeSec}
              outroDurationSec={stageState.outroDurationSec}
            />
          )}
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#0A0A0C] text-xs text-white/40">
          SyntheFrame Render Stage Ready
        </div>
      )}
    </div>
  );
}
