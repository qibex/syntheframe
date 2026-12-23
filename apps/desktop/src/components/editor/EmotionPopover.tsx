import { useEffect, useRef, useState } from "react";
import {
  EMOTION_LABELS_UK,
  EMOTION_META_LIST,
  type Emotion,
} from "@syntheframe/dsl";
import { Check, ChevronDown } from "lucide-react";

export interface EmotionPopoverProps {
  emotion: Emotion;
  onChange: (next: Emotion) => void;
}

const EMOTION_BADGE_CLASSES: Record<Emotion, string> = {
  calm: "bg-emotion-calm-bg text-emotion-calm",
  idle: "bg-surface-elevated text-on-surface-variant",
  tired: "bg-emotion-calm-bg text-on-surface-variant",
  joy: "bg-emotion-joy-bg text-emotion-joy",
  angry: "bg-emotion-angry-bg text-emotion-angry",
  smug: "bg-emotion-smug-bg text-emotion-smug",
  shock: "bg-emotion-shock-bg text-emotion-shock",
  manic: "bg-custom-bg text-custom-fg",
  eye_roll: "bg-primary-container text-on-primary-container",
};

export function EmotionPopover({ emotion, onChange }: EmotionPopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Змінити емоцію: ${EMOTION_LABELS_UK[emotion]}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${EMOTION_BADGE_CLASSES[emotion]}`}
      >
        <span>{EMOTION_LABELS_UK[emotion]}</span>
        <ChevronDown className="h-3 w-3 opacity-75" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Вибір емоції репліки"
          className="studio-glass absolute left-0 z-30 mt-1.5 flex w-44 flex-col gap-1 rounded-2xl border border-outline-variant p-1.5 shadow-2xl"
        >
          {EMOTION_META_LIST.map((item) => {
            const isSelected = item.code === emotion;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(item.code);
                  setOpen(false);
                }}
                className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors hover:bg-surface-hover"
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <span className="font-medium text-on-surface">
                    {item.labelUk}
                  </span>
                </span>
                {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
