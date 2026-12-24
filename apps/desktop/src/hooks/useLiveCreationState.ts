import { useEffect, useRef, useState } from "react";
import type { ResolvedEpisodeTimeline } from "@syntheframe/dsl";
import {
  computeLiveCreationState,
  parseCapturedFrame,
  type LiveCreationState,
} from "../lib/live-creation";
import type { RenderJobItem } from "../lib/projects-queue-api";

const LIVE_TICK_MS = 120;
const DEFAULT_CAPTURE_FPS = 4;

interface LiveAnimationMeta {
  jobId: string;
  startedAt: number;
  inCapture: boolean;
  lastReportedFrame: number;
  lastFrameAt: number;
  velocityFps: number;
  displayFrame: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Плавний live-стан створення відео для редактора: між рідкими опитуваннями
 * черги інтерполює кадри захоплення та циклічно прокручує підготовчий прев'ю.
 */
export function useLiveCreationState(
  job: RenderJobItem | null,
  timeline: ResolvedEpisodeTimeline | null,
  enabled: boolean
): LiveCreationState | null {
  const [tick, setTick] = useState(0);
  const metaRef = useRef<LiveAnimationMeta | null>(null);
  const active = Boolean(
    enabled &&
      job &&
      timeline &&
      (job.status === "running" || job.status === "queued")
  );

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(
      () => setTick((value) => value + 1),
      LIVE_TICK_MS
    );
    return () => window.clearInterval(timer);
  }, [active, job?.id]);

  if (!enabled || !job || !timeline || !active) {
    return null;
  }

  void tick;
  const now = performance.now();
  let meta = metaRef.current;
  if (!meta || meta.jobId !== job.id) {
    meta = {
      jobId: job.id,
      startedAt: now,
      inCapture: false,
      lastReportedFrame: 0,
      lastFrameAt: now,
      velocityFps: DEFAULT_CAPTURE_FPS,
      displayFrame: 0,
    };
    metaRef.current = meta;
  }

  if (job.status === "queued") {
    return computeLiveCreationState(job, timeline);
  }

  const parsed = parseCapturedFrame(job.logs_text || "");
  const isCapturePhase =
    job.step === "ffmpeg" || job.step === "done" || parsed !== null;

  if (!isCapturePhase) {
    const base = computeLiveCreationState(job, timeline);
    if (base.isCapturing) return base;
    const limit = Math.max(0.4, base.previewLimitSec);
    const elapsedSec = Math.max(0, (now - meta.startedAt) / 1000);
    return computeLiveCreationState(job, timeline, {
      previewTimeSec: elapsedSec % limit,
    });
  }

  if (!meta.inCapture) {
    meta.inCapture = true;
    meta.lastReportedFrame = 0;
    meta.lastFrameAt = now;
    meta.velocityFps = DEFAULT_CAPTURE_FPS;
    meta.displayFrame = 0;
  }

  const totalFrames = Math.max(1, timeline.totalFrames);
  const reported = parsed?.frame ?? 0;
  if (reported > 0) {
    if (meta.lastReportedFrame <= 0) {
      meta.lastReportedFrame = reported;
      meta.lastFrameAt = now;
      if (meta.displayFrame < reported) meta.displayFrame = reported;
    } else if (reported > meta.lastReportedFrame) {
      const elapsed = Math.max(0.12, (now - meta.lastFrameAt) / 1000);
      const instantFps = (reported - meta.lastReportedFrame) / elapsed;
      if (Number.isFinite(instantFps) && instantFps > 0) {
        meta.velocityFps =
          meta.velocityFps * 0.55 +
          clamp(instantFps, 0.5, 30) * 0.45;
      }
      meta.lastReportedFrame = reported;
      meta.lastFrameAt = now;
    }
  }

  if (job.progress >= 96) {
    meta.displayFrame = totalFrames;
  } else {
    const extrapolated =
      meta.lastReportedFrame +
      ((now - meta.lastFrameAt) / 1000) * meta.velocityFps;
    meta.displayFrame = Math.min(
      totalFrames,
      Math.max(meta.displayFrame, extrapolated)
    );
  }

  return computeLiveCreationState(job, timeline, {
    capturedFrame: meta.displayFrame,
  });
}
