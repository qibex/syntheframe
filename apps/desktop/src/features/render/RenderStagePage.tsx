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
    const segment = pickActiveSegment(payload.timeline.scenes, globalTimeSec);
    if (!segment) return null;

    const localTimeSec = Math.max(
      0,
      Math.min(segment.durationSec, globalTimeSec - segment.startSec)
    );

    const activeTiming = segment.localTimeline.lines.find(
      (l) => localTimeSec >= l.startSec && localTimeSec <= l.endSec
    );
    const activeLine = activeTiming
      ? segment.scene.lines.find((l) => l.id === activeTiming.lineId)
      : undefined;

    return { segment, localTimeSec, activeLine };
  }, [payload, frame]);

  return (
    <div
      data-render-stage="true"
      className="relative h-screen w-screen overflow-hidden bg-[#0A0A0C]"
    >
      {payload && stageState ? (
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
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#0A0A0C] text-xs text-white/40">
          SyntheFrame Render Stage Ready
        </div>
      )}
    </div>
  );
}
