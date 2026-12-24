import {
  Clapperboard,
  Cpu,
  Database,
  HardDrive,
  KeyRound,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type { SidecarHealth } from "../../lib/sidecar";

export type StudioTtsProvider = "gemini-tts" | "edge-tts" | "piper" | "elevenlabs";

export interface StudioSettingsModalProps {
  open: boolean;
  health: SidecarHealth | null;
  ttsProvider: StudioTtsProvider;
  geminiApiKey: string;
  geminiTtsModel: string;
  vaApiEnabled: boolean;
  liveCreationEnabled?: boolean;
  onChangeTtsProvider: (provider: StudioTtsProvider) => void;
  onChangeGeminiApiKey: (key: string) => void;
  onChangeGeminiTtsModel: (model: string) => void;
  onToggleVaApi: () => void;
  onToggleLiveCreation?: () => void;
  onClose: () => void;
}

export function StudioSettingsModal({
  open,
  health,
  ttsProvider,
  geminiApiKey,
  geminiTtsModel,
  vaApiEnabled,
  liveCreationEnabled = true,
  onChangeTtsProvider,
  onChangeGeminiApiKey,
  onChangeGeminiTtsModel,
  onToggleVaApi,
  onToggleLiveCreation,
  onClose,
}: StudioSettingsModalProps) {
  if (!open) return null;

  const caps = health?.renderCapabilities;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Налаштування студії"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="studio-glass max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-outline-variant p-6 text-on-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-outline-variant pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Налаштування студії
            </h2>
            <p className="text-xs text-on-surface-variant">
              Локальний оркестратор Bun, адаптери TTS (Gemini 3.8 Flash / Edge TTS) та профіль 8 ГБ RAM
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити налаштування"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {/* Адаптер TTS */}
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-on-surface-variant">
              <Volume2 className="h-3.5 w-3.5 text-primary" />
              Провайдер синтезу мовлення (TTS)
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["gemini-tts", "Gemini 3.8 TTS"],
                  ["edge-tts", "Edge TTS"],
                  ["piper", "Piper (Офлайн)"],
                  ["elevenlabs", "ElevenLabs"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTtsProvider(id)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                    ttsProvider === id
                      ? "bg-primary-container text-on-primary-container ring-1 ring-primary/50"
                      : "bg-surface-elevated text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Налаштування Gemini 3.8 Flash TTS API */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-outline-variant bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Gemini 3.8 Flash TTS (Google AI Studio API)
              </span>
              <span className="text-[10px] text-on-surface-variant">
                Або додавайте озвучку вручну в картці репліки
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[11px]">
                <span className="flex items-center gap-1 text-on-surface-variant">
                  <KeyRound className="h-3 w-3" />
                  API-ключ Gemini (AI Studio)
                </span>
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => onChangeGeminiApiKey(e.target.value)}
                  placeholder="AIza... (або env GEMINI_API_KEY)"
                  className="select-text rounded-lg border border-outline-variant bg-canvas px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px]">
                <span className="text-on-surface-variant">Модель Gemini TTS</span>
                <input
                  type="text"
                  value={geminiTtsModel}
                  onChange={(e) => onChangeGeminiTtsModel(e.target.value)}
                  placeholder="gemini-3.8-flash-tts"
                  className="select-text rounded-lg border border-outline-variant bg-canvas px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Візуалізація створення відео в редакторі */}
          {onToggleLiveCreation && (
            <button
              type="button"
              role="switch"
              aria-checked={liveCreationEnabled}
              onClick={onToggleLiveCreation}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface p-3.5 text-left transition-colors hover:bg-surface-hover"
            >
              <span className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                  <Clapperboard className="h-3.5 w-3.5 text-primary" />
                  Візуалізація створення відео
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Показувати в редакторі репліки, відео, субтитри, голос, музику, SFX і кадри під час рендеру
                </span>
              </span>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  liveCreationEnabled ? "bg-primary" : "bg-outline"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    liveCreationEnabled ? "translate-x-[18px]" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          )}

          {/* Апаратне прискорення та профіль пам'яті */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-elevated p-3">
              <div className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                <Cpu className="h-3.5 w-3.5 text-primary" />
                Черга рендеру (8 ГБ RAM)
              </div>
              <div className="tabular-timecode mt-1 text-xs font-semibold text-on-surface">
                Суворо 1 задача за раз
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleVaApi}
              className="flex flex-col items-start rounded-xl bg-surface-elevated p-3 text-left transition-colors hover:bg-surface-hover"
            >
              <span className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                <HardDrive className="h-3.5 w-3.5 text-success" />
                FFmpeg прискорення
              </span>
              <span className="tabular-timecode mt-1 text-xs font-semibold text-on-surface">
                VA-API · -14 LUFS: {vaApiEnabled ? "Увімк" : "Вимк"}
              </span>
            </button>
          </div>

          {/* Стан локальних інструментів та SQLite */}
          <div className="rounded-xl border border-outline-variant bg-surface p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-medium">
                <Database className="h-3.5 w-3.5 text-primary" />
                Sidecar & Інструменти рендеру
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  health
                    ? "bg-success-container text-on-success-container"
                    : "bg-warning-container text-warning"
                }`}
              >
                {health ? `${health.runtime} · ${health.ramRssMb} МБ` : "Офлайн"}
              </span>
            </div>
            {caps && (
              <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-on-surface-variant">
                  Stage: <strong className="text-on-surface">{caps.compositor?.active ?? "—"}</strong>
                </span>
                <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-on-surface-variant">
                  Edge TTS: <strong className={caps.tts.edgeTts ? "text-success" : "text-warning"}>{caps.tts.edgeTts ? "OK" : "ні"}</strong>
                </span>
                <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-on-surface-variant">
                  Rhubarb: <strong className={caps.rhubarb.ready ? "text-success" : "text-warning"}>{caps.rhubarb.ready ? "OK" : "fallback"}</strong>
                </span>
                <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-on-surface-variant">
                  FFmpeg: <strong className={caps.ffmpeg.bin ? "text-success" : "text-error"}>{caps.ffmpeg.bin ? "OK" : "ні"}</strong>
                </span>
              </div>
            )}
            <p className="tabular-timecode mt-1.5 truncate text-[11px] text-on-surface-variant">
              {health?.dbPath ?? "http://127.0.0.1:4317 (очікування запуску dev:sidecar)"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
