import type { BeatSyncArtifact, Emotion } from "@syntheframe/dsl";
import { Check, Pause, Play, RefreshCw } from "lucide-react";
import { buildMockWaveformPeaks } from "../../lib/timeline-mock";

export interface WaveformPreviewProps {
  text: string;
  emotion: Emotion;
  durationSec: number;
  isDirty: boolean;
  isSyncing: boolean;
  syncArtifact?: BeatSyncArtifact;
  isPlayingBeat: boolean;
  isLiveActive?: boolean;
  liveActiveWord?: string | null;
  speakerNameUk: string;
  onTogglePlayBeat: () => void;
  onSyncBeat: () => void;
}

export function WaveformPreview({
  text,
  emotion,
  durationSec,
  isDirty,
  isSyncing,
  syncArtifact,
  isPlayingBeat,
  isLiveActive = false,
  liveActiveWord = null,
  speakerNameUk,
  onTogglePlayBeat,
  onSyncBeat,
}: WaveformPreviewProps) {
  const hasRealAudio = Boolean(syncArtifact && !isDirty);
  const peaks =
    syncArtifact && syncArtifact.waveform.length > 0
      ? syncArtifact.waveform
      : buildMockWaveformPeaks(text, emotion);

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        isLiveActive
          ? "rounded-xl bg-primary-container/35 p-0.5 ring-1 ring-primary/30"
          : ""
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {isDirty || !syncArtifact ? (
        <button
          type="button"
          disabled={isSyncing}
          onClick={onSyncBeat}
          title="Згенерувати аудіо (.wav), таймінги слів та віземи (або взяти з tts_cache)"
          className="inline-flex items-center gap-1 rounded-full bg-warning-container px-2 py-0.5 text-[10px] font-medium text-warning ring-1 ring-warning/30 transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        >
          <RefreshCw
            className={`h-2.5 w-2.5 ${isSyncing ? "animate-spin" : ""}`}
          />
          <span>{isSyncing ? "Синтез..." : "Оновити"}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={isSyncing}
          onClick={onSyncBeat}
          title="Перевірити миттєву відповідь із tts_cache (<10мс)"
          className="tabular-timecode inline-flex items-center gap-1 rounded-full bg-success-container/80 px-2 py-0.5 text-[10px] font-medium text-on-success-container transition-opacity hover:opacity-85"
        >
          <Check className="h-2.5 w-2.5 text-success" />
          <span>
            {syncArtifact.words.length} сл · {syncArtifact.visemes.length} віз
          </span>
        </button>
      )}

      <div
        className={`flex items-center gap-1.5 rounded-lg px-2 py-0.5 transition-colors ${
          isDirty
            ? "bg-warning-container/40 ring-1 ring-warning/30"
            : hasRealAudio
              ? "bg-canvas/85 ring-1 ring-success/25"
              : "bg-canvas/70 ring-1 ring-white/5"
        }`}
      >
        <button
          type="button"
          aria-label={`Відтворити аудіо ${speakerNameUk}`}
          onClick={onTogglePlayBeat}
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            isDirty
              ? "bg-surface-elevated text-warning hover:bg-surface-hover"
              : isPlayingBeat
                ? "bg-primary text-on-primary"
                : "bg-surface-elevated text-on-surface hover:bg-surface-hover"
          }`}
        >
          {isPlayingBeat ? (
            <Pause className="h-2.5 w-2.5" />
          ) : (
            <Play className="h-2.5 w-2.5 translate-x-[0.5px]" />
          )}
        </button>

        <div className="flex h-3.5 items-center gap-0.5" aria-hidden="true">
          {peaks.map((peak, idx) => {
            const heightPx = Math.max(2, Math.round(peak * 14));
            const barClass = isLiveActive
              ? idx % 2 === 0
                ? "bg-primary animate-pulse"
                : "bg-secondary"
              : isDirty
                ? idx < peaks.length / 2
                  ? "bg-warning/75"
                  : "bg-outline"
                : isPlayingBeat
                  ? "bg-primary"
                  : hasRealAudio
                    ? "bg-primary/85"
                    : "bg-outline";
            return (
              <span
                key={idx}
                className={`w-0.5 rounded-full transition-all duration-150 ${barClass}`}
                style={{
                  height: `${heightPx}px`,
                  animationDelay: isLiveActive ? `${idx * 55}ms` : undefined,
                }}
              />
            );
          })}
        </div>

        <span
          className={`tabular-timecode text-[10px] ${
            isDirty ? "text-warning" : "text-on-surface-variant"
          }`}
        >
          {durationSec.toFixed(1)}с
        </span>
      </div>

      {isLiveActive && liveActiveWord && (
        <span className="max-w-[72px] truncate rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-medium text-primary ring-1 ring-primary/25">
          «{liveActiveWord}»
        </span>
      )}
    </div>
  );
}
