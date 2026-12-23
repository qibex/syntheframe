import { useState } from "react";
import {
  DEFAULT_LAYER_PLACES,
  DEFAULT_MIMICRY_PLACEMENT,
  createBoxPlacement,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  resolveFaceSlotPlacement,
  syncMimicryPlacementToHead,
  type CharacterRig,
  type RigMimicry,
  type RigPartPlacement,
} from "@syntheframe/dsl";
import { RotateCcw, Sparkles, Wand2 } from "lucide-react";
import { PivotEditorCanvas } from "../../components/assets/PivotEditorCanvas";
import { measureImageAlphaBounds } from "../../lib/image-alpha-bounds";

export interface PivotEditorProps {
  rig: CharacterRig;
  selectedLayerId: string;
  onSelectLayer: (layerId: string) => void;
  onChangeRig: (next: CharacterRig, commit?: boolean) => void;
}

export function PivotEditor({
  rig,
  selectedLayerId,
  onSelectLayer,
  onChangeRig,
}: PivotEditorProps) {
  const [draggingCommitFlag] = useState(false);
  const [fittingHead, setFittingHead] = useState(false);
  const [fitHeadError, setFitHeadError] = useState<string | null>(null);

  const selectedLayer =
    rig.layers.find((l) => l.id === selectedLayerId) ?? rig.layers[0];
  const springLag = selectedLayer?.spring?.lagSec ?? 0.08;

  function handleMovePivot(layerId: string, x: number, y: number) {
    onChangeRig(
      {
        ...rig,
        layers: rig.layers.map((l) =>
          l.id === layerId ? { ...l, pivot: { x, y } } : l
        ),
      },
      draggingCommitFlag
    );
  }

  function handleParentChange(layerId: string, parent: string | null) {
    if (parent === layerId) return;
    onChangeRig(
      {
        ...rig,
        layers: rig.layers.map((l) =>
          l.id === layerId ? { ...l, parent } : l
        ),
      },
      false
    );
  }

  function handleSpringLagChange(lagSec: number) {
    const targetId = selectedLayer?.id ?? "hair";
    onChangeRig(
      {
        ...rig,
        layers: rig.layers.map((l) =>
          l.id === targetId
            ? {
                ...l,
                spring: {
                  stiffness: l.spring?.stiffness ?? 170,
                  damping: l.spring?.damping ?? 12,
                  mass: l.spring?.mass ?? 1,
                  maxAngle: l.spring?.maxAngle ?? 16,
                  lagSec,
                },
              }
            : l
        ),
      },
      false
    );
  }

  function handleLayerPlaceChange(layerId: string, patch: Partial<RigPartPlacement>) {
    onChangeRig(
      {
        ...rig,
        layers: rig.layers.map((l) => {
          if (l.id !== layerId) return l;
          const base = l.place ??
            DEFAULT_LAYER_PLACES[l.id] ?? {
              x: 0,
              y: 0,
              width: rig.viewBox.width,
              height: rig.viewBox.height,
            };
          return { ...l, place: { ...base, ...patch } };
        }),
      },
      false
    );
  }

  function handleResetLayerPlace(layerId: string) {
    onChangeRig(
      {
        ...rig,
        layers: rig.layers.map((l) =>
          l.id === layerId ? { ...l, place: undefined } : l
        ),
      },
      false
    );
  }

  const currentMimicry: RigMimicry = rig.mimicry ?? {
    eyesByEmotion: {},
    browsByEmotion: {},
    mouthByViseme: {},
    fxByKey: {},
    proceduralFallback: true,
    placement: createDefaultMimicryPlacement(),
  };
  const headPlacement = currentMimicry.placement;
  const headPlacementRect = resolveFaceSlotPlacement(
    headPlacement.head,
    DEFAULT_MIMICRY_PLACEMENT.head,
    rig.viewBox
  );

  function applyHeadPlacement(nextHead: typeof headPlacement.head) {
    const nextPlacement = syncMimicryPlacementToHead(
      headPlacement,
      { ...headPlacement, head: nextHead },
      rig.viewBox
    );
    onChangeRig(
      {
        ...rig,
        mimicry: { ...currentMimicry, placement: nextPlacement },
      },
      false
    );
  }

  function handleHeadPlacementChange(patch: Partial<RigPartPlacement>) {
    const next = { ...headPlacementRect, ...patch };
    applyHeadPlacement(
      createBoxPlacement(
        next.x,
        next.y,
        Math.max(2, next.width),
        Math.max(2, next.height)
      )
    );
  }

  function handleResetHeadPlacement() {
    applyHeadPlacement(createDefaultMimicryPlacement().head);
  }

  function handleStretchHeadToFullCanvas() {
    applyHeadPlacement(createFullCanvasPlacement());
  }

  async function handleAutoFitHead() {
    const headLayer = rig.layers.find(
      (l) => (l.id === "head" || l.id === "head_base") && Boolean(l.src)
    );
    const bodyLayer =
      rig.layers.find((l) => l.id === "torso" && Boolean(l.src)) ??
      rig.layers.find((l) => l.id === "legs" && Boolean(l.src)) ??
      rig.layers.find(
        (l) =>
          Boolean(l.src) &&
          !["head", "head_base", "hair", "hair_back", "hair_front"].includes(
            l.id
          ) &&
          !l.id.startsWith("eyes") &&
          !l.id.startsWith("mouth") &&
          l.id !== "brows"
      );
    if (!headLayer?.src || !bodyLayer?.src) {
      setFitHeadError("Для автопідгонки потрібні файли голови та тіла.");
      return;
    }

    setFittingHead(true);
    setFitHeadError(null);
    try {
      const [headBounds, bodyBounds] = await Promise.all([
        measureImageAlphaBounds(headLayer.src),
        measureImageAlphaBounds(bodyLayer.src),
      ]);
      if (!headBounds || !bodyBounds) {
        setFitHeadError("Не вдалося знайти непрозору область на зображеннях.");
        return;
      }

      const viewBox = rig.viewBox;
      const toViewBoxX = viewBox.width / headBounds.imageWidth;
      const toViewBoxY = viewBox.height / headBounds.imageHeight;
      const headX = headBounds.x * toViewBoxX;
      const headY = headBounds.y * toViewBoxY;
      const headW = headBounds.width * toViewBoxX;
      const headH = headBounds.height * toViewBoxY;

      const bodyToViewBoxX = viewBox.width / bodyBounds.imageWidth;
      const bodyToViewBoxY = viewBox.height / bodyBounds.imageHeight;
      const bodyX = bodyBounds.x * bodyToViewBoxX;
      const bodyY = bodyBounds.y * bodyToViewBoxY;
      const bodyW = bodyBounds.width * bodyToViewBoxX;
      const bodyH = bodyBounds.height * bodyToViewBoxY;

      const targetHeadW = Math.max(12, bodyW * 0.3);
      const scale = targetHeadW / Math.max(1, headW);
      const targetCenterX = bodyX + bodyW / 2;
      const targetBottomY = bodyY + bodyH * 0.15;

      const placeW = viewBox.width * scale;
      const placeH = viewBox.height * scale;
      const placeX = targetCenterX - (headX + headW / 2) * scale;
      const placeY = targetBottomY - (headY + headH) * scale;
      const round1 = (v: number) => Math.round(v * 10) / 10;

      applyHeadPlacement(
        createBoxPlacement(
          round1(placeX),
          round1(placeY),
          Math.max(2, round1(placeW)),
          Math.max(2, round1(placeH))
        )
      );
    } catch {
      setFitHeadError("Не вдалося проаналізувати зображення голови або тіла.");
    } finally {
      setFittingHead(false);
    }
  }

  const selectedLayerPlace =
    selectedLayer && selectedLayer.id !== "head"
      ? selectedLayer.place ??
        DEFAULT_LAYER_PLACES[selectedLayer.id] ?? {
          x: 0,
          y: 0,
          width: rig.viewBox.width,
          height: rig.viewBox.height,
        }
      : null;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_250px]">
      <PivotEditorCanvas
        rig={rig}
        selectedLayerId={selectedLayer?.id ?? ""}
        onSelectLayer={onSelectLayer}
        onMovePivot={handleMovePivot}
        onCommitPivot={() => onChangeRig(rig, false)}
      />

      <div className="flex flex-col gap-3">
        {/* Налаштування обраної кістки / шару */}
        {selectedLayer && (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-outline-variant bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-on-surface">
                {selectedLayer.labelUk}
              </span>
              <span className="tabular-timecode rounded-full bg-canvas px-2 py-0.5 text-[10px] text-on-surface-variant">
                {selectedLayer.pivot.x}, {selectedLayer.pivot.y}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-on-surface-variant">
                Батьківський шар (`parent`)
              </label>
              <select
                value={selectedLayer.parent ?? ""}
                onChange={(e) =>
                  handleParentChange(
                    selectedLayer.id,
                    e.target.value ? e.target.value : null
                  )
                }
                className="rounded-xl border border-outline-variant bg-canvas px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="">Кореневий (без parent)</option>
                {rig.layers
                  .filter((l) => l.id !== selectedLayer.id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.labelUk} ({l.id})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-on-surface-variant">
                  <Sparkles className="h-3 w-3 text-custom-fg" />
                  Інерція (spring)
                </span>
                <span className="tabular-timecode text-on-surface">
                  {springLag.toFixed(2)}с
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.3}
                step={0.01}
                value={springLag}
                onChange={(e) => handleSpringLagChange(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-canvas accent-primary"
              />
            </div>

            {selectedLayer.id === "head" ? (
              <div className="flex flex-col gap-1 rounded-lg border border-primary/30 bg-canvas p-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-on-surface-variant">
                    Рамка голови та міміки
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleAutoFitHead()}
                      disabled={fittingHead}
                      className="inline-flex items-center gap-1 rounded bg-primary-container px-1.5 py-0.5 text-[10px] font-medium text-primary hover:opacity-90 disabled:opacity-50"
                      title="Автоматично підігнати голову до тіла"
                    >
                      <Wand2 className="h-2.5 w-2.5" />
                      {fittingHead ? "Аналіз…" : "Підігнати"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetHeadPlacement}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                      title="Скинути до стандартної рамки голови"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Скинути
                    </button>
                    <button
                      type="button"
                      onClick={handleStretchHeadToFullCanvas}
                      className="rounded px-1.5 py-0.5 text-[10px] text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                      title="Розтягнути голову на все полотно"
                    >
                      full_canvas
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ["x", "X"],
                      ["y", "Y"],
                      ["width", "Ш"],
                      ["height", "В"],
                    ] as const
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className="flex flex-col gap-0.5 text-[9px] text-on-surface-variant"
                    >
                      {label}
                      <input
                        type="number"
                        step="1"
                        value={headPlacementRect[field]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val)) return;
                          handleHeadPlacementChange({
                            [field]:
                              field === "width" || field === "height"
                                ? Math.max(2, val)
                                : val,
                          });
                        }}
                        className="w-full rounded border border-outline-variant bg-surface px-1.5 py-0.5 font-mono text-[10px] text-on-surface focus:border-primary focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
                <p className="text-[9px] leading-snug text-on-surface-variant">
                  Зміна рамки масштабує очі, брови та рот разом із головою.
                  Для точного налаштування окремих рис — вкладка 2.
                </p>
                {fitHeadError && (
                  <p className="text-[9px] leading-snug text-warning">
                    {fitHeadError}
                  </p>
                )}
              </div>
            ) : (
              selectedLayerPlace && (
                <div className="flex flex-col gap-1 rounded-lg border border-outline-variant bg-canvas p-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-on-surface-variant">
                      Область зображення шару
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResetLayerPlace(selectedLayer.id)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                      title="Скинути до типової області"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Скинути
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ["x", "X"],
                        ["y", "Y"],
                        ["width", "Ш"],
                        ["height", "В"],
                      ] as const
                    ).map(([field, label]) => (
                      <label
                        key={field}
                        className="flex flex-col gap-0.5 text-[9px] text-on-surface-variant"
                      >
                        {label}
                        <input
                          type="number"
                          step="1"
                          value={selectedLayerPlace[field]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            handleLayerPlaceChange(selectedLayer.id, {
                              [field]:
                                field === "width" || field === "height"
                                  ? Math.max(2, val)
                                  : val,
                            });
                          }}
                          className="w-full rounded border border-outline-variant bg-surface px-1.5 py-0.5 font-mono text-[10px] text-on-surface focus:border-primary focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Список шарів для швидкого вибору */}
        <div className="flex max-h-56 flex-col gap-1 overflow-y-auto pr-0.5">
          {rig.layers.map((layer) => {
            const active = layer.id === selectedLayer?.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => onSelectLayer(layer.id)}
                className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                  active
                    ? "bg-surface-elevated text-on-surface ring-1 ring-primary/45"
                    : "bg-surface text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                }`}
              >
                <span className="truncate font-medium">{layer.labelUk}</span>
                <span className="tabular-timecode text-[10px] text-on-surface-variant">
                  {layer.parent ? `→ ${layer.parent}` : "root"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
