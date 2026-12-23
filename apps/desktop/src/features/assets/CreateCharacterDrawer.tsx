import { useEffect, useMemo, useState } from "react";
import {
  TTS_VOICE_PRESETS,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  isFullCanvasImageRatio,
  slugifyLatinId,
  syncMimicryPlacementToHead,
  validateCharacterRig,
  type CharacterRig,
  type HeadMimicryPlacement,
} from "@syntheframe/dsl";
import { ArrowLeft, ArrowRight, Save, X } from "lucide-react";
import { createCharacterApi, saveCharacterRig } from "../../lib/assets-api";
import {
  buildCharacterUploadFormData,
  buildDraftPreviewRig,
} from "./character-builder-helpers";
import { CreateCharacterMimicryTab } from "./CreateCharacterMimicryTab";
import { CreateCharacterPosesTab } from "./CreateCharacterPosesTab";
import { CreateCharacterStep1 } from "./CreateCharacterStep1";
import {
  DEFAULT_BODY_LAYERS,
  buildLayerPresetLibrary,
  createCustomLayerPreset,
  loadCustomLayerPresets,
  saveCustomLayerPresets,
  type BodyLayerDef,
  type LayerPresetDef,
} from "./layer-presets";
import { LayerValidator } from "./LayerValidator";
import { PivotEditor } from "./PivotEditor";
import { ZeroTokenAnimationTester } from "./ZeroTokenAnimationTester";

export interface CreateCharacterDrawerProps {
  open: boolean;
  /** Існуючий риг — відкриває конструктор у режимі редагування. */
  editingRig?: CharacterRig | null;
  onClose: () => void;
  onCreated: (rig: CharacterRig) => void;
  onToast: (msg: string) => void;
}

type BuilderTab = 1 | 2 | 3 | 4;

const BUILDER_TABS: ReadonlyArray<{ id: BuilderTab; labelUk: string }> = [
  { id: 1, labelUk: "1. Слої тіла" },
  { id: 2, labelUk: "2. Міміка й рот" },
  { id: 3, labelUk: "3. Пози" },
  { id: 4, labelUk: "4. Кістки & Код-Анімації" },
];

export function CreateCharacterDrawer({
  open,
  editingRig,
  onClose,
  onCreated,
  onToast,
}: CreateCharacterDrawerProps) {
  const [tab, setTab] = useState<BuilderTab>(1);
  const [nameUk, setNameUk] = useState(editingRig?.nameUk ?? "");
  const [customId, setCustomId] = useState(editingRig?.id ?? "");
  const [rigFormat, setRigFormat] = useState<"png" | "svg">(
    editingRig?.format === "svg" ? "svg" : "png"
  );
  const [archetype, setArchetype] = useState<"human" | "robot">(
    editingRig?.archetype === "robot" ? "robot" : "human"
  );
  const [ttsVoice, setTtsVoice] = useState<string>(
    editingRig?.ttsVoice ?? TTS_VOICE_PRESETS[0].id
  );
  const [primaryColor, setPrimaryColor] = useState(
    editingRig?.palette.primary ?? "#3E90FF"
  );
  const [hairColor, setHairColor] = useState(
    editingRig?.palette.hair ?? "#1F2433"
  );
  const [proceduralFallback, setProceduralFallback] = useState(
    editingRig?.mimicry?.proceduralFallback ?? true
  );
  const [mimicryPlacement, setMimicryPlacement] = useState<HeadMimicryPlacement>(
    () => editingRig?.mimicry?.placement ?? createDefaultMimicryPlacement()
  );
  const [slotFiles, setSlotFiles] = useState<Record<string, File>>({});
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [layerDefs, setLayerDefs] = useState<BodyLayerDef[]>(() =>
    editingRig
      ? editingRig.layers.map((l) => ({
          id: l.id,
          labelUk: l.labelUk,
          parent: l.parent,
          zIndex: l.zIndex,
          place: l.place,
        }))
      : DEFAULT_BODY_LAYERS.map((l) => ({ ...l }))
  );
  const [customLayerPresets, setCustomLayerPresets] = useState<LayerPresetDef[]>(
    () => loadCustomLayerPresets()
  );
  const [draftRig, setDraftRig] = useState<CharacterRig | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState("head");
  const [saving, setSaving] = useState(false);

  const layerPresets = useMemo(
    () => buildLayerPresetLibrary(customLayerPresets),
    [customLayerPresets]
  );

  const effectiveId = customId.trim() || slugifyLatinId(nameUk || "novyi_heroi");

  useEffect(() => {
    const urls: Record<string, string> = {};
    for (const [key, file] of Object.entries(slotFiles)) {
      urls[key] = URL.createObjectURL(file);
    }
    setBlobUrls(urls);
    return () => {
      for (const u of Object.values(urls)) URL.revokeObjectURL(u);
    };
  }, [slotFiles]);

  const livePreviewRig = useMemo(
    () =>
      buildDraftPreviewRig({
        effectiveId, nameUk, rigFormat, archetype, ttsVoice,
        primaryColor, hairColor, proceduralFallback,
        mimicryPlacement, layerDefs, slotFiles, blobUrls,
        baseRig: editingRig ?? undefined,
      }),
    [blobUrls, slotFiles, layerDefs, mimicryPlacement, effectiveId, nameUk, rigFormat, archetype, ttsVoice, primaryColor, hairColor, proceduralFallback, editingRig]
  );

  if (!open) return null;

  function placementSlotForKey(
    slotKey: string
  ): "head" | "brows" | "eyes" | "mouth" | "fx" | null {
    if (slotKey === "eyes:blink" || slotKey.startsWith("eyes:")) return "eyes";
    if (slotKey.startsWith("brows:")) return "brows";
    if (slotKey.startsWith("mouth:")) return "mouth";
    if (slotKey.startsWith("fx:")) return "fx";
    if (slotKey === "layer:head" || slotKey === "layer:head_base") return "head";
    return null;
  }

  function setLayerCanvasPlace(layerId: string, fullCanvas: boolean) {
    setLayerDefs((prev) =>
      prev.map((layer) =>
        layer.id === layerId
          ? {
              ...layer,
              place: fullCanvas
                ? { x: 0, y: 0, width: 200, height: 300 }
                : undefined,
            }
          : layer
      )
    );
  }

  function assignSlotFile(slotKey: string, file: File | null) {
    setSlotFiles((prev) => {
      const next = { ...prev };
      if (file) next[slotKey] = file;
      else delete next[slotKey];
      return next;
    });
    if (!file) return;

    const layerId = slotKey.startsWith("layer:") ? slotKey.slice(6) : null;
    const placementSlot = placementSlotForKey(slotKey);
    void file
      .arrayBuffer()
      .then((buffer) => {
        const fullCanvas = isFullCanvasImageRatio(new Uint8Array(buffer));
        if (layerId) {
          setLayerCanvasPlace(layerId, fullCanvas);
        }
        if (fullCanvas && placementSlot) {
          const full = createFullCanvasPlacement();
          setMimicryPlacement((prev) => ({ ...prev, [placementSlot]: full }));
          setDraftRig((prev) =>
            prev
              ? {
                  ...prev,
                  mimicry: {
                    ...(prev.mimicry ?? livePreviewRig.mimicry!),
                    placement: {
                      ...(prev.mimicry?.placement ??
                        livePreviewRig.mimicry!.placement),
                      [placementSlot]: full,
                    },
                  },
                }
              : prev
          );
        }
      })
      .catch(() => {
        // Не вдалося прочитати файл — залишаємо поточне розміщення
      });
  }

  function updateLayer(index: number, patch: Partial<BodyLayerDef>) {
    const previous = layerDefs[index];
    setLayerDefs((prev) =>
      prev.map((layer, i) => (i === index ? { ...layer, ...patch } : layer))
    );
    if (previous && patch.id !== undefined && patch.id !== previous.id) {
      setSlotFiles((prev) => {
        const next = { ...prev };
        const from = `layer:${previous.id}`;
        const to = `layer:${patch.id}`;
        if (next[from]) {
          next[to] = next[from];
          delete next[from];
        }
        return next;
      });
    }
  }

  function addLayer(layer: BodyLayerDef) {
    setLayerDefs((prev) => [...prev, layer]);
  }

  function removeLayer(index: number) {
    const target = layerDefs[index];
    if (!target) return;
    setLayerDefs((prev) => prev.filter((_, i) => i !== index));
    setSlotFiles((prev) => {
      const next = { ...prev };
      delete next[`layer:${target.id}`];
      return next;
    });
  }

  function addLayerPreset(preset: {
    labelUk: string;
    parent: string | null;
    zIndex: number;
  }) {
    setCustomLayerPresets((prev) => {
      const existingIds = [
        ...buildLayerPresetLibrary(prev).map((p) => p.id),
        ...layerDefs.map((l) => l.id),
      ];
      const created = createCustomLayerPreset(
        preset.labelUk,
        existingIds,
        preset.parent,
        preset.zIndex
      );
      const next = [...prev, created];
      saveCustomLayerPresets(next);
      return next;
    });
  }

  function removeLayerPreset(id: string) {
    setCustomLayerPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomLayerPresets(next);
      return next;
    });
  }

  function updateMimicryPlacement(next: HeadMimicryPlacement) {
    const synced = syncMimicryPlacementToHead(
      mimicryPlacement,
      next,
      livePreviewRig.viewBox
    );
    setMimicryPlacement(synced);
    setDraftRig((prev) =>
      prev
        ? {
            ...prev,
            mimicry: {
              ...(prev.mimicry ?? livePreviewRig.mimicry!),
              placement: synced,
            },
          }
        : prev
    );
  }

  async function handleGoToRigTab() {
    if (!nameUk.trim()) {
      onToast("Введіть ім'я персонажа на вкладці 1");
      setTab(1);
      return;
    }
    if (editingRig) {
      setTab(4);
      return;
    }
    setSaving(true);
    const form = buildCharacterUploadFormData({
      effectiveId,
      nameUk,
      rigFormat,
      archetype,
      ttsVoice,
      primaryColor,
      hairColor,
      proceduralFallback,
      mimicryPlacement,
      layerDefs,
      slotFiles,
    });
    const res = await createCharacterApi(form);
    setSaving(false);
    setDraftRig(res.ok && res.rig ? res.rig : livePreviewRig);
    setTab(4);
  }

  async function handleSaveCharacter() {
    const finalRig = draftRig ?? livePreviewRig;
    setSaving(true);
    const res = await saveCharacterRig(finalRig);
    setSaving(false);
    onCreated(finalRig);
    onToast(
      res.ok
        ? editingRig
          ? `Зміни персонажа «${finalRig.nameUk}» збережено`
          : `Персонажа «${finalRig.nameUk}» збережено з позами, мімікою та кодовими анімаціями`
        : editingRig
          ? `Зміни персонажа «${finalRig.nameUk}» збережено локально`
          : `Персонажа «${finalRig.nameUk}» додано локально`
    );
    setTab(1);
    setNameUk("");
    setCustomId("");
    setSlotFiles({});
    setLayerDefs(DEFAULT_BODY_LAYERS.map((l) => ({ ...l })));
    setMimicryPlacement(createDefaultMimicryPlacement());
    setDraftRig(null);
    onClose();
  }

  const activeRig = draftRig ?? livePreviewRig;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        editingRig ? "Редагування персонажа" : "Конструктор персонажа"
      }
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="studio-glass flex h-full w-full max-w-3xl flex-col border-l border-outline-variant bg-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-col gap-2.5 border-b border-outline-variant px-5 py-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-on-surface">
                {editingRig
                  ? `Редагування персонажа «${editingRig.nameUk}»`
                  : "Конструктор персонажа"}{" "}
                (Слої · Міміка · Пози · Код-Анімації)
              </h2>
              <p className="text-xs text-on-surface-variant">
                Базові рухи виконуються готовим GSAP-кодом без витрати токенів ШІ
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
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BUILDER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => (t.id === 4 ? void handleGoToRigTab() : setTab(t.id))}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === t.id
                    ? "bg-primary text-on-primary"
                    : "bg-surface text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {t.labelUk}
              </button>
            ))}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 1 && (
            <div className="flex flex-col gap-4">
              <CreateCharacterStep1
                isEditMode={Boolean(editingRig)}
                nameUk={nameUk}
                customId={customId}
                effectiveId={effectiveId}
                rigFormat={rigFormat}
                archetype={archetype}
                ttsVoice={ttsVoice}
                slotFiles={slotFiles}
                layerDefs={layerDefs}
                layerPresets={layerPresets}
                onChangeNameUk={setNameUk}
                onChangeCustomId={setCustomId}
                onChangeRigFormat={setRigFormat}
                onChangeArchetype={setArchetype}
                onChangeTtsVoice={setTtsVoice}
                onAssignSlotFile={assignSlotFile}
                onUpdateLayer={updateLayer}
                onAddLayer={addLayer}
                onRemoveLayer={removeLayer}
                onAddLayerPreset={addLayerPreset}
                onRemoveLayerPreset={removeLayerPreset}
              />
              <LayerValidator
                report={validateCharacterRig(livePreviewRig)}
                uploadedCount={Object.keys(slotFiles).length}
              />
            </div>
          )}

          {tab === 2 && (
            <CreateCharacterMimicryTab
              previewRig={livePreviewRig}
              placement={mimicryPlacement}
              onChangePlacement={updateMimicryPlacement}
              slotFiles={slotFiles}
              proceduralFallback={proceduralFallback}
              onToggleProceduralFallback={setProceduralFallback}
              onAssignSlotFile={assignSlotFile}
            />
          )}

          {tab === 3 && (
            <CreateCharacterPosesTab
              slotFiles={slotFiles}
              onAssignSlotFile={assignSlotFile}
            />
          )}

          {tab === 4 && (
            <div className="flex flex-col gap-4">
              <ZeroTokenAnimationTester rig={activeRig} />
              <PivotEditor
                rig={activeRig}
                selectedLayerId={selectedLayerId}
                onSelectLayer={setSelectedLayerId}
                onChangeRig={(next) => setDraftRig(next)}
              />
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-outline-variant px-5 py-3">
          {tab > 1 ? (
            <button
              type="button"
              onClick={() => setTab((tab - 1) as BuilderTab)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated px-3.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-hover"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Назад
            </button>
          ) : (
            <span className="tabular-timecode text-[11px] text-on-surface-variant">
              Слотів завантажено: {Object.keys(slotFiles).length} · ID: {effectiveId}
            </span>
          )}

          {tab < 3 ? (
            <button
              type="button"
              onClick={() => setTab((tab + 1) as BuilderTab)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary"
            >
              <span>Далі</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : tab === 3 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleGoToRigTab()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
            >
              <span>{saving ? "Збірка ригу..." : "Далі: Кістки та Код-Анімації"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCharacter()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? "Збереження..."
                  : editingRig
                    ? "Зберегти зміни"
                    : "Зберегти персонажа"}
              </span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
