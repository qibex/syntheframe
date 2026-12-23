import {
  REQUIRED_VISEMES,
  validateCharacterRig,
  type CharacterRig,
} from "@syntheframe/dsl";
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  Wrench,
} from "lucide-react";
import { ZeroTokenAnimationTester } from "../../features/assets/ZeroTokenAnimationTester";
import { PivotEditorCanvas } from "./PivotEditorCanvas";

export interface RigInspectorPanelProps {
  rig: CharacterRig;
  selectedLayerId: string;
  onSelectLayer: (layerId: string) => void;
  onUpdateRig: (next: CharacterRig, commit?: boolean) => void;
  onResetPivots: () => void;
}

export function RigInspectorPanel({
  rig,
  selectedLayerId,
  onSelectLayer,
  onUpdateRig,
  onResetPivots,
}: RigInspectorPanelProps) {
  const report = validateCharacterRig(rig);

  function handleMovePivot(layerId: string, x: number, y: number) {
    const next: CharacterRig = {
      ...rig,
      layers: rig.layers.map((l) =>
        l.id === layerId ? { ...l, pivot: { x, y } } : l
      ),
    };
    onUpdateRig(next, false);
  }

  function handleAutoRepairRig() {
    const next: CharacterRig = {
      ...rig,
      hasEyesBlink: true,
      mouthVisemes: [...REQUIRED_VISEMES],
      layers: rig.layers.map((l) => {
        if (l.id === "eyes" && l.spritesheet) {
          return {
            ...l,
            spritesheet: {
              ...l.spritesheet,
              frames: {
                ...l.spritesheet.frames,
                eyes_blink: { col: 1, row: 0 },
              },
            },
          };
        }
        if (l.id === "mouth" && l.spritesheet) {
          const allFrames: Record<string, { col: number; row: number }> = {};
          REQUIRED_VISEMES.forEach((v, i) => {
            allFrames[`mouth_${v}`] = { col: i, row: 0 };
          });
          return {
            ...l,
            spritesheet: { ...l.spritesheet, frames: allFrames },
          };
        }
        return l;
      }),
    };
    onUpdateRig(next, true);
  }

  return (
    <aside
      aria-label="Інспектор рігу та Pivot Editor"
      className="flex min-h-0 flex-col gap-4 overflow-y-auto border-l border-outline-variant bg-canvas p-4"
    >
      {/* Заголовок інспектора */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-semibold text-on-surface">
            {rig.nameUk} — Pivot Editor
          </h2>
          <span className="tabular-timecode text-[11px] text-on-surface-variant">
            {rig.fileName} · {rig.format.toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          onClick={onResetPivots}
          title="Скинути точки обертання до стандартних"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Валідатор шарів персонажа */}
      <div
        className={`rounded-2xl border p-3 text-xs ${
          report.valid
            ? "border-success/25 bg-success-container/35"
            : "border-warning/35 bg-warning-container/40"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            {report.valid ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span className="text-on-success-container">Риг валідний</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-warning" />
                <span className="text-warning">Не вистачає шарів</span>
              </>
            )}
          </span>
          {!report.valid && (
            <button
              type="button"
              onClick={handleAutoRepairRig}
              className="inline-flex items-center gap-1 rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-medium text-warning ring-1 ring-warning/35 hover:opacity-90"
            >
              <Wrench className="h-3 w-3" />
              Додати
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            ["head", report.hasHead],
            ["mouth_A..X", report.hasMouthAll],
            ["eyes_blink", report.hasEyesBlink],
          ].map(([label, ok]) => (
            <span
              key={String(label)}
              className={`tabular-timecode rounded-full px-2 py-0.5 text-[11px] ${
                ok
                  ? "bg-success-container text-on-success-container"
                  : "bg-error-container text-error"
              }`}
            >
              {ok ? "✓" : "✕"} {label}
            </span>
          ))}
        </div>
      </div>

      {/* Візуальний редактор точок обертання */}
      <PivotEditorCanvas
        rig={rig}
        selectedLayerId={selectedLayerId}
        onSelectLayer={onSelectLayer}
        onMovePivot={handleMovePivot}
        onCommitPivot={() => onUpdateRig(rig, true)}
      />

      {/* Готові кодові анімації (0 токенів ШІ) + тест міміки та поз */}
      <ZeroTokenAnimationTester rig={rig} />

      {/* Ієрархічне дерево шарів rig.json */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-on-surface">
          Дерево шарів (`rig.json`)
        </span>
        <div className="flex flex-col gap-1">
          {rig.layers.map((layer) => {
            const selected = layer.id === selectedLayerId;
            const depth =
              layer.parent === null ? 0 : layer.parent === "torso" ? 1 : 2;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => onSelectLayer(layer.id)}
                style={{ paddingLeft: `${10 + depth * 14}px` }}
                className={`flex items-center justify-between rounded-xl py-1.5 pr-2.5 text-left text-xs transition-colors ${
                  selected
                    ? "bg-surface-elevated text-on-surface ring-1 ring-primary/45"
                    : "bg-surface text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span className="truncate font-medium">{layer.labelUk}</span>
                  {layer.spring && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-custom-bg px-1.5 py-0.5 text-[10px] text-custom-fg">
                      <Sparkles className="h-2.5 w-2.5" />
                      spring
                    </span>
                  )}
                </span>
                <span className="tabular-timecode shrink-0 text-[10px] text-on-surface-variant">
                  {layer.pivot.x},{layer.pivot.y}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
