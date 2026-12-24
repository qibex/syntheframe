import { useEffect, useRef, useState } from "react";
import {
  STUDIO_CHARACTERS,
  getCharacterProfile,
  type Act,
  type BeatSyncArtifact,
  type CharacterProfile,
  type Emotion,
  type Line,
} from "@syntheframe/dsl";
import { Pencil, Trash2 } from "lucide-react";
import { formatTimecode } from "../../lib/timeline-mock";
import { ActionChipList, type IndexedAct } from "./ActionChipList";
import {
  BeatAudioUploadPopover,
  type ManualAudioUploadOptions,
} from "./BeatAudioUploadPopover";
import { EmotionPopover } from "./EmotionPopover";
import { WaveformPreview } from "./WaveformPreview";

export interface BeatCardProps {
  line: Line;
  startSec: number;
  durationSec: number;
  isActive: boolean;
  isPlayingBeat: boolean;
  isDirty: boolean;
  isSyncing: boolean;
  isLiveActive?: boolean;
  isLiveRevealed?: boolean;
  livePhaseLabel?: string | null;
  liveActiveWord?: string | null;
  syncArtifact?: BeatSyncArtifact;
  canDelete: boolean;
  acts: IndexedAct[];
  characters?: CharacterProfile[];
  speakerVoice?: string;
  geminiTtsModel?: string;
  onSelect: () => void;
  onChangeText: (nextText: string) => void;
  onChangeEmotion: (nextEmotion: Emotion) => void;
  onChangeSpeaker: (nextWho: string) => void;
  onChangeVoiceStyle?: (nextStyle: string) => void;
  onUploadManualAudio?: (file: File, options: ManualAudioUploadOptions) => void;
  onClearManualAudio?: () => void;
  onCopyAiStudioPrompt?: (prompt: string) => void;
  onAddAct: (act: Act) => void;
  onRemoveAct: (actIndex: number) => void;
  onSyncBeat: () => void;
  onTogglePlayBeat: () => void;
  onDeleteBeat: () => void;
}

export function BeatCard({
  line,
  startSec,
  durationSec,
  isActive,
  isPlayingBeat,
  isDirty,
  isSyncing,
  isLiveActive = false,
  isLiveRevealed = true,
  livePhaseLabel = null,
  liveActiveWord = null,
  syncArtifact,
  canDelete,
  acts,
  characters,
  speakerVoice,
  geminiTtsModel,
  onSelect,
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
  onDeleteBeat,
}: BeatCardProps) {
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(line.t);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraftText(line.t);
    }
  }, [line.t, editing]);

  useEffect(() => {
    if (editing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  const availableCharacters =
    characters && characters.length > 0 ? characters : STUDIO_CHARACTERS;
  const profile =
    availableCharacters.find(
      (c) => c.id.toLowerCase() === line.who.trim().toLowerCase()
    ) ?? getCharacterProfile(line.who);

  function commitTextEdit() {
    setEditing(false);
    const trimmed = draftText.trim();
    if (!trimmed) {
      setDraftText(line.t);
      return;
    }
    if (trimmed !== line.t) {
      onChangeText(trimmed);
    }
  }

  function cycleCharacter(e: React.MouseEvent) {
    e.stopPropagation();
    const idx = availableCharacters.findIndex(
      (c) => c.id.toLowerCase() === profile.id.toLowerCase()
    );
    const next =
      availableCharacters[(idx + 1) % availableCharacters.length] ??
      availableCharacters[0]!;
    onChangeSpeaker(next.id);
  }

  return (
    <article
      onClick={onSelect}
      className={`studio-card-specular group/card flex cursor-pointer flex-col gap-1.5 rounded-xl px-3 py-2.5 transition-all duration-200 ${
        isLiveActive
          ? "bg-surface-elevated ring-2 ring-primary/75 shadow-[0_0_24px_rgba(62,144,255,0.24)]"
          : isActive
            ? "bg-surface-elevated ring-1 ring-primary/45"
            : "bg-surface hover:bg-surface-elevated/85"
      } ${isLiveRevealed ? "" : "opacity-45 saturate-50"}`}
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleCharacter}
            title="Клікніть, щоб змінити персонажа репліки"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tracking-wider transition-transform hover:scale-105"
            style={{
              backgroundColor: `${profile.accentHex}22`,
              color: profile.accentHex,
              boxShadow: `inset 0 0 0 1px ${profile.accentHex}44`,
            }}
          >
            {profile.shortUk}
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-xs font-semibold text-on-surface">
              {profile.nameUk}
            </h3>
            <EmotionPopover emotion={line.e} onChange={onChangeEmotion} />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isLiveActive && livePhaseLabel && (
            <span className="inline-flex max-w-[130px] items-center gap-1 rounded-full bg-primary-container px-1.5 py-0.5 text-[9px] font-semibold text-on-primary-container ring-1 ring-primary/40">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-primary" />
              <span className="truncate">{livePhaseLabel}</span>
            </span>
          )}
          {canDelete && (
            <button
              type="button"
              aria-label="Видалити репліку"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteBeat();
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant opacity-0 transition-opacity group-hover/card:opacity-100 hover:bg-error-container hover:text-error"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          <span
            className={`tabular-timecode text-[11px] ${
              isActive ? "font-semibold text-primary" : "text-on-surface-variant"
            }`}
          >
            {formatTimecode(startSec)}
          </span>
        </div>
      </header>

      <div className="pl-9" onClick={(e) => e.stopPropagation()}>
        {editing ? (
          <textarea
            ref={textareaRef}
            rows={2}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onBlur={commitTextEdit}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraftText(line.t);
                setEditing(false);
              } else if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                commitTextEdit();
              }
            }}
            className="w-full resize-none select-text rounded-lg border border-primary/60 bg-canvas/90 px-2.5 py-1.5 text-xs leading-snug text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            title="Клікніть для редагування тексту репліки"
            onClick={() => {
              onSelect();
              setEditing(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setEditing(true);
              }
            }}
            className="group/text relative -mx-1.5 rounded-lg px-1.5 py-0.5 text-[12.5px] leading-snug text-on-surface transition-colors hover:bg-canvas/45"
          >
            <p className="max-w-prose pr-5 text-pretty">{line.t}</p>
            <Pencil className="absolute top-1 right-1.5 h-3 w-3 text-on-surface-variant opacity-0 transition-opacity group-hover/text:opacity-80" />
          </div>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 pl-9 pt-0.5">
        <ActionChipList
          lineId={line.id}
          speakerId={line.who}
          items={acts}
          onAddAct={onAddAct}
          onRemoveAct={onRemoveAct}
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {onUploadManualAudio && onClearManualAudio && onChangeVoiceStyle && onCopyAiStudioPrompt && (
            <BeatAudioUploadPopover
              lineId={line.id}
              speakerNameUk={profile.nameUk}
              speakerVoice={speakerVoice}
              emotion={line.e}
              text={line.t}
              voiceStyle={line.voiceStyle}
              hasManualAudio={Boolean(line.manualAudioHash)}
              isUploading={isSyncing}
              geminiTtsModel={geminiTtsModel}
              onChangeVoiceStyle={onChangeVoiceStyle}
              onUploadFile={onUploadManualAudio}
              onClearManualAudio={onClearManualAudio}
              onCopyAiStudioPrompt={onCopyAiStudioPrompt}
            />
          )}
          <WaveformPreview
            text={line.t}
            emotion={line.e}
            durationSec={durationSec}
            isDirty={isDirty}
            isSyncing={isSyncing}
            syncArtifact={syncArtifact}
            isPlayingBeat={isPlayingBeat}
            isLiveActive={isLiveActive}
            liveActiveWord={liveActiveWord}
            speakerNameUk={profile.nameUk}
            onTogglePlayBeat={onTogglePlayBeat}
            onSyncBeat={onSyncBeat}
          />
        </div>
      </footer>
    </article>
  );
}
