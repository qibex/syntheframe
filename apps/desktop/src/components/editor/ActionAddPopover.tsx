import { useState } from "react";
import type { Act, ActionDo } from "@syntheframe/dsl";
import { Sparkles } from "lucide-react";

export interface ActionAddPopoverProps {
  lineId: string;
  speakerId: string;
  renderIcon: (doType: ActionDo) => React.ReactNode;
  onAddAct: (act: Act) => void;
  onClose: () => void;
}

const QUICK_TEMPLATES: ReadonlyArray<{
  doType: Exclude<ActionDo, "custom">;
  labelUk: string;
  build: (lineId: string, who: string) => Act;
}> = [
  {
    doType: "cam",
    labelUk: "Камера: наїзд (cam: zoom_in)",
    build: (lineId, who) => ({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0,
      dur: 0.6,
      do: "cam",
      shot: "zoom_in",
      target: who,
    }),
  },
  {
    doType: "move",
    labelUk: "Рух у центр (move: center)",
    build: (lineId, who) => ({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0.1,
      dur: 0.5,
      do: "move",
      who,
      to: "center",
    }),
  },
  {
    doType: "react",
    labelUk: "Реакція: підскок (react: jump)",
    build: (lineId, who) => ({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0,
      dur: 0.45,
      do: "react",
      who,
      kind: "jump",
    }),
  },
  {
    doType: "throw",
    labelUk: "Кидок предмета (throw: toast)",
    build: (lineId, who) => ({
      id: `act_${Date.now()}`,
      at: `after:${lineId}`,
      dt: 0.05,
      dur: 0.55,
      do: "throw",
      from: who,
      to: who === "kai" ? "mira" : "kai",
      item: "toast",
      arc: 120,
    }),
  },
  {
    doType: "prop",
    labelUk: "Реквізит (prop: scanner)",
    build: (lineId, who) => ({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0,
      dur: 0.5,
      do: "prop",
      item: "scanner",
      op: "spawn",
      who,
    }),
  },
  {
    doType: "sfx",
    labelUk: "Звуковий ефект (sfx: whoosh)",
    build: (lineId) => ({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0.1,
      dur: 0.4,
      do: "sfx",
      sound: "whoosh",
      gain: 1,
    }),
  },
];

export function ActionAddPopover({
  lineId,
  speakerId,
  renderIcon,
  onAddAct,
  onClose,
}: ActionAddPopoverProps) {
  const [customMode, setCustomMode] = useState(false);
  const [presetName, setPresetName] = useState("neon_overdrive");
  const [customHint, setCustomHint] = useState("Фіолетовий спалах та легкий нахил");
  const [customFallback, setCustomFallback] = useState("react:shake");

  function handleAddCustom() {
    onAddAct({
      id: `act_${Date.now()}`,
      at: lineId,
      dt: 0.1,
      dur: 0.8,
      do: "custom",
      preset: presetName.trim() || "custom_preset",
      hint: customHint.trim() || "Кастомна дія",
      fallback: customFallback.trim() || "react:shake",
      who: speakerId,
    });
    onClose();
  }

  return (
    <div className="studio-glass absolute bottom-full left-0 z-30 mb-2 flex w-68 flex-col gap-1.5 rounded-2xl border border-outline-variant p-2.5 shadow-2xl">
      {!customMode ? (
        <>
          <span className="px-1.5 text-[11px] font-medium text-on-surface-variant">
            Додати дію DSL до репліки
          </span>
          {QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.labelUk}
              type="button"
              onClick={() => {
                onAddAct(tpl.build(lineId, speakerId));
                onClose();
              }}
              className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs text-on-surface transition-colors hover:bg-surface-hover"
            >
              {renderIcon(tpl.doType)}
              <span>{tpl.labelUk}</span>
            </button>
          ))}
          <div className="my-0.5 border-t border-outline-variant" />
          <button
            type="button"
            onClick={() => setCustomMode(true)}
            className="flex items-center gap-2 rounded-xl bg-custom-bg px-2.5 py-1.5 text-left text-xs font-medium text-custom-fg ring-1 ring-custom-fg/25 transition-opacity hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Custom-пресет (Escape Hatch)...</span>
          </button>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-custom-fg">
              <Sparkles className="h-3.5 w-3.5" /> Нова Custom-дія
            </span>
            <button
              type="button"
              onClick={() => setCustomMode(false)}
              className="text-[11px] text-on-surface-variant hover:text-on-surface"
            >
              Назад
            </button>
          </div>
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Назва пресету (preset)"
            className="select-text rounded-xl border border-outline-variant bg-canvas px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-custom-fg focus:outline-none"
          />
          <input
            type="text"
            value={customHint}
            onChange={(e) => setCustomHint(e.target.value)}
            placeholder="Підказка руху (hint)"
            className="select-text rounded-xl border border-outline-variant bg-canvas px-2.5 py-1.5 text-xs text-on-surface focus:border-custom-fg focus:outline-none"
          />
          <input
            type="text"
            value={customFallback}
            onChange={(e) => setCustomFallback(e.target.value)}
            placeholder="Fallback (напр. react:shake)"
            className="select-text rounded-xl border border-outline-variant bg-canvas px-2.5 py-1.5 font-mono text-xs text-on-surface focus:border-custom-fg focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="rounded-xl bg-custom-bg py-1.5 text-xs font-semibold text-custom-fg ring-1 ring-custom-fg/40 hover:opacity-95"
          >
            Додати Custom-дію
          </button>
        </div>
      )}
    </div>
  );
}
