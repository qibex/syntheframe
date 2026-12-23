import type { Act } from "./actions";
import type { ResolvedActTiming, ResolvedTimeline } from "./resolve-timeline";

export interface DragKeyframeDtOptions {
  /** Бажана абсолютна позиція старту дії в секундах за положенням курсора */
  pointerTimeSec: number;
  resolvedAct: ResolvedActTiming;
  timeline: ResolvedTimeline;
  snapToWords?: boolean;
  snapThresholdSec?: number;
}

export interface DragKeyframeDtResult {
  snappedStartSec: number;
  nextDt: number;
  snappedToAnchor: boolean;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Обчислює нове значення відносного зміщення `dt` у DSL-дії під час
 * горизонтального перетягування ромбика кейфрейму `◆` на шкалі синхронізації.
 */
export function computeDraggedActDt(
  opts: DragKeyframeDtOptions
): DragKeyframeDtResult {
  const maxStart = Math.max(
    0,
    opts.timeline.totalDurationSec - Math.min(0.2, opts.resolvedAct.durationSec)
  );
  let targetSec = Math.max(0, Math.min(maxStart, opts.pointerTimeSec));
  let snappedToAnchor = false;

  if (opts.snapToWords) {
    const threshold = opts.snapThresholdSec ?? 0.09;
    const snapCandidates: number[] = [0];

    for (const line of opts.timeline.lines) {
      snapCandidates.push(line.startSec, line.endSec);
      for (const w of line.words) {
        snapCandidates.push(w.absStartSec, w.absEndSec);
      }
    }

    let bestDist = threshold;
    let bestSec = targetSec;
    for (const cand of snapCandidates) {
      const dist = Math.abs(cand - targetSec);
      if (dist <= bestDist) {
        bestDist = dist;
        bestSec = cand;
        snappedToAnchor = true;
      }
    }
    targetSec = bestSec;
  }

  const snappedStartSec = round3(targetSec);
  const nextDt = round3(snappedStartSec - opts.resolvedAct.anchorBaseSec);

  return {
    snappedStartSec,
    nextDt,
    snappedToAnchor,
  };
}

/**
 * Повертає копію сцени з оновленим `dt` конкретної дії (для JSON/DSL-стану).
 */
export function applyActDt<T extends { acts: Act[] }>(
  scene: T,
  actIndex: number,
  nextDt: number
): T {
  if (!Number.isFinite(nextDt) || actIndex < 0 || actIndex >= scene.acts.length) {
    return scene;
  }
  const dt = round3(nextDt);
  return {
    ...scene,
    acts: scene.acts.map((act, idx) =>
      idx === actIndex ? { ...act, dt } : act
    ),
  };
}
