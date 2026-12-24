import { useState } from "react";
import { TTS_VOICE_PRESETS, slugifyLatinId } from "@syntheframe/dsl";
import { Check, Plus, Trash2, Upload, X } from "lucide-react";
import {
  makeUniqueLayerId,
  type BodyLayerDef,
  type LayerPresetDef,
} from "./layer-presets";

export interface CreateCharacterStep1Props {
  isEditMode?: boolean;
  nameUk: string;
  customId: string;
  effectiveId: string;
  rigFormat: "png" | "svg" | "hybrid";
  archetype: "human" | "robot";
  ttsVoice: string;
  slotFiles: Record<string, File>;
  layerDefs: BodyLayerDef[];
  layerPresets: LayerPresetDef[];
  onChangeNameUk: (v: string) => void;
  onChangeCustomId: (v: string) => void;
  onChangeRigFormat: (v: "png" | "svg" | "hybrid") => void;
  onChangeArchetype: (v: "human" | "robot") => void;
  onChangeTtsVoice: (v: string) => void;
  onAssignSlotFile: (slotKey: string, file: File | null) => void;
  onUpdateLayer: (index: number, patch: Partial<BodyLayerDef>) => void;
  onAddLayer: (layer: BodyLayerDef) => void;
  onRemoveLayer: (index: number) => void;
  onAddLayerPreset: (preset: {
    labelUk: string;
    parent: string | null;
    zIndex: number;
  }) => void;
  onRemoveLayerPreset: (id: string) => void;
}

export function CreateCharacterStep1({
  isEditMode = false,
  nameUk,
  customId,
  effectiveId,
  rigFormat,
  archetype,
  ttsVoice,
  slotFiles,
  layerDefs,
  layerPresets,
  onChangeNameUk,
  onChangeCustomId,
  onChangeRigFormat,
  onChangeArchetype,
  onChangeTtsVoice,
  onAssignSlotFile,
  onUpdateLayer,
  onAddLayer,
  onRemoveLayer,
  onAddLayerPreset,
  onRemoveLayerPreset,
}: CreateCharacterStep1Props) {
  const [addingLayer, setAddingLayer] = useState(false);
  const [draftPresetId, setDraftPresetId] = useState("");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftId, setDraftId] = useState("");
  const [draftIdTouched, setDraftIdTouched] = useState(false);
  const [draftParent, setDraftParent] = useState<string>("torso");
  const [draftZIndex, setDraftZIndex] = useState(15);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [newPresetLabel, setNewPresetLabel] = useState("");

  function resetAddForm() {
    setDraftPresetId("");
    setDraftLabel("");
    setDraftId("");
    setDraftIdTouched(false);
    setDraftParent("torso");
    setDraftZIndex(15);
    setSaveToLibrary(false);
  }

  function handlePresetSelect(presetId: string) {
    setDraftPresetId(presetId);
    const preset = layerPresets.find((p) => p.id === presetId);
    if (!preset) return;
    const existingIds = layerDefs.map((d) => d.id);
    setDraftLabel(preset.labelUk);
    setDraftId(makeUniqueLayerId(preset.id, existingIds));
    setDraftIdTouched(false);
    setDraftParent(preset.parent ?? "");
    setDraftZIndex(preset.zIndex);
  }

  function handleDraftLabelChange(value: string) {
    setDraftLabel(value);
    if (!draftIdTouched) {
      setDraftId(slugifyLatinId(value, "layer"));
    }
  }

  function handleAddLayer() {
    const label = draftLabel.trim();
    if (!label) return;
    const existingIds = layerDefs.map((d) => d.id);
    const id = makeUniqueLayerId(draftId.trim() || label, existingIds);
    const parent = draftParent ? draftParent : null;
    onAddLayer({
      id,
      labelUk: label,
      parent,
      zIndex: Number.isFinite(draftZIndex) ? draftZIndex : 15,
      hintUk: `Власний слой «${label}»`,
    });
    if (saveToLibrary) {
      onAddLayerPreset({ labelUk: label, parent, zIndex: draftZIndex });
    }
    resetAddForm();
    setAddingLayer(false);
  }

  function handleAddPresetToLibrary() {
    const label = newPresetLabel.trim();
    if (!label) return;
    onAddLayerPreset({ labelUk: label, parent: "torso", zIndex: 15 });
    setNewPresetLabel("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-on-surface-variant">Ім&apos;я персонажа</span>
          <input
            type="text"
            value={nameUk}
            onChange={(e) => onChangeNameUk(e.target.value)}
            placeholder="напр. Еш"
            className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-on-surface-variant">
            Системний ID (DSL){isEditMode ? " · зафіксовано" : ""}
          </span>
          <input
            type="text"
            value={isEditMode ? effectiveId : customId}
            readOnly={isEditMode}
            disabled={isEditMode}
            onChange={(e) => {
              if (!isEditMode) onChangeCustomId(e.target.value);
            }}
            placeholder={effectiveId}
            className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-on-surface-variant">Тип ригу</span>
          <select
            value={rigFormat}
            onChange={(e) =>
              onChangeRigFormat(e.target.value as "png" | "svg" | "hybrid")
            }
            className="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="png">PNG-шари + Міміка</option>
            <option value="svg">SVG-вектор</option>
            <option value="hybrid">Hybrid (SVG + PNG)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-on-surface-variant">Архетип</span>
          <select
            value={archetype}
            onChange={(e) => onChangeArchetype(e.target.value as "human" | "robot")}
            className="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="human">Людина</option>
            <option value="robot">Робот</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-on-surface-variant">Голос TTS</span>
          <select
            value={ttsVoice}
            onChange={(e) => onChangeTtsVoice(e.target.value)}
            className="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
          >
            {TTS_VOICE_PRESETS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.labelUk}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Редаговані шари тіла */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-on-surface">
            Слої тіла (редаговані підписи · PNG/SVG)
          </span>
          <span className="text-[11px] text-on-surface-variant">
            Додавайте власні шари — набір не обмежений
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {layerDefs.map((layer, index) => {
            const file = slotFiles[`layer:${layer.id}`];
            const parentOptions = layerDefs.filter((_, i) => i !== index);
            return (
              <div
                key={index}
                className={`flex flex-col gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                  file
                    ? "border-success/40 bg-success-container/25"
                    : "border-outline-variant bg-surface"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="tabular-timecode rounded-full bg-canvas px-1.5 py-0.5 text-[10px] text-on-surface-variant">
                    {index + 1}
                  </span>
                  <input
                    type="text"
                    value={layer.labelUk}
                    onChange={(e) =>
                      onUpdateLayer(index, { labelUk: e.target.value })
                    }
                    placeholder="Підпис шару (напр. Крила)"
                    className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-canvas px-2.5 py-1.5 text-xs font-medium text-on-surface focus:border-primary focus:outline-none"
                  />
                  {file && <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
                  <button
                    type="button"
                    onClick={() => onRemoveLayer(index)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error"
                    title="Видалити шар"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex flex-col gap-0.5 text-[10px] text-on-surface-variant">
                    ID шару
                    <input
                      type="text"
                      value={layer.id}
                      onChange={(e) =>
                        onUpdateLayer(index, { id: e.target.value })
                      }
                      className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-on-surface-variant">
                    Батьківський шар
                    <select
                      value={layer.parent ?? ""}
                      onChange={(e) =>
                        onUpdateLayer(index, {
                          parent: e.target.value ? e.target.value : null,
                        })
                      }
                      className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 text-[11px] text-on-surface focus:border-primary focus:outline-none"
                    >
                      <option value="">Кореневий</option>
                      {parentOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.labelUk} ({p.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-on-surface-variant">
                    Z-index
                    <input
                      type="number"
                      value={layer.zIndex}
                      onChange={(e) =>
                        onUpdateLayer(index, { zIndex: Number(e.target.value) })
                      }
                      className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 text-[11px] text-on-surface focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-[10px] text-on-surface-variant">
                    {file ? file.name : layer.hintUk ?? "Файл шару"}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-surface-hover">
                      <Upload className="h-3 w-3" />
                      <span>{file ? "Замінити" : "Файл"}</span>
                      <input
                        type="file"
                        accept=".png,.webp,.svg"
                        className="hidden"
                        onChange={(e) =>
                          onAssignSlotFile(
                            `layer:${layer.id}`,
                            e.target.files?.[0] ?? null
                          )
                        }
                      />
                    </label>
                    {file && (
                      <button
                        type="button"
                        onClick={() =>
                          onAssignSlotFile(`layer:${layer.id}`, null)
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error"
                        title="Очистити файл шару"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {addingLayer ? (
          <div className="flex flex-col gap-2 rounded-xl border border-primary/40 bg-primary-container/20 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-on-surface">Новий шар</span>
              <button
                type="button"
                onClick={() => {
                  resetAddForm();
                  setAddingLayer(false);
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface"
                title="Скасувати"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
              Зі списку стандартних
              <select
                value={draftPresetId}
                onChange={(e) => handlePresetSelect(e.target.value)}
                className="rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="">— Власний шар —</option>
                {layerPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.labelUk} ({p.id})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                Підпис
                <input
                  type="text"
                  value={draftLabel}
                  onChange={(e) => handleDraftLabelChange(e.target.value)}
                  placeholder="напр. Крила"
                  className="rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                ID
                <input
                  type="text"
                  value={draftId}
                  onChange={(e) => {
                    setDraftId(e.target.value);
                    setDraftIdTouched(true);
                  }}
                  placeholder="wing_left"
                  className="rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                Батьківський шар
                <select
                  value={draftParent}
                  onChange={(e) => setDraftParent(e.target.value)}
                  className="rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="">Кореневий</option>
                  {layerDefs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.labelUk} ({d.id})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                Z-index
                <input
                  type="number"
                  value={draftZIndex}
                  onChange={(e) => setDraftZIndex(Number(e.target.value))}
                  className="rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-on-surface-variant">
              <input
                type="checkbox"
                checked={saveToLibrary}
                onChange={(e) => setSaveToLibrary(e.target.checked)}
                className="h-3.5 w-3.5 accent-primary"
              />
              Додати цей підпис у список стандартних шарів
            </label>

            <button
              type="button"
              onClick={handleAddLayer}
              disabled={!draftLabel.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Додати шар
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddingLayer(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-outline-variant bg-surface px-3 py-2 text-[11px] font-medium text-primary hover:border-primary hover:bg-surface-elevated"
          >
            <Plus className="h-3.5 w-3.5" />
            Додати шар
          </button>
        )}

        <div className="flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface p-2.5">
          <span className="text-[11px] font-semibold text-on-surface">
            Список стандартних шарів
          </span>
          <div className="flex flex-wrap gap-1.5">
            {layerPresets.map((preset) => (
              <span
                key={preset.id}
                className="inline-flex items-center gap-1 rounded-full bg-surface-elevated px-2 py-0.5 text-[10px] text-on-surface-variant"
              >
                <span>{preset.labelUk}</span>
                {!preset.builtin && (
                  <button
                    type="button"
                    onClick={() => onRemoveLayerPreset(preset.id)}
                    className="text-on-surface-variant hover:text-error"
                    title="Видалити зі списку"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newPresetLabel}
              onChange={(e) => setNewPresetLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddPresetToLibrary();
              }}
              placeholder="Додати ще у список стандартних…"
              className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-canvas px-2.5 py-1.5 text-[11px] text-on-surface focus:border-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddPresetToLibrary}
              disabled={!newPresetLabel.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-surface-hover disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              У список
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
