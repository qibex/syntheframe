import { useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import type { CustomPresetItem } from "../../lib/assets-api";

export interface CustomPresetsTabProps {
  presets: CustomPresetItem[];
  onCreateCustomPreset: (input: {
    name: string;
    descriptionUk: string;
    fallbackAction: string;
  }) => Promise<void>;
  onRequestDeletePreset: (preset: CustomPresetItem) => void;
}

export function CustomPresetsTab({
  presets,
  onCreateCustomPreset,
  onRequestDeletePreset,
}: CustomPresetsTabProps) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [fallback, setFallback] = useState("react:shake");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateCustomPreset({
      name: name.trim(),
      descriptionUk: desc.trim() || "Кастомний GSAP-пресет руху",
      fallbackAction: fallback.trim() || "react:shake",
    });
    setName("");
    setDesc("");
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="studio-card-specular grid grid-cols-1 gap-2 rounded-2xl border border-custom-fg/25 bg-surface p-4 sm:grid-cols-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Назва пресету (напр. laser_spin)"
          className="select-text rounded-xl border border-outline-variant bg-canvas px-3 py-1.5 font-mono text-xs text-on-surface focus:border-custom-fg focus:outline-none"
        />
        <input
          type="text"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="Опис анімації"
          className="select-text rounded-xl border border-outline-variant bg-canvas px-3 py-1.5 text-xs text-on-surface focus:border-custom-fg focus:outline-none"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={fallback}
            onChange={(e) => setFallback(e.target.value)}
            placeholder="fallback (react:shake)"
            className="min-w-0 flex-1 select-text rounded-xl border border-outline-variant bg-canvas px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-custom-fg focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-custom-bg px-3 py-1.5 text-xs font-semibold text-custom-fg ring-1 ring-custom-fg/35 hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Додати
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {presets.map((preset) => (
          <div
            key={preset.id}
            className="studio-card-specular flex flex-col gap-2 rounded-2xl border border-custom-fg/20 bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-timecode inline-flex items-center gap-1.5 rounded-full bg-custom-bg px-2.5 py-0.5 text-xs font-semibold text-custom-fg">
                <Sparkles className="h-3 w-3" />
                {preset.name}
              </span>
              <span className="tabular-timecode text-[11px] text-on-surface-variant">
                fallback: {preset.fallback_action}
              </span>
              <button
                type="button"
                onClick={() => onRequestDeletePreset(preset)}
                aria-label={`Видалити пресет ${preset.name}`}
                title="Видалити пресет"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              {preset.description_uk}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
