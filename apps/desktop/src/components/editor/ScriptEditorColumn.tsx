import { useEffect, useRef } from "react";
import type {
  Act,
  BeatSyncArtifact,
  CharacterProfile,
  Emotion,
  SceneDsl,
} from "@syntheframe/dsl";
import { Code2, Plus } from "lucide-react";
import type { ComputedBeatTiming } from "../../lib/timeline-mock";
import type { IndexedAct } from "./ActionChipList";
import type { ManualAudioUploadOptions } from "./BeatAudioUploadPopover";
import { BeatCard } from "./BeatCard";
import { SceneSelector } from "./SceneSelector";

export interface ScriptEditorColumnProps {
  scenes: SceneDsl[];
  activeSceneIndex: number;
  activeLineId: string;
  playingLineId: string | null;
  dirtyLineIds: Set<string>;
  syncingLineIds: Set<string>;
  audioCache: Record<string, BeatSyncArtifact>;
  timings: ComputedBeatTiming[];
  characters?: CharacterProfile[];
  voiceByCharId?: Record<string, string>;
  geminiTtsModel?: string;
  onSelectScene: (index: number) => void;
  onAddScene: () => void;
  onEditScene?: () => void;
  onDeleteScene?: (sceneId: string) => void;
  onImportDsl?: () => void;
  onSelectBeat: (lineId: string, startSec: number) => void;
  onAddBeat: () => void;
  onDeleteBeat: (lineId: string) => void;
  onChangeText: (lineId: string, nextText: string) => void;
  onChangeEmotion: (lineId: string, nextEmotion: Emotion) => void;
  onChangeSpeaker: (lineId: string, nextWho: string) => void;
  onChangeVoiceStyle?: (lineId: string, nextStyle: string) => void;
  onUploadManualAudio?: (
    lineId: string,
    file: File,
    options: ManualAudioUploadOptions
  ) => void;
  onClearManualAudio?: (lineId: string) => void;
  onCopyAiStudioPrompt?: (prompt: string) => void;
  onAddAct: (act: Act) => void;
  onRemoveAct: (actIndex: number) => void;
  onSyncBeat: (lineId: string) => void;
  onTogglePlayBeat: (lineId: string, startSec: number) => void;
  liveActiveLineId?: string | null;
  liveRevealedLineIds?: Set<string>;
  livePhaseLabel?: string | null;
  liveActiveWord?: string | null;
}

export function ScriptEditorColumn({
  scenes,
  activeSceneIndex,
  activeLineId,
  playingLineId,
  dirtyLineIds,
  syncingLineIds,
  audioCache,
  timings,
  characters,
  voiceByCharId,
  geminiTtsModel,
  onSelectScene,
  onAddScene,
  onEditScene,
  onDeleteScene,
  onImportDsl,
  onSelectBeat,
  onAddBeat,
  onDeleteBeat,
  onChangeText,
  onChangeEmotion,
  onChangeSpeaker,
  onChangeVoiceStyle,
  onUploadManualAudio,
  onClearManualAudio,
  onCopyAiStudioPrompt,
  onAddAct,
  onRemoveAct,
  onSyncBeat,
  onTogglePlayBeat,
  liveActiveLineId = null,
  liveRevealedLineIds,
  livePhaseLabel = null,
  liveActiveWord = null,
}: ScriptEditorColumnProps) {
  const currentScene = scenes[activeSceneIndex];
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const el = cardRefs.current[activeLineId];
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeLineId]);

  useEffect(() => {
    if (!liveActiveLineId) return;
    cardRefs.current[liveActiveLineId]?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [liveActiveLineId]);

  if (!currentScene) return null;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-canvas px-4 py-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base font-semibold text-on-background">
            Сценарій
          </h2>
          <SceneSelector
            scenes={scenes}
            activeSceneIndex={activeSceneIndex}
            onSelectScene={onSelectScene}
            onAddScene={onAddScene}
            onEditScene={onEditScene}
            onDeleteScene={onDeleteScene}
          />
        </div>

        <div className="flex items-center gap-1.5">
          {onImportDsl && (
            <button
              type="button"
              onClick={onImportDsl}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-on-surface-variant ring-1 ring-white/6 transition-colors duration-150 hover:bg-surface-hover hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Імпортувати компактний JSON від LLM"
            >
              <Code2 className="h-3.5 w-3.5 text-custom-fg" />
              <span>Імпорт DSL</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAddBeat}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-on-surface ring-1 ring-white/6 transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Plus className="h-3.5 w-3.5 text-primary" />
            <span>Додати репліку</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 pb-3">
        {currentScene.lines.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-outline-variant bg-surface/60 px-4 py-10 text-center">
            <p className="text-xs font-medium text-on-surface">
              У цій сцені ще немає реплік
            </p>
            <p className="text-[11px] text-on-surface-variant">
              Фон та актори налаштовані — натисніть «Додати репліку», щоб почати діалог.
            </p>
          </div>
        )}
        {currentScene.lines.map((line, idx) => {
          const timing = timings[idx];
          const startSec = timing?.startSec ?? 0;
          const durationSec = timing?.durationSec ?? 2.0;

          const lineActs: IndexedAct[] = [];
          currentScene.acts.forEach((act, actIndex) => {
            if (
              act.at === line.id ||
              act.at === `after:${line.id}` ||
              act.at === `before:${line.id}`
            ) {
              lineActs.push({ act, actIndex });
            }
          });

          return (
            <div
              key={line.id}
              ref={(el) => {
                cardRefs.current[line.id] = el;
              }}
            >
              <BeatCard
                line={line}
                startSec={startSec}
                durationSec={durationSec}
                isActive={activeLineId === line.id}
                isPlayingBeat={playingLineId === line.id}
                isDirty={dirtyLineIds.has(line.id)}
                isSyncing={syncingLineIds.has(line.id)}
                isLiveActive={liveActiveLineId === line.id}
                isLiveRevealed={
                  liveRevealedLineIds
                    ? liveRevealedLineIds.has(line.id)
                    : true
                }
                livePhaseLabel={
                  liveActiveLineId === line.id ? livePhaseLabel : null
                }
                liveActiveWord={
                  liveActiveLineId === line.id ? liveActiveWord : null
                }
                syncArtifact={audioCache[line.id]}
                canDelete={currentScene.lines.length > 1}
                acts={lineActs}
                characters={characters}
                speakerVoice={voiceByCharId?.[line.who]}
                geminiTtsModel={geminiTtsModel}
                onSelect={() => onSelectBeat(line.id, startSec)}
                onChangeText={(nextText) => onChangeText(line.id, nextText)}
                onChangeEmotion={(nextEmotion) =>
                  onChangeEmotion(line.id, nextEmotion)
                }
                onChangeSpeaker={(nextWho) => onChangeSpeaker(line.id, nextWho)}
                onChangeVoiceStyle={
                  onChangeVoiceStyle
                    ? (style) => onChangeVoiceStyle(line.id, style)
                    : undefined
                }
                onUploadManualAudio={
                  onUploadManualAudio
                    ? (file, opts) => onUploadManualAudio(line.id, file, opts)
                    : undefined
                }
                onClearManualAudio={
                  onClearManualAudio
                    ? () => onClearManualAudio(line.id)
                    : undefined
                }
                onCopyAiStudioPrompt={onCopyAiStudioPrompt}
                onAddAct={onAddAct}
                onRemoveAct={onRemoveAct}
                onSyncBeat={() => onSyncBeat(line.id)}
                onTogglePlayBeat={() => onTogglePlayBeat(line.id, startSec)}
                onDeleteBeat={() => onDeleteBeat(line.id)}
              />
            </div>
          );
        })}
      </div>
    </main>
  );
}
