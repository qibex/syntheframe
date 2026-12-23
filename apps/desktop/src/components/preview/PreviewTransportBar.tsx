import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import {
  formatTimecode,
  type ComputedBeatTiming,
} from "../../lib/timeline-mock";

export interface PreviewTransportBarProps {
  allTimings: ComputedBeatTiming[];
  currentTimeSec: number;
  totalTimeSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPrevBeat: () => void;
  onNextBeat: () => void;
  onSeek: (timeSec: number) => void;
}

export function PreviewTransportBar({
  allTimings,
  currentTimeSec,
  totalTimeSec,
  isPlaying,
  onTogglePlay,
  onPrevBeat,
  onNextBeat,
  onSeek,
}: PreviewTransportBarProps) {
  const scrubberPct =
    totalTimeSec > 0
      ? Math.min(100, Math.max(0, (currentTimeSec / totalTimeSec) * 100))
      : 0;

  return (
    <div className="studio-card-specular flex shrink-0 flex-col gap-1.5 rounded-xl bg-surface p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="tabular-timecode text-[11px] text-on-surface">
          {formatTimecode(currentTimeSec)}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Попередня репліка"
            onClick={onPrevBeat}
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? "Пауза" : "Відтворити перегляд"}
            onClick={onTogglePlay}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-on-primary transition-colors hover:bg-secondary"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
            )}
          </button>

          <button
            type="button"
            aria-label="Наступна репліка"
            onClick={onNextBeat}
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="tabular-timecode text-[11px] text-on-surface-variant">
          {formatTimecode(totalTimeSec)}
        </span>
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Шкала часу сцени"
        aria-valuemin={0}
        aria-valuemax={Math.round(totalTimeSec * 10)}
        aria-valuenow={Math.round(currentTimeSec * 10)}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.min(
            1,
            Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))
          );
          onSeek(Math.round(ratio * totalTimeSec * 100) / 100);
        }}
        className="relative flex h-1.5 cursor-pointer items-center rounded-full bg-surface-elevated"
      >
        {allTimings.map((t) => {
          const leftPct =
            totalTimeSec > 0 ? (t.startSec / totalTimeSec) * 100 : 0;
          return (
            <span
              key={t.lineId}
              className="pointer-events-none absolute h-1.5 w-0.5 bg-outline"
              style={{ left: `${leftPct}%` }}
              aria-hidden="true"
            />
          );
        })}
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${scrubberPct}%` }}
        />
        <div className="relative -ml-1 h-2.5 w-2.5 rounded-full bg-on-background shadow" />
      </div>
    </div>
  );
}
