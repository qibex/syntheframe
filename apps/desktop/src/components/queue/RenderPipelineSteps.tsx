import { useEffect, useRef } from "react";
import {
  CheckCircle2,
  Circle,
  Loader2,
  Terminal,
  XCircle,
} from "lucide-react";
import type {
  RenderJobItem,
  RenderStepCode,
} from "../../lib/projects-queue-api";

export const RENDER_PIPELINE_STAGES: ReadonlyArray<{
  code: Exclude<RenderStepCode, "done">;
  labelUk: string;
  detailUk: string;
}> = [
  {
    code: "tts",
    labelUk: "1. TTS / Кеш",
    detailUk: "Синтез голосу або миттєве читання з tts_cache (SHA-256)",
  },
  {
    code: "whisper",
    labelUk: "2. Whisper",
    detailUk: "Визначення точних таймінгів кожного слова (words.json)",
  },
  {
    code: "rhubarb",
    labelUk: "3. Rhubarb Lip Sync",
    detailUk: "Генерація фонем ліпсінку A–H, X (visemes.json)",
  },
  {
    code: "hyperframes",
    labelUk: "4. HyperFrames 2D",
    detailUk: "Збірка сцен, ригів, анімацій GSAP та динамічних субтитрів",
  },
  {
    code: "ffmpeg",
    labelUk: "5. FFmpeg -14 LUFS",
    detailUk: "Зведення 1080×1920 24fps MP4, нормалізація звуку й VA-API",
  },
];

const STEP_ORDER: Record<RenderStepCode, number> = {
  tts: 0,
  whisper: 1,
  rhubarb: 2,
  hyperframes: 3,
  ffmpeg: 4,
  done: 5,
};

export function getStepLabelUk(step: RenderStepCode): string {
  if (step === "done") return "Готово";
  return (
    RENDER_PIPELINE_STAGES.find((s) => s.code === step)?.labelUk ?? step
  );
}

export interface RenderPipelineStepsProps {
  job: RenderJobItem;
  logsOpen: boolean;
  onToggleLogs: () => void;
}

export function RenderPipelineSteps({
  job,
  logsOpen,
  onToggleLogs,
}: RenderPipelineStepsProps) {
  const logsRef = useRef<HTMLPreElement | null>(null);
  const curOrder = STEP_ORDER[job.step];

  useEffect(() => {
    if (logsOpen && logsRef.current) {
      logsRef.current.scrollTop = logsRef.current.scrollHeight;
    }
  }, [job.logs_text, logsOpen]);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Загальний прогрес-бар */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-on-surface">
            Поточний етап: {getStepLabelUk(job.step)}
          </span>
          <span className="tabular-timecode font-display text-sm font-semibold text-primary">
            {job.progress}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={job.progress}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              job.status === "completed"
                ? "bg-success"
                : job.status === "failed"
                  ? "bg-error"
                  : job.status === "cancelled"
                    ? "bg-outline"
                    : "bg-primary"
            }`}
            style={{ width: `${job.progress}%` }}
          />
        </div>
      </div>

      {/* Детальні 5 етапів конвеєра */}
      <ol className="flex flex-col gap-1.5">
        {RENDER_PIPELINE_STAGES.map((st, idx) => {
          const isDone = job.status === "completed" || idx < curOrder;
          const isActive = job.status === "running" && idx === curOrder;
          const isFailed = job.status === "failed" && idx === curOrder;
          const isCancelled = job.status === "cancelled" && idx === curOrder;
          return (
            <li
              key={st.code}
              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors ${
                isActive
                  ? "border-primary/45 bg-primary-container/60 text-on-surface"
                  : isDone
                    ? "border-outline-variant/60 bg-surface-elevated/70 text-on-surface"
                    : isFailed
                      ? "border-error/45 bg-error-container/50 text-error"
                      : isCancelled
                        ? "border-outline-variant/60 bg-surface-elevated/70 text-on-surface-variant"
                        : "border-transparent bg-canvas/70 text-on-surface-variant"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-success" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : isFailed ? (
                  <XCircle className="h-4 w-4 text-error" />
                ) : isCancelled ? (
                  <XCircle className="h-4 w-4 text-outline" />
                ) : (
                  <Circle className="h-4 w-4 text-outline" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{st.labelUk}</span>
                  <span className="tabular-timecode text-[10px] text-on-surface-variant">
                    {isDone
                      ? "Виконано"
                      : isActive
                        ? "Виконується..."
                        : isFailed
                          ? "Помилка"
                          : isCancelled
                            ? "Скасовано"
                            : "Очікує"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  {st.detailUk}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Живий термінал логів */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-on-surface-variant">
            <Terminal className="h-3.5 w-3.5 text-primary" />
            Журнал рендеру в реальному часі
          </span>
          <button
            type="button"
            onClick={onToggleLogs}
            className="text-[11px] font-medium text-primary hover:underline"
          >
            {logsOpen ? "Згорнути" : "Розгорнути"}
          </button>
        </div>

        {logsOpen && (
          <pre
            ref={logsRef}
            className="tabular-timecode max-h-40 select-text overflow-y-auto rounded-xl border border-outline-variant bg-canvas p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-on-surface-variant"
          >
            {job.logs_text || "Очікування запуску воркера..."}
          </pre>
        )}
      </div>
    </div>
  );
}
