import { Check, Database, Film, Loader2, RefreshCw, Sparkles } from "lucide-react";
import type { RenderJobItem } from "../../lib/projects-queue-api";
import { formatTimecode } from "../../lib/timeline-mock";
import { getStepLabelUk } from "../queue/RenderPipelineSteps";

export type SaveSyncState = "idle" | "saving" | "saved-sqlite" | "saved-local";

export interface StudioTopBarProps {
  episodeTitle: string;
  currentTimeSec: number;
  totalTimeSec: number;
  dirtyCount: number;
  saveState: SaveSyncState;
  activeRenderJob?: RenderJobItem | null;
  onOpenQueue?: () => void;
  onSyncAllDirty: () => void;
  onRenderMp4: () => void;
}

export function StudioTopBar({
  episodeTitle,
  currentTimeSec,
  totalTimeSec,
  dirtyCount,
  saveState,
  activeRenderJob,
  onOpenQueue,
  onSyncAllDirty,
  onRenderMp4,
}: StudioTopBarProps) {
  return (
    <header className="studio-glass flex h-11 shrink-0 items-center justify-between gap-3 border-b border-outline-variant px-3">
      {/* Лівий блок: Бренд + Назва епізоду + Таймкод */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface-elevated text-primary ring-1 ring-white/5">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <span className="font-display text-sm font-semibold tracking-tight text-on-background">
            SyntheFrame
          </span>
        </div>

        <span className="select-none text-xs text-outline" aria-hidden="true">
          /
        </span>

        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-xs font-semibold text-on-surface">
            {episodeTitle}
          </h1>
          <span className="tabular-timecode hidden rounded-md bg-surface-elevated px-1.5 py-0.5 text-[11px] text-on-surface-variant sm:inline-block">
            {formatTimecode(currentTimeSec)}{" "}
            <span className="text-outline">/</span>{" "}
            {formatTimecode(totalTimeSec)}
          </span>
        </div>
      </div>

      {/* Правий блок: Статус SQLite + TTS у кеші + Кнопка Рендер MP4 */}
      <div className="flex shrink-0 items-center gap-2">
        <span
          className="hidden items-center gap-1 rounded-full bg-surface-elevated px-2 py-0.5 text-[10px] text-on-surface-variant md:inline-flex"
          title="Стан синхронізації з локальною базою SQLite (Bun Sidecar)"
        >
          <Database className="h-3 w-3 text-primary" />
          {saveState === "saving" && "Збереження..."}
          {saveState === "saved-sqlite" && (
            <span className="inline-flex items-center gap-1 text-on-surface">
              SQLite <Check className="h-2.5 w-2.5 text-success" />
            </span>
          )}
          {saveState === "saved-local" && "Офлайн-кеш"}
          {saveState === "idle" && "SQLite готовий"}
        </span>

        {dirtyCount === 0 ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-2.5 py-0.5 text-[11px] font-medium text-on-success-container"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            TTS у кеші
          </span>
        ) : (
          <button
            type="button"
            onClick={onSyncAllDirty}
            title="Оновити озвучку змінених реплік"
            className="inline-flex items-center gap-1 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-medium text-warning transition-opacity hover:opacity-90"
          >
            <RefreshCw className="h-3 w-3" />
            TTS змінено ({dirtyCount})
          </button>
        )}

        {activeRenderJob &&
          (activeRenderJob.status === "running" ||
            activeRenderJob.status === "queued") && (
            <button
              type="button"
              onClick={onOpenQueue}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-medium text-on-primary-container ring-1 ring-primary/40 hover:opacity-90"
              title="Відкрити монітор створення відео"
            >
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
              <span className="tabular-timecode">
                {getStepLabelUk(activeRenderJob.step)} · {activeRenderJob.progress}%
              </span>
            </button>
          )}

        <button
          type="button"
          onClick={onRenderMp4}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition-colors duration-150 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Film className="h-3.5 w-3.5" />
          <span>Рендер MP4</span>
        </button>
      </div>
    </header>
  );
}
