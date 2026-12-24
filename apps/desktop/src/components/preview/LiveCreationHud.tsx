import {
  Activity,
  Captions,
  Check,
  Clapperboard,
  Film,
  Loader2,
  Mic,
  Music,
  Sparkles,
  Volume2,
} from "lucide-react";
import type { LiveCreationState } from "../../lib/live-creation";

const LAYER_ICONS = {
  voice: Volume2,
  timing: Activity,
  lipsync: Mic,
  subtitles: Captions,
  music: Music,
  sfx: Sparkles,
  video: Film,
} as const;

export interface LiveCreationHudProps {
  state: LiveCreationState;
}

export function LiveCreationHud({ state }: LiveCreationHudProps) {
  const progressPct = Math.round(
    Math.min(100, Math.max(0, state.progress))
  );
  const isQueued = state.status === "queued";
  const isDone = state.status === "completed" || state.step === "done";

  return (
    <div
      data-live-creation="true"
      data-phase={state.step}
      role="status"
      aria-live="polite"
      aria-label="Візуалізація створення відео"
      className="studio-card-specular flex shrink-0 flex-col gap-1.5 rounded-xl border border-primary/35 bg-surface p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-on-surface">
          {isDone ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-success" />
          ) : isQueued ? (
            <Clapperboard className="h-3.5 w-3.5 shrink-0 text-on-surface-variant" />
          ) : (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
          )}
          <span className="truncate">{state.phaseLabel}</span>
        </span>
        <span className="tabular-timecode shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-semibold text-on-primary-container">
          {progressPct}%
        </span>
      </div>

      <div
        className="h-1.5 overflow-hidden rounded-full bg-canvas"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPct}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary via-[#64D2FF] to-primary transition-[width] duration-200 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] text-on-surface-variant">
        <span className="truncate">{state.phaseDetail}</span>
        {state.activeWord && (
          <span className="shrink-0 rounded-md bg-canvas px-1.5 py-0.5 text-[9px] font-semibold text-primary ring-1 ring-primary/25">
            «{state.activeWord}»
          </span>
        )}
      </div>

      <div
        className="flex flex-wrap gap-1"
        aria-label="Шари, що створюються"
      >
        {state.layers.map((layer) => {
          const Icon = LAYER_ICONS[layer.id];
          return (
            <span
              key={layer.id}
              data-layer={layer.id}
              data-active={layer.active ? "true" : "false"}
              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-medium transition-colors duration-200 ${
                layer.active
                  ? "bg-primary-container text-on-primary-container ring-1 ring-primary/40"
                  : "bg-canvas text-on-surface-variant/55 ring-1 ring-outline-variant/60"
              }`}
              style={{
                opacity: layer.active
                  ? 0.72 + Math.min(1, Math.max(0, layer.amount)) * 0.28
                  : 0.72,
              }}
            >
              <Icon
                className={`h-2.5 w-2.5 ${
                  layer.active ? "text-primary" : "text-on-surface-variant/60"
                }`}
              />
              <span>{layer.labelUk}</span>
            </span>
          );
        })}
      </div>

      {state.activeLineText && (
        <p className="truncate rounded-lg bg-canvas px-2 py-1 text-[10px] italic leading-snug text-on-surface-variant">
          «{state.activeLineText}»
        </p>
      )}
    </div>
  );
}
