import {
  EMOTION_META_LIST,
  REQUIRED_VISEMES,
  type CharacterRig,
  type HeadMimicryPlacement,
} from "@syntheframe/dsl";
import { Check, Sparkles, Trash2, Upload } from "lucide-react";
import { MimicryPlacementEditor } from "./MimicryPlacementEditor";

export interface CreateCharacterMimicryTabProps {
  previewRig: CharacterRig;
  placement: HeadMimicryPlacement;
  onChangePlacement: (next: HeadMimicryPlacement) => void;
  slotFiles: Record<string, File>;
  proceduralFallback: boolean;
  onToggleProceduralFallback: (next: boolean) => void;
  onAssignSlotFile: (slotKey: string, file: File | null) => void;
}

const VISEME_HINTS: Record<string, string> = {
  X: "Закритий (пауза)",
  A: "Зімкнуті (М, Б, П)",
  B: "Ледь відкритий (С, Т, К)",
  C: "Широкий (Е, И)",
  D: "Широко відкритий (А!)",
  E: "Округлений (О)",
  F: "Вузький (У, В)",
  G: "Зуби на губі (Ф, В)",
  H: "Язик (Л, Н)",
};

export function CreateCharacterMimicryTab({
  previewRig,
  placement,
  onChangePlacement,
  slotFiles,
  proceduralFallback,
  onToggleProceduralFallback,
  onAssignSlotFile,
}: CreateCharacterMimicryTabProps) {
  const blinkFile = slotFiles["eyes:blink"];
  const fxFiles = Object.entries(slotFiles).filter(([slotKey]) =>
    slotKey.startsWith("fx:")
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Точна прив'язка голови та частин міміки у viewBox */}
      <MimicryPlacementEditor
        rig={previewRig}
        placement={placement}
        onChange={onChangePlacement}
      />

      {/* Перемикач гібридної процедурної міміки */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary-container/25 p-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Гібридна кодова міміка (фолбек)
          </p>
          <p className="mt-0.5 text-[11px] text-on-surface-variant">
            Якщо окремі емоції очей, брів або віземи рота ще не намальовані — двигун дорисує їх векторним кодом за 0 токенів
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={proceduralFallback}
          onClick={() => onToggleProceduralFallback(!proceduralFallback)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
            proceduralFallback ? "bg-primary" : "bg-surface-elevated"
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
              proceduralFallback ? "left-4.5" : "left-0.5"
            }`}
          />
        </button>
      </div>

      {/* Секція 1: Емоції очей та брів + кліпання */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-on-surface">
          1. Слої очей / брів / виразу обличчя по емоціях + кліпання
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {/* Слот моргання */}
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border p-2 text-xs ${
              blinkFile
                ? "border-success/40 bg-success-container/25"
                : "border-outline-variant bg-surface"
            }`}
          >
            <div className="min-w-0">
              <span className="font-semibold text-on-surface">Кліпання (eyes_blink)</span>
              <p className="truncate text-[10px] text-on-surface-variant">
                {blinkFile ? blinkFile.name : "Заплющені очі (авто раз на 3с)"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-elevated px-2 py-1 text-[11px] font-medium text-primary hover:bg-surface-hover">
                <Upload className="h-3 w-3" />
                <span>{blinkFile ? "Інший" : "Файл"}</span>
                <input
                  type="file"
                  accept=".png,.webp,.svg"
                  className="hidden"
                  onChange={(e) =>
                    onAssignSlotFile("eyes:blink", e.target.files?.[0] ?? null)
                  }
                />
              </label>
              {blinkFile && (
                <button
                  type="button"
                  onClick={() => onAssignSlotFile("eyes:blink", null)}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {EMOTION_META_LIST.map((em) => {
            const slotKey = `eyes:${em.code}`;
            const file = slotFiles[slotKey];
            return (
              <div
                key={em.code}
                className={`flex items-center justify-between gap-2 rounded-xl border p-2 text-xs ${
                  file
                    ? "border-success/40 bg-success-container/25"
                    : "border-outline-variant bg-surface"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: em.colorHex }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 font-medium text-on-surface">
                      {file && <Check className="h-3 w-3 text-success" />}
                      <span className="truncate capitalize">Очі: {em.labelUk}</span>
                    </div>
                    <p className="truncate text-[10px] text-on-surface-variant">
                      {file ? file.name : `eyes_${em.code}.png`}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-elevated px-2 py-1 text-[11px] font-medium text-primary hover:bg-surface-hover">
                    <Upload className="h-3 w-3" />
                    <span>Файл</span>
                    <input
                      type="file"
                      accept=".png,.webp,.svg"
                      className="hidden"
                      onChange={(e) =>
                        onAssignSlotFile(slotKey, e.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                  {file && (
                    <button
                      type="button"
                      onClick={() => onAssignSlotFile(slotKey, null)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Окремі шари брів по емоціях (якщо намальовані окремо від очей) */}
        <div className="flex flex-col gap-1.5 rounded-xl border border-outline-variant bg-surface/60 p-2.5">
          <span className="text-[11px] font-semibold text-on-surface">
            Брови по емоціях (опційно, окремий шар)
          </span>
          <p className="text-[10px] text-on-surface-variant">
            Якщо брови намальовані на шарі очей — залиште порожнім. Якщо окремо — вони накладуться у рамці «Брови».
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EMOTION_META_LIST.map((em) => {
              const slotKey = `brows:${em.code}`;
              const file = slotFiles[slotKey];
              return (
                <div
                  key={em.code}
                  className={`flex items-center justify-between gap-1.5 rounded-xl border p-2 text-xs ${
                    file
                      ? "border-success/40 bg-success-container/25"
                      : "border-outline-variant bg-surface"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: em.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-medium text-on-surface">
                        {file && <Check className="h-3 w-3 shrink-0 text-success" />}
                        <span className="truncate text-[11px] capitalize">{em.labelUk}</span>
                      </div>
                      <p className="truncate text-[10px] text-on-surface-variant">
                        {file ? file.name : `brows_${em.code}.png`}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <label className="inline-flex cursor-pointer items-center rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-primary hover:bg-surface-hover">
                      <Upload className="h-3 w-3" />
                      <input
                        type="file"
                        accept=".png,.webp,.svg"
                        className="hidden"
                        onChange={(e) =>
                          onAssignSlotFile(slotKey, e.target.files?.[0] ?? null)
                        }
                      />
                    </label>
                    {file && (
                      <button
                        type="button"
                        onClick={() => onAssignSlotFile(slotKey, null)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Секція 2: Віземи рота Rhubarb A–H, X */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-on-surface">
          2. Спрайти рота для ліпсінку (Rhubarb A–H, X)
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {REQUIRED_VISEMES.map((code) => {
            const slotKey = `mouth:${code}`;
            const file = slotFiles[slotKey];
            return (
              <div
                key={code}
                className={`flex items-center justify-between gap-1.5 rounded-xl border p-2 text-xs ${
                  file
                    ? "border-success/40 bg-success-container/25"
                    : "border-outline-variant bg-surface"
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono text-xs font-bold text-primary">
                    {code}
                  </span>
                  <p className="truncate text-[10px] text-on-surface-variant">
                    {file ? file.name : VISEME_HINTS[code]}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <label className="inline-flex cursor-pointer items-center rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-on-surface hover:bg-surface-hover">
                    <Upload className="h-3 w-3 text-primary" />
                    <input
                      type="file"
                      accept=".png,.webp,.svg"
                      className="hidden"
                      onChange={(e) =>
                        onAssignSlotFile(slotKey, e.target.files?.[0] ?? null)
                      }
                    />
                  </label>
                  {file && (
                    <button
                      type="button"
                      onClick={() => onAssignSlotFile(slotKey, null)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Секція 3: Додаткові ефекти (fxByKey) */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-on-surface">
          3. Ефекти (fxByKey) — опційно
        </span>
        <div className="flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface/60 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-surface-hover">
              <Upload className="h-3 w-3" />
              Додати PNG/WebP ефекти
              <input
                type="file"
                multiple
                accept=".png,.webp,.svg"
                className="hidden"
                onChange={(e) => {
                  for (const file of Array.from(e.target.files ?? [])) {
                    const key = file.name
                      .replace(/\.[^.]+$/, "")
                      .toLowerCase()
                      .replace(/[^a-z0-9_-]+/g, "_");
                    if (key) onAssignSlotFile(`fx:${key}`, file);
                  }
                  e.currentTarget.value = "";
                }}
              />
            </label>
            <span className="text-[10px] text-on-surface-variant">
              Ключ береться з назви файлу (напр. sparkle.png → fx:sparkle)
            </span>
          </div>
          {fxFiles.length > 0 && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3">
              {fxFiles.map(([slotKey, file]) => (
                <div
                  key={slotKey}
                  className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success-container/25 px-2 py-1 text-xs"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[11px] text-primary">
                      {slotKey.slice(3)}
                    </span>
                    <span className="block truncate text-[10px] text-on-surface-variant">
                      {file.name}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onAssignSlotFile(slotKey, null)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
