import { useState } from "react";
import type { ResolvedTimeline } from "@syntheframe/dsl";
import { ChevronDown, Magnet, Minus, Plus } from "lucide-react";
import { formatFrameCounter, formatTimecode } from "../../lib/timeline-mock";
import { SyncTimelineTracksSvg } from "./SyncTimelineTracksSvg";

export interface SyncTimelineDrawerProps {
  timeline: ResolvedTimeline;
  currentTimeSec: number;
  onSeek: (sec: number) => void;
  onUpdateActDt: (actIndex: number, nextDt: number, commit: boolean) => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export function SyncTimelineDrawer({
  timeline,
  currentTimeSec,
  onSeek,
  onUpdateActDt,
}: SyncTimelineDrawerProps) {
  const [expanded, setExpanded] = useState(true);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [snapToWords, setSnapToWords] = useState(true);

  const zoom = ZOOM_STEPS[zoomIdx] ?? 1;

  return (
    <section
      aria-label="Шкала синхронізації"
      className={`flex shrink-0 flex-col gap-1 border-t border-outline-variant bg-canvas px-3 py-1 transition-all duration-200 ${
        expanded ? "h-40" : "h-9"
      }`}
    >
      {/* Верхня панель керування шкалою */}
      <div className="flex h-6 shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-on-surface">
            Шкала синхронізації
          </span>

          {/* Масштаб шкали */}
          <div
            role="group"
            aria-label="Масштаб шкали"
            className="flex items-center gap-1"
          >
            <button
              type="button"
              aria-label="Зменшити масштаб"
              disabled={zoomIdx === 0}
              onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-elevated text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface disabled:opacity-40"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="tabular-timecode min-w-9 text-center text-[11px] text-on-surface-variant">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Збільшити масштаб"
              disabled={zoomIdx === ZOOM_STEPS.length - 1}
              onClick={() =>
                setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))
              }
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-elevated text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          {/* Перемикач прив'язки до слів */}
          <button
            type="button"
            aria-pressed={snapToWords}
            onClick={() => setSnapToWords((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
              snapToWords
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface-elevated text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <Magnet className="h-3 w-3" />
            <span>Прив&apos;язка до слів</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="tabular-timecode text-xs font-medium text-primary">
            {formatTimecode(currentTimeSec)} · {formatFrameCounter(currentTimeSec)}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded
                ? "Згорнути шкалу синхронізації"
                : "Розгорнути шкалу синхронізації"
            }
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-elevated text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                expanded ? "" : "rotate-180"
              }`}
            />
          </button>
        </div>
      </div>

      {/* 4 компактні доріжки на базі SVG */}
      {expanded && (
        <div className="studio-card-specular flex min-h-0 flex-1 items-stretch gap-3 overflow-hidden rounded-2xl bg-surface px-3 py-1">
          {/* Ліва колонка підписів доріжок */}
          <div className="flex w-18 shrink-0 flex-col justify-between py-1 text-[11px] font-medium text-on-surface-variant">
            <span className="flex h-[30px] items-center truncate">Озвучка</span>
            <span className="flex h-[28px] items-center truncate">Дії DSL</span>
            <span className="flex h-[24px] items-center truncate">Ліпсінк</span>
            <span className="flex h-[26px] items-center truncate">SFX</span>
          </div>

          <SyncTimelineTracksSvg
            timeline={timeline}
            currentTimeSec={currentTimeSec}
            zoom={zoom}
            snapToWords={snapToWords}
            onSeek={onSeek}
            onUpdateActDt={onUpdateActDt}
          />
        </div>
      )}
    </section>
  );
}
