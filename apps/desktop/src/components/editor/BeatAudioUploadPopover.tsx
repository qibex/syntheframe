import { useEffect, useRef, useState } from "react";
import { EMOTION_LABELS_UK, type Emotion } from "@syntheframe/dsl";
import { Copy, RotateCcw, Sparkles, Upload, X } from "lucide-react";

export interface ManualAudioUploadOptions {
  trimSilence: boolean;
  normalize: boolean;
  speed: number;
  gainDb: number;
}

export interface BeatAudioUploadPopoverProps {
  lineId: string;
  speakerNameUk: string;
  speakerVoice?: string;
  emotion: Emotion;
  text: string;
  voiceStyle?: string;
  hasManualAudio: boolean;
  isUploading: boolean;
  geminiTtsModel?: string;
  onChangeVoiceStyle: (nextStyle: string) => void;
  onUploadFile: (file: File, options: ManualAudioUploadOptions) => void;
  onClearManualAudio: () => void;
  onCopyAiStudioPrompt: (prompt: string) => void;
}

const EMOTION_STYLE_HINT_UK: Record<Emotion, string> = {
  calm: "спокійно, природно й розмовно",
  idle: "нейтрально й невимушено",
  tired: "втомлено, повільно й трохи приглушено",
  joy: "радісно, жваво й усміхнено",
  angry: "сердито, різко й напружено",
  shock: "сильно здивовано, емоційно й експресивно",
  smug: "самовдоволено, з легкою іронією",
  manic: "гіперактивно, дуже швидко й піднесено",
  eye_roll: "скептично, з легким роздратуванням",
};

export function BeatAudioUploadPopover({
  speakerNameUk,
  speakerVoice,
  emotion,
  text,
  voiceStyle,
  hasManualAudio,
  isUploading,
  geminiTtsModel = "gemini-3.8-flash-tts",
  onChangeVoiceStyle,
  onUploadFile,
  onClearManualAudio,
  onCopyAiStudioPrompt,
}: BeatAudioUploadPopoverProps) {
  const [open, setOpen] = useState(false);
  const [styleDraft, setStyleDraft] = useState(voiceStyle ?? "");
  const [trimSilence, setTrimSilence] = useState(true);
  const [normalize, setNormalize] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [gainDb, setGainDb] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStyleDraft(voiceStyle ?? "");
  }, [voiceStyle]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function handleCopyPrompt() {
    const styleNote = styleDraft.trim() ? `, ${styleDraft.trim()}` : "";
    const voiceHint = speakerVoice?.trim() || "Puck / Kore";
    const prompt = [
      `# Google AI Studio · ${geminiTtsModel}`,
      `Персонаж: ${speakerNameUk} | Голос: ${voiceHint} | Емоція: ${EMOTION_LABELS_UK[emotion]}`,
      "",
      `Озвуч репліку українською мовою (${EMOTION_STYLE_HINT_UK[emotion]}${styleNote}):`,
      text.trim(),
    ].join("\n");
    onCopyAiStudioPrompt(prompt);
  }

  function handleFilePicked(file: File | undefined) {
    if (!file) return;
    onUploadFile(file, { trimSilence, normalize, speed, gainDb });
    setOpen(false);
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={isUploading}
        onClick={() => setOpen((v) => !v)}
        title={
          hasManualAudio
            ? "Прикріплено ручну озвучку (AI Studio) — клікніть, щоб змінити або скинути"
            : "Додати озвучку вручну (AI Studio / WAV / MP3) або скопіювати промпт"
        }
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
          hasManualAudio
            ? "bg-custom-bg text-custom-fg ring-1 ring-custom-fg/40"
            : "bg-surface-elevated text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
        }`}
      >
        <Upload className="h-2.5 w-2.5" />
        <span>{hasManualAudio ? "Ручна" : "Аудіо"}</span>
      </button>

      {open && (
        <div className="studio-glass absolute right-0 bottom-7 z-40 flex w-72 flex-col gap-2.5 rounded-2xl border border-outline-variant bg-canvas p-3 text-xs shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-on-surface">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Озвучка вручну / AI Studio
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex h-5 w-5 items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <label className="flex flex-col gap-1 text-[11px]">
            <span className="text-on-surface-variant">
              Стиль інтонації (для Gemini / AI Studio)
            </span>
            <input
              type="text"
              value={styleDraft}
              onChange={(e) => setStyleDraft(e.target.value)}
              onBlur={() => {
                if (styleDraft.trim() !== (voiceStyle ?? "").trim()) {
                  onChangeVoiceStyle(styleDraft.trim());
                }
              }}
              placeholder="напр. шепотом, з іронією, швидко..."
              className="select-text rounded-lg border border-outline-variant bg-surface px-2 py-1 text-[11px] text-on-surface focus:border-primary focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary-container px-2.5 py-1.5 text-[11px] font-semibold text-on-primary-container ring-1 ring-primary/35 hover:opacity-90"
          >
            <Copy className="h-3 w-3" />
            Скопіювати промпт для aistudio.google
          </button>

          <div className="flex flex-col gap-1.5 rounded-xl bg-surface p-2.5 text-[11px]">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-on-surface-variant">Обрізати тишу по краях</span>
              <input
                type="checkbox"
                checked={trimSilence}
                onChange={(e) => setTrimSilence(e.target.checked)}
                className="accent-primary"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-on-surface-variant">Нормалізація (-16 LUFS)</span>
              <input
                type="checkbox"
                checked={normalize}
                onChange={(e) => setNormalize(e.target.checked)}
                className="accent-primary"
              />
            </label>

            <label className="flex flex-col gap-0.5">
              <span className="flex justify-between text-on-surface-variant">
                <span>Темп (speed)</span>
                <span className="tabular-timecode text-on-surface">{speed.toFixed(2)}x</span>
              </span>
              <input
                type="range"
                min={0.75}
                max={1.4}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="accent-primary"
              />
            </label>

            <label className="flex flex-col gap-0.5">
              <span className="flex justify-between text-on-surface-variant">
                <span>Підсилення (gain)</span>
                <span className="tabular-timecode text-on-surface">
                  {gainDb > 0 ? `+${gainDb}` : gainDb} дБ
                </span>
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={gainDb}
                onChange={(e) => setGainDb(Number(e.target.value))}
                className="accent-primary"
              />
            </label>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm"
            className="hidden"
            onChange={(e) => {
              handleFilePicked(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
            >
              <Upload className="h-3 w-3" />
              {isUploading ? "Імпорт..." : "Завантажити файл"}
            </button>

            {hasManualAudio && (
              <button
                type="button"
                title="Скинути ручну озвучку та повернути авто-TTS"
                onClick={() => {
                  onClearManualAudio();
                  setOpen(false);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-error-container text-error hover:opacity-90"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
