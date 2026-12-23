import {
  EMOTION_META_LIST,
  type CastEntryObject,
  type Emotion,
  type StageSlot,
} from "@syntheframe/dsl";
import { Plus, Trash2 } from "lucide-react";
import type { CharacterAssetItem } from "../../lib/assets-api";

export interface SceneCastEditorProps {
  cast: CastEntryObject[];
  characters: CharacterAssetItem[];
  onChangeCast: (next: CastEntryObject[]) => void;
}

const SLOTS: ReadonlyArray<{ id: StageSlot; label: string }> = [
  { id: "OFF_L", label: "OFF_L" },
  { id: "left", label: "L" },
  { id: "center", label: "C" },
  { id: "right", label: "R" },
  { id: "OFF_R", label: "OFF_R" },
];

export function SceneCastEditor({
  cast,
  characters,
  onChangeCast,
}: SceneCastEditorProps) {
  function addActor() {
    if (cast.length >= 4) return;
    const used = new Set(cast.map((c) => c.id));
    const candidate =
      characters.find((c) => !used.has(c.rig.id))?.rig.id ??
      characters[0]?.rig.id ??
      "kai";
    const nextSlot: StageSlot =
      cast.length === 1 ? "right" : cast.length === 2 ? "center" : "OFF_R";
    onChangeCast([
      ...cast,
      {
        id: candidate,
        slot: nextSlot,
        flip: nextSlot === "right" || nextSlot === "OFF_R",
        face: nextSlot === "right" || nextSlot === "OFF_R" ? "left" : "right",
        e: "calm",
      },
    ]);
  }

  function updateActor(idx: number, patch: Partial<CastEntryObject>) {
    onChangeCast(
      cast.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (patch.face) merged.flip = patch.face === "left";
        return merged;
      })
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-on-surface">
          Актори у сцені (`cast` · {cast.length}/4)
        </span>
        <button
          type="button"
          disabled={cast.length >= 4}
          onClick={addActor}
          className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-on-surface hover:bg-surface-hover disabled:opacity-40"
        >
          <Plus className="h-3 w-3 text-primary" />
          Додати актора
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {cast.map((actor, idx) => (
          <div
            key={`${actor.id}-${idx}`}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-outline-variant bg-surface p-2.5 text-xs"
          >
            <select
              value={actor.id}
              onChange={(e) => updateActor(idx, { id: e.target.value })}
              className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 text-xs text-on-surface"
            >
              {characters.map((c) => (
                <option key={c.rig.id} value={c.rig.id}>
                  {c.rig.nameUk}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-0.5 rounded-lg bg-canvas p-0.5">
              {SLOTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updateActor(idx, { slot: s.id })}
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                    actor.slot === s.id
                      ? "bg-primary text-on-primary font-semibold"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <select
              value={actor.e ?? "calm"}
              onChange={(e) => updateActor(idx, { e: e.target.value as Emotion })}
              className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 text-xs text-on-surface"
            >
              {EMOTION_META_LIST.map((em) => (
                <option key={em.code} value={em.code}>
                  {em.labelUk}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                updateActor(idx, { face: actor.face === "left" ? "right" : "left" })
              }
              className="rounded-lg bg-canvas px-2 py-1 text-[11px] text-on-surface-variant hover:text-on-surface"
              title="Напрямок погляду"
            >
              {actor.face === "left" ? "← Ліво" : "Право →"}
            </button>

            {cast.length > 1 && (
              <button
                type="button"
                onClick={() => onChangeCast(cast.filter((_, i) => i !== idx))}
                className="ml-auto inline-flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
