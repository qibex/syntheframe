import { useState } from "react";
import {
  formatActChipLabel,
  getCharacterProfile,
  type CharacterRig,
  type Line,
  type ResolvedTimeline,
  type SceneDsl,
  type SubtitleConfig,
} from "@syntheframe/dsl";
import {
  Bone,
  Captions,
  CheckCircle2,
  Clapperboard,
  Sparkles,
  Video,
} from "lucide-react";
import type { CustomPresetItem, SimpleAssetItem } from "../../lib/assets-api";
import {
  formatFrameCounter,
  formatTimecode,
  type ComputedBeatTiming,
} from "../../lib/timeline-mock";
import type { LiveCreationState } from "../../lib/live-creation";
import type { RenderJobItem } from "../../lib/projects-queue-api";
import { HyperFramesStage2D } from "./HyperFramesStage2D";
import { LiveCreationHud } from "./LiveCreationHud";
import { PreviewTransportBar } from "./PreviewTransportBar";
import { SubtitleControls } from "./SubtitleControls";
import { SubtitleOverlay } from "./SubtitleOverlay";

export interface HyperFramesPreviewProps {
  scene: SceneDsl;
  resolvedTimeline: ResolvedTimeline;
  activeLine?: Line;
  activeTiming?: ComputedBeatTiming;
  currentTimeSec: number;
  totalTimeSec: number;
  isPlaying: boolean;
  subtitles: SubtitleConfig;
  rigsById: Record<string, CharacterRig>;
  customPresets: CustomPresetItem[];
  backgrounds?: SimpleAssetItem[];
  onChangeSubtitles: (next: SubtitleConfig) => void;
  onTogglePlay: () => void;
  onPrevBeat: () => void;
  onNextBeat: () => void;
  onSeek: (timeSec: number) => void;
  liveCreationEnabled?: boolean;
  onToggleLiveCreation?: () => void;
  liveCreation?: LiveCreationState | null;
  resultJob?: RenderJobItem | null;
  renderBaseUrl?: string;
  onDismissResult?: () => void;
}

export function HyperFramesPreview({
  scene,
  resolvedTimeline,
  activeLine,
  activeTiming,
  currentTimeSec,
  totalTimeSec,
  isPlaying,
  subtitles,
  rigsById,
  customPresets,
  backgrounds,
  onChangeSubtitles,
  onTogglePlay,
  onPrevBeat,
  onNextBeat,
  onSeek,
  liveCreationEnabled = true,
  onToggleLiveCreation,
  liveCreation = null,
  resultJob = null,
  renderBaseUrl = "http://127.0.0.1:4317",
  onDismissResult,
}: HyperFramesPreviewProps) {
  const [showBones, setShowBones] = useState(false);
  const speaker = activeLine
    ? (() => {
        const rig = rigsById[activeLine.who];
        if (rig) {
          return {
            id: rig.id,
            nameUk: rig.nameUk,
            accentHex: rig.palette.primary,
          };
        }
        return getCharacterProfile(activeLine.who);
      })()
    : null;
  const beatSpan = Math.max(0.2, activeTiming?.durationSec ?? 0.2);
  const beatProgress = activeTiming
    ? Math.min(
        1,
        Math.max(0, (currentTimeSec - activeTiming.startSec) / beatSpan)
      )
    : 0;

  const resultVideoUrl = resultJob
    ? `${renderBaseUrl}/api/render-jobs/${encodeURIComponent(resultJob.id)}/video.mp4`
    : null;

  const liveActs = resolvedTimeline.acts.filter(
    (ra) =>
      (currentTimeSec >= ra.startSec && currentTimeSec <= ra.endSec) ||
      (activeLine &&
        (ra.anchor === activeLine.id || ra.anchor === `after:${activeLine.id}`))
  );

  return (
    <aside
      aria-label="Плеєр перегляду HyperFrames"
      className="flex min-h-0 flex-col justify-between gap-2 overflow-hidden border-l border-outline-variant bg-canvas p-2.5"
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="truncate font-display text-xs font-semibold text-on-surface">
          Полотно HyperFrames
        </h2>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="tabular-timecode text-[10px] text-on-surface-variant">
            9:16 · 24fps
          </span>
          {onToggleLiveCreation && (
            <button
              type="button"
              aria-pressed={liveCreationEnabled}
              onClick={onToggleLiveCreation}
              title="Візуалізація процесу створення відео в редакторі: репліки, відео, субтитри, голос, музика, SFX"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors duration-150 ${
                liveCreationEnabled
                  ? "bg-primary-container text-on-primary-container ring-1 ring-primary/45"
                  : "bg-surface-elevated text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <Clapperboard className="h-3 w-3" />
              <span>Створення</span>
              {liveCreation?.isLive && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
              )}
            </button>
          )}
          <button
            type="button"
            aria-pressed={showBones}
            onClick={() => setShowBones((v) => !v)}
            title="Показати кістки, суглоби та півоти скелету на прев'ю"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors duration-150 ${
              showBones
                ? "bg-custom-bg text-custom-fg ring-1 ring-custom-fg/40"
                : "bg-surface-elevated text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <Bone className="h-3 w-3" />
            <span>Кістки</span>
          </button>
          <button
            type="button"
            aria-pressed={subtitles.enabled}
            onClick={() =>
              onChangeSubtitles({ ...subtitles, enabled: !subtitles.enabled })
            }
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors duration-150 ${
              subtitles.enabled
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface-elevated text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <Captions className="h-3 w-3" />
            <span>Субтитри</span>
          </button>
        </div>
      </div>

      {/* Адаптивне 24fps 2D-полотно 9:16 на повну висоту правої колонки */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div className="studio-card-specular relative aspect-[9/16] h-full max-h-full w-auto max-w-full overflow-hidden rounded-2xl border border-outline-variant bg-surface">
          {resultJob && resultVideoUrl ? (
            <div className="relative h-full w-full bg-black">
              <video
                key={resultJob.id}
                src={resultVideoUrl}
                controls
                playsInline
                className="h-full w-full bg-black object-contain"
              />
              <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-2 rounded-full bg-canvas/85 px-2 py-1 text-[10px] text-on-surface backdrop-blur-md">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <CheckCircle2 className="h-3 w-3 text-success" />
                  Новий MP4 готово
                </span>
                {onDismissResult && (
                  <button
                    type="button"
                    onClick={onDismissResult}
                    className="pointer-events-auto rounded-full bg-surface-elevated px-2 py-0.5 text-[9px] font-medium text-on-surface hover:bg-surface-hover"
                  >
                    Редагувати сцену
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <HyperFramesStage2D
                scene={scene}
                resolvedTimeline={resolvedTimeline}
                activeLine={activeLine}
                currentTimeSec={currentTimeSec}
                isPlaying={isPlaying}
                rigsById={rigsById}
                customPresets={customPresets}
                backgrounds={backgrounds}
                showBones={showBones}
              />

              <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded-full bg-canvas/80 px-2 py-0.5 text-[10px] text-on-surface-variant backdrop-blur-md">
                <Video className="h-2.5 w-2.5 text-primary" />
                <span className="tabular-timecode truncate max-w-[110px]">{scene.bg}</span>
              </div>

              <div className="pointer-events-none absolute top-2 right-2 rounded-full bg-canvas/80 px-2 py-0.5 text-on-surface backdrop-blur-md">
                <span className="tabular-timecode text-[10px]">
                  {formatFrameCounter(currentTimeSec)}
                </span>
              </div>

              {liveCreation?.isLive && (
                <div className="pointer-events-none absolute top-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary/90 px-2 py-0.5 text-[9px] font-bold tracking-wider text-on-primary shadow-lg backdrop-blur-md">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  LIVE
                </div>
              )}

              {liveActs.length > 0 && (
                <div className="pointer-events-none absolute inset-x-2 top-8 flex flex-wrap gap-1">
                  {liveActs.slice(0, 2).map((ra) => (
                    <span
                      key={ra.id}
                      className={`tabular-timecode inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] backdrop-blur-md ${
                        ra.act.do === "custom"
                          ? "bg-custom-bg/90 text-custom-fg ring-1 ring-custom-fg/35"
                          : "bg-canvas/75 text-on-surface-variant"
                      }`}
                    >
                      {ra.act.do === "custom" && <Sparkles className="h-2.5 w-2.5" />}
                      {formatTimecode(ra.startSec)} · {formatActChipLabel(ra.act)}
                    </span>
                  ))}
                </div>
              )}

              {activeLine && activeTiming && speaker && (
                <SubtitleOverlay
                  text={activeLine.t}
                  speakerNameUk={speaker.nameUk}
                  beatProgress={beatProgress}
                  currentTimeSec={currentTimeSec}
                  words={activeTiming.words}
                  config={subtitles}
                />
              )}
            </>
          )}
        </div>
      </div>

      {resultJob ? (
        <div className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-success/35 bg-success-container/55 px-2.5 py-2 text-[10px] text-on-success-container">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              Оновлене відео в редакторі
            </span>
            <span className="tabular-timecode truncate text-[9px] opacity-80">
              {resultJob.id}
            </span>
          </div>
          {onDismissResult && (
            <button
              type="button"
              onClick={onDismissResult}
              className="self-start rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-on-surface hover:bg-surface-hover"
            >
              Повернутися до сцени
            </button>
          )}
        </div>
      ) : liveCreation ? (
        <LiveCreationHud state={liveCreation} />
      ) : (
        <>
          <SubtitleControls config={subtitles} onChange={onChangeSubtitles} />

          <PreviewTransportBar
            allTimings={resolvedTimeline.lines}
            currentTimeSec={currentTimeSec}
            totalTimeSec={totalTimeSec}
            isPlaying={isPlaying}
            onTogglePlay={onTogglePlay}
            onPrevBeat={onPrevBeat}
            onNextBeat={onNextBeat}
            onSeek={onSeek}
          />
        </>
      )}
    </aside>
  );
}
