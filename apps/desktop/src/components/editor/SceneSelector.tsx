import { useEffect, useRef, useState } from "react";
import type { SceneDsl } from "@syntheframe/dsl";
import { ChevronDown, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { pluralizeBeatsUk } from "../../lib/timeline-mock";

export interface SceneSelectorProps {
  scenes: SceneDsl[];
  activeSceneIndex: number;
  onSelectScene: (index: number) => void;
  onAddScene: () => void;
  onEditScene?: () => void;
  onDeleteScene?: (sceneId: string) => void;
}

export function SceneSelector({
  scenes,
  activeSceneIndex,
  onSelectScene,
  onAddScene,
  onEditScene,
  onDeleteScene,
}: SceneSelectorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const current = scenes[activeSceneIndex];
  const currentTitle =
    current?.title ?? `Сцена ${String(activeSceneIndex + 1).padStart(2, "0")}`;
  const currentBeatsLabel = pluralizeBeatsUk(current?.lines.length ?? 0);

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-xl bg-surface px-3 py-1 text-xs text-on-surface ring-1 ring-white/6 transition-colors duration-150 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="tabular-timecode text-on-surface-variant">
          {currentTitle} · {currentBeatsLabel}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-on-surface-variant transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {onEditScene && (
        <button
          type="button"
          onClick={onEditScene}
          title="Налаштувати фон, камеру та акторів сцени"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-surface text-on-surface-variant ring-1 ring-white/6 transition-colors hover:bg-surface-elevated hover:text-on-surface"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <div
          role="listbox"
          className="studio-glass absolute left-0 z-30 mt-1.5 flex w-60 flex-col gap-1 rounded-2xl border border-outline-variant p-1.5 shadow-2xl"
        >
          {scenes.map((scene, idx) => {
            const title =
              scene.title ?? `Сцена ${String(idx + 1).padStart(2, "0")}`;
            const selected = idx === activeSceneIndex;
            return (
              <div
                key={scene.id}
                className="flex items-center gap-1"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onSelectScene(idx);
                    setOpen(false);
                  }}
                  className={`flex flex-1 items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? "bg-primary-container font-medium text-on-primary-container"
                      : "text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
                  }`}
                >
                  <span className="tabular-timecode truncate">
                    {title} · {pluralizeBeatsUk(scene.lines.length)}
                  </span>
                </button>
                {onDeleteScene && scenes.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Видалити сцену ${title}`}
                    title="Видалити сцену"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteScene(scene.id);
                      setOpen(false);
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="my-0.5 border-t border-outline-variant" />

          <button
            type="button"
            onClick={() => {
              onAddScene();
              setOpen(false);
            }}
            className="flex w-full items-center gap-1.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-primary transition-colors hover:bg-surface-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Нова сцена</span>
          </button>
        </div>
      )}
    </div>
  );
}
