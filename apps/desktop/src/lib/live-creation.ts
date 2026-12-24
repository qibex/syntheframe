import type {
  ResolvedEpisodeTimeline,
  ResolvedLineTiming,
} from "@syntheframe/dsl";
import type { RenderJobItem, RenderStepCode } from "./projects-queue-api";

const STEP_ORDER: readonly RenderStepCode[] = [
  "tts",
  "whisper",
  "rhubarb",
  "hyperframes",
  "ffmpeg",
  "done",
];

const STEP_LABELS: Record<RenderStepCode, string> = {
  tts: "Озвучка (TTS)",
  whisper: "Таймінги слів (Whisper)",
  rhubarb: "Ліпсінк (Rhubarb)",
  hyperframes: "Збірка сцени HyperFrames",
  ffmpeg: "Рендер кадрів → FFmpeg",
  done: "Готово",
};

export interface LiveCreationLayer {
  id: "voice" | "timing" | "lipsync" | "subtitles" | "music" | "sfx" | "video";
  labelUk: string;
  active: boolean;
  amount: number;
}

export interface LiveCreationState {
  jobId: string;
  status: RenderJobItem["status"];
  step: RenderStepCode;
  progress: number;
  phaseIndex: number;
  phaseLabel: string;
  phaseDetail: string;
  isCapturing: boolean;
  isLive: boolean;
  previewTimeSec: number;
  naturalDurationSec: number;
  previewLimitSec: number;
  sceneIndex: number;
  sceneId: string;
  sceneCount: number;
  scopedLineKey: string | null;
  localLineId: string | null;
  activeLineText: string | null;
  activeWord: string | null;
  revealedLineKeys: string[];
  lineCount: number;
  framesDone: number;
  framesTotal: number;
  layers: LiveCreationLayer[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseCapturedFrame(
  logsText: string
): { frame: number; total: number } | null {
  const patterns = [
    /Кадр (\d+)\/(\d+) 2D-сцени/g,
    /Захоплено (\d+)\/(\d+) кадрів 2D-сцени/g,
  ];
  let last: { frame: number; total: number } | null = null;
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(logsText)) !== null) {
      const frame = Number(match[1]);
      const total = Number(match[2]);
      if (Number.isFinite(frame) && Number.isFinite(total) && total > 0) {
        last = { frame, total };
      }
    }
  }
  return last;
}

export interface ComputeLiveCreationOptions {
  /** Плавно інтерпольований час для прев'ю (перекриває розрахунок із job.progress). */
  previewTimeSec?: number;
  /** Плавно інтерпольований номер захопленого кадру. */
  capturedFrame?: number;
}

export function computeLiveCreationState(
  job: RenderJobItem,
  timeline: ResolvedEpisodeTimeline,
  options: ComputeLiveCreationOptions = {}
): LiveCreationState {
  const lines = timeline.lines;
  const lineCount = lines.length;
  const progress = clamp(job.progress, 0, 100);
  const naturalDurationSec =
    timeline.naturalDurationSec > 0
      ? timeline.naturalDurationSec
      : timeline.totalDurationSec;
  const framesTotal = Math.max(1, timeline.totalFrames);
  const phaseIndex = Math.max(0, STEP_ORDER.indexOf(job.step));
  const parsedFrame = parseCapturedFrame(job.logs_text || "");
  const isCapturing =
    job.step === "ffmpeg" || job.step === "done" || parsedFrame !== null;
  const isDone = job.status === "completed" || job.step === "done";

  let revealedCount = lineCount;
  if (job.status === "queued") {
    revealedCount = 0;
  } else if (lineCount === 0) {
    revealedCount = 0;
  } else if (job.step === "tts") {
    const ttsFrac = clamp((progress - 8) / 32, 0, 1);
    revealedCount = clamp(Math.ceil(ttsFrac * lineCount), 1, lineCount);
  }
  const revealedLineKeys = lines
    .slice(0, revealedCount)
    .map((line) => line.lineId);
  const revealedEndSec =
    revealedCount > 0
      ? lines[Math.min(revealedCount, lineCount) - 1]!.endSec
      : 0;
  const previewLimitSec =
    revealedEndSec > 0 ? revealedEndSec : Math.max(0.5, naturalDurationSec);

  let framesDone = 0;
  if (isDone) {
    framesDone = framesTotal;
  } else if (options.capturedFrame !== undefined) {
    framesDone = clamp(Math.round(options.capturedFrame), 0, framesTotal);
  } else if (parsedFrame) {
    framesDone = clamp(parsedFrame.frame, 0, framesTotal);
  } else if (isCapturing) {
    const captureFrac = clamp((progress - 78) / 18, 0, 1);
    framesDone = Math.round(captureFrac * framesTotal);
  }

  let previewTimeSec = 0;
  if (isDone) {
    previewTimeSec = timeline.totalDurationSec;
  } else if (job.status === "queued") {
    previewTimeSec = 0;
  } else if (isCapturing) {
    previewTimeSec = clamp(
      (framesDone / framesTotal) * timeline.totalDurationSec,
      0,
      timeline.totalDurationSec
    );
  } else if (options.previewTimeSec !== undefined) {
    previewTimeSec = clamp(options.previewTimeSec, 0, naturalDurationSec);
  } else {
    const prepFrac = clamp((progress - 8) / (78 - 8), 0, 1);
    previewTimeSec = prepFrac * naturalDurationSec;
  }

  let activeLine: ResolvedLineTiming | null = null;
  if (
    lineCount > 0 &&
    revealedCount > 0 &&
    previewTimeSec < naturalDurationSec - 1e-6
  ) {
    activeLine =
      lines.find(
        (line) =>
          previewTimeSec >= line.startSec && previewTimeSec < line.endSec
      ) ?? null;
    if (!activeLine) {
      const previous = [...lines]
        .reverse()
        .find((line) => line.startSec <= previewTimeSec);
      activeLine = previous ?? lines[0] ?? null;
    }
    if (!isCapturing && revealedCount > 0 && activeLine) {
      const maxIdx = Math.min(lineCount - 1, revealedCount - 1);
      const idx = lines.indexOf(activeLine);
      if (idx > maxIdx) activeLine = lines[maxIdx] ?? activeLine;
    }
  }

  let activeWord: string | null = null;
  if (activeLine) {
    const activeWordTiming = activeLine.words.find(
      (word) =>
        previewTimeSec >= word.absStartSec && previewTimeSec < word.absEndSec
    );
    if (activeWordTiming?.word) {
      activeWord = activeWordTiming.word;
    } else {
      const tokens = activeLine.text.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 0) {
        const span = Math.max(
          0.2,
          activeLine.endSec - activeLine.startSec
        );
        const rel = clamp(
          (previewTimeSec - activeLine.startSec) / span,
          0,
          0.9999
        );
        activeWord = tokens[Math.floor(rel * tokens.length)] ?? null;
      }
    }
  }

  const activeSegment =
    (activeLine?.sceneId
      ? timeline.scenes.find((seg) => seg.sceneId === activeLine.sceneId)
      : undefined) ??
    timeline.scenes.find(
      (seg) =>
        previewTimeSec >= seg.startSec && previewTimeSec < seg.endSec
    ) ??
    timeline.scenes[timeline.scenes.length - 1] ??
    null;
  const sceneIndex = activeSegment?.sceneIndex ?? 0;
  const sceneId = activeSegment?.sceneId ?? "";
  const scopedLineKey = activeLine?.lineId ?? null;
  const localLineId = activeLine
    ? activeLine.originalLineId ??
      activeLine.lineId.split("::").pop() ??
      activeLine.lineId
    : null;

  const phaseReached = (idx: number) =>
    isDone || (job.status === "running" && phaseIndex >= idx);
  const currentStep = (step: RenderStepCode) =>
    job.status === "running" && job.step === step;
  const ttsAmount =
    lineCount > 0 ? clamp(revealedCount / lineCount, 0, 1) : 0;
  const captureAmount = clamp(framesDone / framesTotal, 0, 1);
  const whisperAmount = currentStep("whisper")
    ? clamp((progress - 48) / 12, 0, 1)
    : phaseReached(2)
      ? 1
      : 0;
  const rhubarbAmount = currentStep("rhubarb")
    ? clamp((progress - 60) / 12, 0, 1)
    : phaseReached(3)
      ? 1
      : 0;

  const layers: LiveCreationLayer[] = [
    {
      id: "voice",
      labelUk: "Голос",
      active: phaseReached(0),
      amount: currentStep("tts") ? ttsAmount : phaseReached(0) ? 1 : 0,
    },
    {
      id: "timing",
      labelUk: "Таймінги",
      active: phaseReached(1),
      amount: whisperAmount,
    },
    {
      id: "lipsync",
      labelUk: "Ліпсінк",
      active: phaseReached(2),
      amount: rhubarbAmount,
    },
    {
      id: "subtitles",
      labelUk: "Субтитри",
      active: phaseReached(1),
      amount: phaseReached(2) ? 1 : whisperAmount,
    },
    {
      id: "music",
      labelUk: "Музика",
      active: phaseReached(3),
      amount: phaseReached(4) ? 1 : currentStep("hyperframes") ? 0.7 : 0,
    },
    {
      id: "sfx",
      labelUk: "SFX",
      active: phaseReached(3),
      amount: phaseReached(4) ? 1 : currentStep("hyperframes") ? 0.7 : 0,
    },
    {
      id: "video",
      labelUk: "Відео",
      active: phaseReached(3),
      amount: isCapturing
        ? captureAmount
        : phaseReached(3)
          ? 0.35
          : 0,
    },
  ];

  let phaseLabel = STEP_LABELS[job.step] ?? job.step;
  let phaseDetail = "";
  if (job.status === "queued") {
    phaseLabel = "У черзі на рендер";
    phaseDetail = `Очікує 1 потік · ${timeline.scenes.length} сцен · ${lineCount} реплік`;
  } else if (job.status === "failed") {
    phaseLabel = "Помилка рендеру";
    phaseDetail = job.error_text ?? "Дивіться логи";
  } else if (job.status === "cancelled") {
    phaseLabel = "Рендер скасовано";
    phaseDetail = "Завдання зупинено";
  } else if (isDone) {
    phaseLabel = "Готово";
    phaseDetail = `MP4 ${timeline.totalDurationSec.toFixed(1)}с · ${framesTotal} кадрів`;
  } else if (isCapturing) {
    phaseLabel = "Рендер кадрів → FFmpeg";
    phaseDetail = `Кадр ${framesDone}/${framesTotal} · ${timeline.fps}fps`;
  } else if (job.step === "tts") {
    phaseDetail = `Озвучено ${revealedCount}/${lineCount} реплік`;
  } else if (job.step === "whisper") {
    phaseDetail = `Вирівнювання слів · ${lineCount} реплік`;
  } else if (job.step === "rhubarb") {
    phaseDetail = "Синхронізація візем із голосом";
  } else if (job.step === "hyperframes") {
    phaseDetail = `Сцена ${sceneIndex + 1}/${Math.max(1, timeline.scenes.length)} · ${timeline.fps}fps`;
  }

  return {
    jobId: job.id,
    status: job.status,
    step: job.step,
    progress,
    phaseIndex: job.status === "queued" ? 0 : phaseIndex,
    phaseLabel,
    phaseDetail,
    isCapturing: isCapturing && !isDone,
    isLive: job.status === "running" || job.status === "queued",
    previewTimeSec,
    naturalDurationSec,
    previewLimitSec,
    sceneIndex,
    sceneId,
    sceneCount: timeline.scenes.length,
    scopedLineKey,
    localLineId,
    activeLineText: activeLine?.text ?? null,
    activeWord,
    revealedLineKeys,
    lineCount,
    framesDone,
    framesTotal,
    layers,
  };
}
