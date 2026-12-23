import { useState } from "react";
import type { SubtitleConfig } from "@syntheframe/dsl";
import { Captions, ChevronDown } from "lucide-react";

export interface SubtitleControlsProps {
  config: SubtitleConfig;
  onChange: (next: SubtitleConfig) => void;
}

const STYLE_OPTIONS: ReadonlyArray<{
  id: SubtitleConfig["style"];
  labelUk: string;
}> = [
  { id: "dynamic", labelUk: "Динамічні" },
  { id: "comic", labelUk: "Комікс" },
  { id: "minimal", labelUk: "Мінімал" },
];

const POSITION_OPTIONS: ReadonlyArray<{
  id: SubtitleConfig["position"];
  labelUk: string;
}> = [
  { id: "top", labelUk: "Верх" },
  { id: "center", labelUk: "Центр" },
  { id: "bottom", labelUk: "Низ" },
];

const HIGHLIGHT_COLORS: ReadonlyArray<{
  hex: string;
  labelUk: string;
}> = [
  { hex: "#FACC15", labelUk: "Жовтий акцент" },
  { hex: "#64D2FF", labelUk: "Блакитний акцент" },
  { hex: "#FFFFFF", labelUk: "Білий акцент" },
  { hex: "#FF6961", labelUk: "Кораловий акцент" },
  { hex: "#C084FC", labelUk: "Фіолетовий акцент" },
];

export function SubtitleControls({ config, onChange }: SubtitleControlsProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      aria-label="Налаштування субтитрів"
      className="studio-card-specular shrink-0 overflow-hidden rounded-xl bg-surface"
    >
      {/* Компактна шапка панелі субтитрів */}
      <div className="flex items-center justify-between px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-on-surface">
          <Captions className="h-3 w-3 text-primary" />
          <span>Стиль субтитрів</span>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          aria-label="Згорнути або розгорнути налаштування субтитрів"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex h-5 w-5 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-hover hover:text-on-surface"
        >
          <ChevronDown
            className={`h-3 w-3 transition-transform duration-150 ${
              expanded ? "" : "-rotate-90"
            }`}
          />
        </button>
      </div>

      {expanded && (
        <div className="flex flex-col gap-1.5 border-t border-outline-variant p-2">
          {/* Рядок 1: Пресети стилю + Кольори підсвітки слова */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Пресет стилю субтитрів"
            >
              {STYLE_OPTIONS.map((opt) => {
                const active = config.style === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...config, style: opt.id })}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-surface-elevated text-on-surface ring-1 ring-white/10"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {opt.labelUk}
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Колір підсвітки активного слова"
            >
              {HIGHLIGHT_COLORS.map((c) => {
                const selected =
                  config.highlightColor.toUpperCase() === c.hex.toUpperCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.labelUk}
                    aria-pressed={selected}
                    onClick={() =>
                      onChange({ ...config, highlightColor: c.hex })
                    }
                    className={`h-3.5 w-3.5 rounded-full transition-transform duration-150 ${
                      selected
                        ? "scale-110 ring-2 ring-on-background ring-offset-1 ring-offset-surface"
                        : "opacity-80 hover:scale-105 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Рядок 2: Вертикальна позиція Верх / Центр / Низ */}
          <div className="flex items-center justify-between gap-2 border-t border-outline-variant pt-1.5">
            <span className="text-[10px] text-on-surface-variant">Позиція</span>
            <div
              role="group"
              aria-label="Вертикальна позиція субтитрів"
              className="grid grid-cols-3 gap-0.5 rounded-full bg-canvas p-0.5"
            >
              {POSITION_OPTIONS.map((pos) => {
                const active = config.position === pos.id;
                return (
                  <button
                    key={pos.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...config, position: pos.id })}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-surface-elevated text-on-surface"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {pos.labelUk}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
