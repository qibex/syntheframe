import type { Act } from "./actions";
import type { VisemeCue, WordTiming } from "./audio-types";
import type { Emotion } from "./emotions";
import { directSceneCamera } from "./auto-director";
import type { EpisodeDsl, Framing, Line, SceneDsl } from "./episode";

export interface LineAudioMeta {
  durationSec: number;
  words?: WordTiming[];
  visemes?: VisemeCue[];
  waveform?: number[];
  audioUrl?: string;
  hash?: string;
}

export interface AbsoluteWordTiming extends WordTiming {
  absStartSec: number;
  absEndSec: number;
}

export interface AbsoluteVisemeCue extends VisemeCue {
  absStartSec: number;
  absEndSec: number;
}

export interface ResolvedLineTiming {
  lineId: string;
  sceneId?: string;
  originalLineId?: string;
  index: number;
  who: string;
  emotion: Emotion;
  text: string;
  startSec: number;
  durationSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  isSynced: boolean;
  audioUrl?: string;
  waveform?: number[];
  words: AbsoluteWordTiming[];
  visemes: AbsoluteVisemeCue[];
}

export interface ResolvedActTiming {
  actIndex: number;
  id: string;
  sceneId?: string;
  act: Act;
  anchor: string;
  anchorBaseSec: number;
  dt: number;
  startSec: number;
  durationSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
}

export interface ResolvedTimeline {
  fps: number;
  lineGapSec: number;
  lines: ResolvedLineTiming[];
  acts: ResolvedActTiming[];
  /**
   * Камера Auto-Director (shot/reverse shot, емоційні наїзди, push-in на довгих
   * репліках). Окрема від ручних `acts`, щоб не ламати drag-and-drop редагування
   * та індекси ручних дій; рендер компілює обидва списки.
   */
  directedActs?: ResolvedActTiming[];
  totalDurationSec: number;
  totalFrames: number;
}

export interface ResolveTimelineOptions {
  fps?: number;
  lineGapSec?: number;
  /** Мапа реальних тривалостей .wav або повних метаданих по line.id */
  audioByLineId?: Record<string, number | LineAudioMeta>;
}

/** Готове відео завжди має бути довшим за одну хвилину. */
export const MIN_VIDEO_DURATION_SEC = 61;

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function fallbackLineDurationSec(text: string): number {
  const clean = text.trim();
  if (!clean) return 1.5;
  const words = clean.split(/\s+/).length;
  return round3(Math.max(1.4, words * 0.36 + clean.length * 0.018));
}

/**
 * Перетворює відносні якорі DSL (`at: "l1"`, `dt: 0.3`, `after:l2`, `before:l1`, `start`, `end`)
 * у точні секунди та кадри на основі реальної тривалості згенерованих `.wav`.
 */
export function resolveTimeline(
  scene: {
    lines: Line[];
    acts: Act[];
    /** План кадру для Auto-Director; без поля — `medium`. */
    framing?: Framing;
    /** `false` вимикає Auto-Director для сцени (за замовчуванням увімкнено). */
    autoDirector?: boolean;
  },
  options: ResolveTimelineOptions = {}
): ResolvedTimeline {
  const fps = options.fps ?? 24;
  const lineGapSec = options.lineGapSec ?? 0.2;
  const audioMap = options.audioByLineId ?? {};

  let cursor = 0;
  const resolvedLines: ResolvedLineTiming[] = [];
  const byId = new Map<string, ResolvedLineTiming>();

  scene.lines.forEach((line, index) => {
    const entry = audioMap[line.id];
    const meta: LineAudioMeta | null =
      typeof entry === "number"
        ? { durationSec: entry }
        : entry ?? null;

    const durationSec =
      meta && meta.durationSec > 0
        ? round3(meta.durationSec)
        : fallbackLineDurationSec(line.t);

    const startSec = round3(cursor);
    const endSec = round3(startSec + durationSec);

    const words: AbsoluteWordTiming[] = (meta?.words ?? []).map((w) => ({
      ...w,
      absStartSec: round3(startSec + w.startSec),
      absEndSec: round3(startSec + w.endSec),
    }));

    const visemes: AbsoluteVisemeCue[] = (meta?.visemes ?? []).map((v) => ({
      ...v,
      absStartSec: round3(startSec + v.startSec),
      absEndSec: round3(startSec + v.endSec),
    }));

    const resolved: ResolvedLineTiming = {
      lineId: line.id,
      index,
      who: line.who,
      emotion: line.e,
      text: line.t,
      startSec,
      durationSec,
      endSec,
      startFrame: Math.round(startSec * fps),
      endFrame: Math.round(endSec * fps),
      isSynced: meta !== null,
      audioUrl: meta?.audioUrl,
      waveform: meta?.waveform,
      words,
      visemes,
    };

    resolvedLines.push(resolved);
    byId.set(line.id, resolved);
    cursor = round3(endSec + (index < scene.lines.length - 1 ? lineGapSec : 0));
  });

  const linesEndSec =
    resolvedLines.length > 0
      ? resolvedLines[resolvedLines.length - 1]!.endSec
      : 0;

  let maxEndSec = linesEndSec;

  const resolveActTiming = (act: Act, actIndex: number): ResolvedActTiming => {
    let anchorBaseSec = 0;

    if (act.at === "start") {
      anchorBaseSec = 0;
    } else if (act.at === "end") {
      anchorBaseSec = linesEndSec;
    } else if (act.at.startsWith("after:")) {
      const refId = act.at.slice("after:".length);
      anchorBaseSec = byId.get(refId)?.endSec ?? linesEndSec;
    } else if (act.at.startsWith("before:")) {
      const refId = act.at.slice("before:".length);
      anchorBaseSec = byId.get(refId)?.startSec ?? 0;
    } else {
      anchorBaseSec = byId.get(act.at)?.startSec ?? 0;
    }

    const startSec = Math.max(0, round3(anchorBaseSec + act.dt));
    const durationSec = round3(act.dur);
    const endSec = round3(startSec + durationSec);
    if (endSec > maxEndSec) {
      maxEndSec = endSec;
    }

    return {
      actIndex,
      id: act.id ?? `act_${actIndex}`,
      act,
      anchor: act.at,
      anchorBaseSec,
      dt: act.dt,
      startSec,
      durationSec,
      endSec,
      startFrame: Math.round(startSec * fps),
      endFrame: Math.round(endSec * fps),
    };
  };

  const resolvedActs: ResolvedActTiming[] = scene.acts.map((act, actIndex) =>
    resolveActTiming(act, actIndex)
  );

  // Auto-Director: детермінована камера поверх ручних дій (окремий список).
  const directedCamActs =
    scene.autoDirector === false
      ? []
      : directSceneCamera({
          lines: resolvedLines.map((l) => ({
            id: l.originalLineId ?? l.lineId,
            who: l.who,
            e: l.emotion,
            durationSec: l.durationSec,
          })),
          manualActs: scene.acts,
          framing: scene.framing,
        });
  const directedActs: ResolvedActTiming[] = directedCamActs.map((act, actIndex) =>
    resolveActTiming(act, actIndex)
  );

  const totalDurationSec = Math.max(0.5, round3(maxEndSec));

  return {
    fps,
    lineGapSec,
    lines: resolvedLines,
    acts: resolvedActs,
    directedActs,
    totalDurationSec,
    totalFrames: Math.ceil(totalDurationSec * fps),
  };
}

export interface ResolvedSceneSegment {
  sceneIndex: number;
  sceneId: string;
  scene: SceneDsl;
  startSec: number;
  durationSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  localTimeline: ResolvedTimeline;
}

export interface ResolvedEpisodeTimeline extends ResolvedTimeline {
  sceneGapSec: number;
  scenes: ResolvedSceneSegment[];
  /** Природна тривалість контенту до можливого outro-tail. */
  naturalDurationSec: number;
  /** Початок анімованого outro-tail, якщо контент коротший за мінімум. */
  outroStartSec?: number;
  /** Тривалість outro-tail у секундах (0 — без подовження). */
  outroDurationSec: number;
}

export interface ResolveEpisodeTimelineOptions extends ResolveTimelineOptions {
  sceneGapSec?: number;
  /** Мінімальна тривалість готового відео; коротший контент добирає outro-tail. */
  minDurationSec?: number;
}

/**
 * Простір імен для ID репліки у межах епізоду (`sceneId::lineId`),
 * щоб уникнути колізій між сценами з однаковими `l1`, `l2`.
 */
export function buildScopedLineKey(sceneId: string, lineId: string): string {
  return `${sceneId}::${lineId}`;
}

export function extractEpisodeScenes(episode: EpisodeDsl): SceneDsl[] {
  if (episode.scenes && episode.scenes.length > 0) {
    return episode.scenes;
  }
  return [
    {
      id: "sc_01",
      title: episode.title ?? "Сцена 01",
      bg: episode.bg,
      cam: episode.cam,
      cast: episode.cast,
      lines: episode.lines,
      acts: episode.acts,
    },
  ];
}

/**
 * Резолвить багатосценний епізод зі збереженням `bg`, `cast`, `cam`,
 * локального таймлайну кожної сцени та простору імен для `line.id`.
 */
export function resolveEpisodeTimeline(
  episode: EpisodeDsl,
  options: ResolveEpisodeTimelineOptions = {}
): ResolvedEpisodeTimeline {
  const fps = options.fps ?? 24;
  const lineGapSec = options.lineGapSec ?? 0.2;
  const sceneGapSec = options.sceneGapSec ?? 0.25;
  const audioMap = options.audioByLineId ?? {};
  const minDurationSec = Math.max(0, options.minDurationSec ?? 0);

  const rawScenes = extractEpisodeScenes(episode);
  const segments: ResolvedSceneSegment[] = [];
  const globalLines: ResolvedLineTiming[] = [];
  const globalActs: ResolvedActTiming[] = [];
  const globalDirectedActs: ResolvedActTiming[] = [];

  let cursorSec = 0;
  let globalLineIdx = 0;
  let globalActIdx = 0;

  rawScenes.forEach((scene, sceneIndex) => {
    const sceneAudioMap: Record<string, number | LineAudioMeta> = {};
    for (const line of scene.lines) {
      const scoped = buildScopedLineKey(scene.id, line.id);
      const entry = audioMap[scoped] ?? audioMap[line.id];
      if (entry !== undefined) {
        sceneAudioMap[line.id] = entry;
      }
    }

    const localTimeline = resolveTimeline(
      {
        lines: scene.lines,
        acts: scene.acts,
        framing: scene.framing,
        autoDirector: scene.autoDirector,
      },
      { fps, lineGapSec, audioByLineId: sceneAudioMap }
    );

    const segStartSec = round3(cursorSec);
    const segDurationSec = localTimeline.totalDurationSec;
    const segEndSec = round3(segStartSec + segDurationSec);

    segments.push({
      sceneIndex,
      sceneId: scene.id,
      scene,
      startSec: segStartSec,
      durationSec: segDurationSec,
      endSec: segEndSec,
      startFrame: Math.round(segStartSec * fps),
      endFrame: Math.round(segEndSec * fps),
      localTimeline,
    });

    for (const l of localTimeline.lines) {
      const absLineStart = round3(segStartSec + l.startSec);
      const absLineEnd = round3(segStartSec + l.endSec);
      globalLines.push({
        ...l,
        lineId: buildScopedLineKey(scene.id, l.lineId),
        sceneId: scene.id,
        originalLineId: l.lineId,
        index: globalLineIdx++,
        startSec: absLineStart,
        endSec: absLineEnd,
        startFrame: Math.round(absLineStart * fps),
        endFrame: Math.round(absLineEnd * fps),
        words: l.words.map((w) => ({
          ...w,
          absStartSec: round3(segStartSec + w.absStartSec),
          absEndSec: round3(segStartSec + w.absEndSec),
        })),
        visemes: l.visemes.map((v) => ({
          ...v,
          absStartSec: round3(segStartSec + v.absStartSec),
          absEndSec: round3(segStartSec + v.absEndSec),
        })),
      });
    }

    for (const a of localTimeline.acts) {
      const absActStart = round3(segStartSec + a.startSec);
      const absActEnd = round3(segStartSec + a.endSec);
      globalActs.push({
        ...a,
        actIndex: globalActIdx++,
        id: buildScopedLineKey(scene.id, a.id),
        sceneId: scene.id,
        anchorBaseSec: round3(segStartSec + a.anchorBaseSec),
        startSec: absActStart,
        endSec: absActEnd,
        startFrame: Math.round(absActStart * fps),
        endFrame: Math.round(absActEnd * fps),
      });
    }

    for (const a of localTimeline.directedActs ?? []) {
      const absActStart = round3(segStartSec + a.startSec);
      const absActEnd = round3(segStartSec + a.endSec);
      globalDirectedActs.push({
        ...a,
        actIndex: globalDirectedActs.length,
        id: buildScopedLineKey(scene.id, a.id),
        sceneId: scene.id,
        anchorBaseSec: round3(segStartSec + a.anchorBaseSec),
        startSec: absActStart,
        endSec: absActEnd,
        startFrame: Math.round(absActStart * fps),
        endFrame: Math.round(absActEnd * fps),
      });
    }

    cursorSec = round3(
      segEndSec + (sceneIndex < rawScenes.length - 1 ? sceneGapSec : 0)
    );
  });

  const naturalDurationSec = Math.max(0.5, round3(cursorSec));
  const totalDurationSec = Math.max(
    naturalDurationSec,
    round3(minDurationSec)
  );
  const hasOutro = totalDurationSec > naturalDurationSec + 0.001;
  const outroDurationSec = hasOutro
    ? round3(totalDurationSec - naturalDurationSec)
    : 0;

  return {
    fps,
    lineGapSec,
    sceneGapSec,
    scenes: segments,
    lines: globalLines,
    acts: globalActs,
    directedActs: globalDirectedActs,
    naturalDurationSec,
    outroStartSec: hasOutro ? naturalDurationSec : undefined,
    outroDurationSec,
    totalDurationSec,
    totalFrames: Math.ceil(totalDurationSec * fps),
  };
}
