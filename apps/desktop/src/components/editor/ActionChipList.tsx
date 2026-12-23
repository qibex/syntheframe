import { useEffect, useRef, useState } from "react";
import {
  formatActChipLabel,
  type Act,
  type ActionDo,
} from "@syntheframe/dsl";
import {
  MoveRight,
  Package,
  Plus,
  Send,
  Smile,
  Sparkles,
  Video,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { ActionAddPopover } from "./ActionAddPopover";

export interface IndexedAct {
  act: Act;
  actIndex: number;
}

export interface ActionChipListProps {
  lineId: string;
  speakerId: string;
  items: IndexedAct[];
  onAddAct: (act: Act) => void;
  onRemoveAct: (actIndex: number) => void;
}

export function renderActIcon(doType: ActionDo) {
  switch (doType) {
    case "cam":
      return <Video className="h-3 w-3 text-primary" />;
    case "move":
      return <MoveRight className="h-3 w-3 text-secondary" />;
    case "throw":
      return <Send className="h-3 w-3 text-emotion-smug" />;
    case "prop":
      return <Package className="h-3 w-3 text-emotion-shock" />;
    case "react":
      return <Zap className="h-3 w-3 text-emotion-joy" />;
    case "emote":
      return <Smile className="h-3 w-3 text-emotion-smug" />;
    case "sfx":
      return <Volume2 className="h-3 w-3 text-success" />;
    case "custom":
      return <Sparkles className="h-3 w-3 text-custom-fg" />;
  }
}

export function ActionChipList({
  lineId,
  speakerId,
  items,
  onAddAct,
  onRemoveAct,
}: ActionChipListProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  return (
    <div
      ref={rootRef}
      className="relative flex flex-wrap items-center gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      {items.map(({ act, actIndex }) => {
        const isCustom = act.do === "custom";
        return (
          <span
            key={act.id ?? `${lineId}-${actIndex}`}
            title={
              isCustom
                ? `${act.hint} (fallback: ${
                    typeof act.fallback === "string" ? act.fallback : act.fallback.do
                  })`
                : `Якір: ${act.at}, dt: ${act.dt}с, тривалість: ${act.dur}с`
            }
            className={`group inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors duration-150 ${
              isCustom
                ? "bg-custom-bg text-custom-fg ring-1 ring-custom-fg/30 hover:bg-custom-bg/85"
                : "bg-action-chip-bg text-on-action-chip hover:bg-surface-hover"
            }`}
          >
            {renderActIcon(act.do)}
            <span className="tabular-timecode">{formatActChipLabel(act)}</span>
            <button
              type="button"
              aria-label={`Видалити дію ${formatActChipLabel(act)}`}
              onClick={() => onRemoveAct(actIndex)}
              className="ml-0.5 inline-flex rounded-full p-0.5 opacity-60 transition-opacity hover:bg-black/25 hover:opacity-100"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        );
      })}

      <button
        type="button"
        aria-label="Додати DSL-дію"
        onClick={() => setMenuOpen((v) => !v)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-action-chip-bg text-on-surface-variant transition-colors duration-150 hover:bg-surface-hover hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Plus className="h-3 w-3" />
      </button>

      {menuOpen && (
        <ActionAddPopover
          lineId={lineId}
          speakerId={speakerId}
          renderIcon={renderActIcon}
          onAddAct={onAddAct}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
