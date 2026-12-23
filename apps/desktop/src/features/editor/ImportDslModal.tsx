import { useRef, useState } from "react";
import {
  ARCHITECTURE_SAMPLE_SCENE_JSON,
  normalizeCompactSceneDsl,
  type SceneDsl,
} from "@syntheframe/dsl";
import { CheckCircle2, Code2, Copy, Sparkles, Upload, X } from "lucide-react";
import type { AssetsLibraryPayload } from "../../lib/assets-api";
import { fetchSkillsApi } from "../../lib/skills-api";

export interface ImportDslModalProps {
  open: boolean;
  library?: AssetsLibraryPayload;
  onClose: () => void;
  onImportScene: (scene: SceneDsl) => Promise<void>;
  onToast: (msg: string) => void;
}

export function ImportDslModal({
  open,
  library,
  onClose,
  onImportScene,
  onToast,
}: ImportDslModalProps) {
  const [rawJson, setRawJson] = useState(ARCHITECTURE_SAMPLE_SCENE_JSON);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [copyingPrompt, setCopyingPrompt] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  async function handleCopyLlmPrompt() {
    setCopyingPrompt(true);
    try {
      const { skills } = await fetchSkillsApi();
      const activeSkills = skills.filter((s) => Boolean(s.enabled));

      const charList =
        library?.characters.map(
          (c) => `- \`${c.rig.id}\` (${c.rig.nameUk}, голос: ${c.rig.ttsVoice ?? "default"})`
        ) ?? ["- `kai` (Кай)", "- `mira` (Міра)", "- `unit7` (Юніт-7)"];

      const bgList =
        library?.backgrounds.map(
          (b) => `- \`${b.id.replace(/^bg_/, "")}\` (${b.name})`
        ) ?? ["- `lab_workbench`", "- `lab_kitchen_night`", "- `rooftop_dawn`"];

      const sfxList =
        library?.sfx.map((s) => `- \`${s.id.replace(/^sfx_/, "")}\` (${s.name})`) ??
        ["- `whoosh`", "- `spring_pop`", "- `boot_chime`"];

      const presetList =
        library?.customPresets.map(
          (p) => `- \`${p.name}\` — ${p.description_uk} (fallback: ${p.fallback_action})`
        ) ?? [];

      const skillsBlock =
        activeSkills.length > 0
          ? activeSkills
              .map(
                (s) =>
                  `### Skill: ${s.name} (${s.category})\n${s.instructions_md.trim()}`
              )
              .join("\n\n")
          : "(Активні скіли відсутні)";

      const prompt = [
        "Ти — сценарист і режисер 2D-мультсеріалу SyntheFrame (вертикальне відео 9:16, 24fps).",
        "Згенеруй ОДНУ сцену строго у компактному JSON-форматі SyntheFrame DSL без зайвого тексту поза JSON.",
        "",
        "## Доступні персонажі (використовуй тільки ці ID у `cast` і `lines[].who`)",
        ...charList,
        "",
        "## Доступні фони (`bg`)",
        ...bgList,
        "",
        "## Доступні SFX (`do: \"sfx\"`)",
        ...sfxList,
        ...(presetList.length > 0
          ? ["", "## Доступні custom-пресети (`do: \"custom\"`)", ...presetList]
          : []),
        "",
        "## Активні інструкції студії (Skills)",
        skillsBlock,
        "",
        "## Компактна схема та приклад JSON (поверни валідний JSON у цьому форматі)",
        "Плани (`framing`): `medium` (дефолт діалогів по пояс) | `wide` (повний зріст) | `closeup` (крупний план).",
        "Атмосфера (`atmosphere`): `screen_glow` | `neon_dust` | `rain` | `cyber_haze` | `none`.",
        "Світло (`lighting`): `cyan_rim` | `noir_split` | `crimson_alert` | `warm_desk` | `neutral`.",
        "Передній план (`foreground`): `desk_monitors` | `kitchen_counter` | `balcony_railing` | `vignette_frame` | `none`.",
        "Емоції (`e`): `calm` | `tired` | `joy` | `angry` | `shock` | `smug` | `manic` | `eye_roll`.",
        "Слоти (`slot`/`pos`): `OFF_L` | `left` | `center` | `right` | `OFF_R` (плюс опціональні `y`, `scale`, `depth`).",
        "Типи дій (`acts[].do`): `cam`, `move`, `throw`, `prop`, `react`, `emote`, `sfx`, `cutaway`, `custom`.",
        "```json",
        ARCHITECTURE_SAMPLE_SCENE_JSON.trim(),
        "```",
      ].join("\n");

      await navigator.clipboard.writeText(prompt);
      onToast(
        `Промпт для LLM скопійовано (${activeSkills.length} активних скілів + ${charList.length} персонажів)`
      );
    } catch {
      onToast("Не вдалося скопіювати промпт у буфер обміну");
    } finally {
      setCopyingPrompt(false);
    }
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRawJson(text);
    setErrorText(null);
    onToast(`Завантажено ${file.name}`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorText(null);
    try {
      const parsedJson = JSON.parse(rawJson) as unknown;
      const normalized = normalizeCompactSceneDsl(parsedJson);
      setImporting(true);
      await onImportScene(normalized);
      setImporting(false);
      onClose();
    } catch (err) {
      setImporting(false);
      setErrorText(
        err instanceof Error
          ? err.message
          : "Некоректний JSON або структура DSL"
      );
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Імпорт компактного JSON (DSL)"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="studio-glass flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-canvas shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-outline-variant px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-on-surface">
              <Code2 className="h-4 w-4 text-primary" />
              <span>Імпорт сцени з JSON (DSL)</span>
            </h2>
            <p className="text-xs text-on-surface-variant">
              Підтримує компактний LLM-формат (аліаси cast, cam.z, custom fallback)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={copyingPrompt}
                onClick={() => void handleCopyLlmPrompt()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary-container px-3 py-1.5 text-[11px] font-semibold text-on-primary-container ring-1 ring-primary/35 hover:opacity-90 disabled:opacity-50"
              >
                <Copy className="h-3 w-3" />
                {copyingPrompt ? "Збірка промпту..." : "Скопіювати промпт для LLM"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRawJson(ARCHITECTURE_SAMPLE_SCENE_JSON);
                  setErrorText(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-custom-bg px-3 py-1.5 text-[11px] font-medium text-custom-fg ring-1 ring-custom-fg/30 hover:opacity-90"
              >
                <Sparkles className="h-3 w-3" />
                Приклад із ARCHITECTURE.md
              </button>
            </div>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated px-3 py-1.5 text-[11px] font-medium text-primary hover:bg-surface-hover"
            >
              <Upload className="h-3 w-3" />
              Завантажити .json
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files?.[0])}
            />
          </div>

          <textarea
            rows={15}
            value={rawJson}
            onChange={(e) => {
              setRawJson(e.target.value);
              setErrorText(null);
            }}
            spellCheck={false}
            className="select-text w-full rounded-xl border border-outline-variant bg-surface p-3 font-mono text-[11px] leading-relaxed text-on-surface focus:border-primary focus:outline-none"
          />

          {errorText && (
            <div className="rounded-xl border border-error/40 bg-error-container/50 p-3 font-mono text-[11px] text-error">
              {errorText}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-outline-variant px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-on-surface-variant">
            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
            Zod-валідація та авто-резолвінг аліасів
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-surface-elevated px-3.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-hover"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={importing}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
            >
              {importing ? "Імпорт..." : "Імпортувати сцену"}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
