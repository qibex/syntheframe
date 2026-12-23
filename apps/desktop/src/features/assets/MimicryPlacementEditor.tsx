import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_MIMICRY_PLACEMENT,
  EMOTION_META_LIST,
  REQUIRED_VISEMES,
  createBoxPlacement,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  resolveFaceSlotPlacement,
  type CharacterRig,
  type Emotion,
  type FaceSlotPlacement,
  type HeadMimicryPlacement,
  type RigPartPlacement,
  type VisemeCode,
} from "@syntheframe/dsl";
import { Move, RotateCcw, Eye } from "lucide-react";
import { CharacterRigSvg } from "../../components/rig/CharacterRigSvg";

export interface MimicryPlacementEditorProps {
  rig: CharacterRig;
  placement: HeadMimicryPlacement;
  onChange: (next: HeadMimicryPlacement) => void;
}

type PartKey = "head" | "brows" | "eyes" | "mouth";

const PART_META: ReadonlyArray<{
  key: PartKey;
  labelUk: string;
  color: string;
}> = [
  { key: "head", labelUk: "Голова", color: "#64D2FF" },
  { key: "brows", labelUk: "Брови", color: "#C084FC" },
  { key: "eyes", labelUk: "Очі / Кліпання", color: "#FACC15" },
  { key: "mouth", labelUk: "Рот / Віземи", color: "#FF6961" },
];

interface DragState {
  part: PartKey;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  orig: RigPartPlacement;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function MimicryPlacementEditor({
  rig,
  placement,
  onChange,
}: MimicryPlacementEditorProps) {
  const [selected, setSelected] = useState<PartKey>("eyes");
  const [emotion, setEmotion] = useState<Emotion>("calm");
  const [viseme, setViseme] = useState<VisemeCode>("X");
  const [isBlinking, setIsBlinking] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const blinkTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (blinkTimerRef.current !== null) {
        window.clearTimeout(blinkTimerRef.current);
      }
    },
    []
  );

  const previewRig = useMemo<CharacterRig>(
    () => ({
      ...rig,
      mimicry: {
        eyesByEmotion: rig.mimicry?.eyesByEmotion ?? {},
        browsByEmotion: rig.mimicry?.browsByEmotion ?? {},
        blinkSrc: rig.mimicry?.blinkSrc,
        mouthByViseme: rig.mimicry?.mouthByViseme ?? {},
        fxByKey: rig.mimicry?.fxByKey ?? {},
        proceduralFallback: rig.mimicry?.proceduralFallback ?? true,
        placement,
      },
    }),
    [rig, placement]
  );

  const resolvedPlacement = useMemo<
    Record<PartKey, RigPartPlacement>
  >(
    () => ({
      head: resolveFaceSlotPlacement(
        placement.head,
        DEFAULT_MIMICRY_PLACEMENT.head,
        rig.viewBox
      ),
      brows: resolveFaceSlotPlacement(
        placement.brows,
        DEFAULT_MIMICRY_PLACEMENT.brows,
        rig.viewBox
      ),
      eyes: resolveFaceSlotPlacement(
        placement.eyes,
        DEFAULT_MIMICRY_PLACEMENT.eyes,
        rig.viewBox
      ),
      mouth: resolveFaceSlotPlacement(
        placement.mouth,
        DEFAULT_MIMICRY_PLACEMENT.mouth,
        rig.viewBox
      ),
    }),
    [placement, rig.viewBox]
  );

  const unit = Math.max(rig.viewBox.width, rig.viewBox.height) / 300;
  const labelFontSize = Math.max(9, 11 * unit);
  const handleRadius = 6 * unit;

  function triggerBlink() {
    setIsBlinking(true);
    if (blinkTimerRef.current !== null) {
      window.clearTimeout(blinkTimerRef.current);
    }
    blinkTimerRef.current = window.setTimeout(() => {
      setIsBlinking(false);
      blinkTimerRef.current = null;
    }, 170);
  }

  function eventToViewBox(
    e: React.PointerEvent
  ): { x: number; y: number } | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * rig.viewBox.width,
      y: ((e.clientY - rect.top) / rect.height) * rig.viewBox.height,
    };
  }

  function beginDrag(
    e: React.PointerEvent,
    part: PartKey,
    mode: DragState["mode"]
  ) {
    e.stopPropagation();
    e.preventDefault();
    const pt = eventToViewBox(e);
    if (!pt) return;
    setSelected(part);
    dragRef.current = {
      part,
      mode,
      startX: pt.x,
      startY: pt.y,
      orig: { ...resolvedPlacement[part] },
    };
    svgRef.current?.setPointerCapture?.(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = eventToViewBox(e);
    if (!pt) return;
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    let next: RigPartPlacement;
    if (drag.mode === "move") {
      next = {
        ...drag.orig,
        x: round1(drag.orig.x + dx),
        y: round1(drag.orig.y + dy),
      };
    } else {
      next = {
        ...drag.orig,
        width: round1(Math.max(4, drag.orig.width + dx)),
        height: round1(Math.max(4, drag.orig.height + dy)),
      };
    }
    onChange({
      ...placement,
      [drag.part]: createBoxPlacement(
        next.x,
        next.y,
        Math.max(4, next.width),
        Math.max(4, next.height)
      ),
    });
  }

  function endDrag(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    svgRef.current?.releasePointerCapture?.(e.pointerId);
  }

  function updateSelected(patch: Partial<RigPartPlacement>) {
    const current = resolvedPlacement[selected];
    const next = { ...current, ...patch };
    onChange({
      ...placement,
      [selected]: createBoxPlacement(
        next.x,
        next.y,
        Math.max(4, next.width),
        Math.max(4, next.height)
      ),
    });
  }

  function resetSelected() {
    const def = DEFAULT_MIMICRY_PLACEMENT[selected];
    const reset: FaceSlotPlacement =
      def.mode === "full_canvas"
        ? createFullCanvasPlacement()
        : createBoxPlacement(def.x, def.y, def.w, def.h);
    onChange({
      ...placement,
      [selected]: reset,
    });
  }

  function stretchSelectedToFullCanvas() {
    onChange({
      ...placement,
      [selected]: createFullCanvasPlacement(),
    });
  }

  function resetAll() {
    onChange(createDefaultMimicryPlacement());
  }

  const selectedPlace = resolvedPlacement[selected];
  const selectedColor =
    PART_META.find((m) => m.key === selected)?.color ?? "#3E90FF";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary-container/15 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-on-surface">
          Прив&apos;язка голови та міміки (у координатах viewBox{" "}
          {Math.round(rig.viewBox.width)}×{Math.round(rig.viewBox.height)})
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-on-surface-variant">
          <input
            type="checkbox"
            checked={showGuides}
            onChange={(e) => setShowGuides(e.target.checked)}
            className="h-3.5 w-3.5 accent-primary"
          />
          Показати всі рамки
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,270px)_minmax(0,1fr)]">
        {/* Живе прев'ю з перетягуванням рамок */}
        <div className="flex flex-col items-center gap-2">
          <div
            className="relative w-full overflow-hidden rounded-xl border border-outline-variant bg-canvas"
            style={{
              aspectRatio: `${rig.viewBox.width} / ${rig.viewBox.height}`,
            }}
          >
            <CharacterRigSvg
              rig={previewRig}
              emotion={emotion}
              viseme={viseme}
              isBlinking={isBlinking}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
            <svg
              ref={svgRef}
              viewBox={`0 0 ${rig.viewBox.width} ${rig.viewBox.height}`}
              className="absolute inset-0 h-full w-full touch-none"
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {PART_META.map((part) => {
                const rect = resolvedPlacement[part.key];
                const isSelected = part.key === selected;
                if (!showGuides && !isSelected) return null;
                return (
                  <g key={part.key}>
                    <rect
                      x={rect.x}
                      y={rect.y}
                      width={rect.width}
                      height={rect.height}
                      fill={`${part.color}18`}
                      stroke={part.color}
                      strokeWidth={(isSelected ? 2 : 1.2) * unit}
                      strokeDasharray={isSelected ? undefined : `${4 * unit} ${3 * unit}`}
                      pointerEvents={isSelected ? "auto" : "none"}
                      className="cursor-move"
                      onPointerDown={(e) => beginDrag(e, part.key, "move")}
                    />
                    <text
                      x={rect.x + 2 * unit}
                      y={Math.max(labelFontSize, rect.y - 2 * unit)}
                      fill={part.color}
                      fontSize={labelFontSize}
                      fontWeight={isSelected ? 700 : 500}
                      pointerEvents="none"
                    >
                      {part.labelUk}
                    </text>
                  </g>
                );
              })}

              {PART_META.map((part) => {
                const rect = resolvedPlacement[part.key];
                const isVisible = showGuides || part.key === selected;
                if (!isVisible) return null;
                return (
                  <circle
                    key={`handle-${part.key}`}
                    cx={rect.x + rect.width}
                    cy={rect.y + rect.height}
                    r={handleRadius}
                    fill={part.color}
                    stroke="#0A0A0C"
                    strokeWidth={1.5 * unit}
                    pointerEvents={part.key === selected ? "auto" : "none"}
                    className="cursor-nwse-resize"
                    onPointerDown={(e) => beginDrag(e, part.key, "resize")}
                  />
                );
              })}
            </svg>
          </div>
          <p className="flex items-center gap-1 text-center text-[10px] leading-snug text-on-surface-variant">
            <Move className="h-3 w-3 shrink-0" />
            Тягніть рамку, щоб перемістити, за кружечок — змінити розмір
          </p>
        </div>

        {/* Панель точних значень і тестів міміки */}
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {PART_META.map((part) => (
              <button
                key={part.key}
                type="button"
                onClick={() => setSelected(part.key)}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  selected === part.key
                    ? "bg-primary text-on-primary"
                    : "bg-surface text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                }`}
              >
                {part.labelUk}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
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
                className="flex flex-col gap-0.5 text-[10px] text-on-surface-variant"
              >
                {label}
                <input
                  type="number"
                  step="0.5"
                  value={selectedPlace[field]}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    updateSelected({
                      [field]:
                        field === "width" || field === "height"
                          ? Math.max(4, val)
                          : val,
                    });
                  }}
                  className="rounded-lg border border-outline-variant bg-canvas px-2 py-1 font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={resetSelected}
              className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-on-surface hover:bg-surface-hover"
              style={{ borderColor: selectedColor }}
            >
              <RotateCcw className="h-3 w-3" />
              Скинути «{PART_META.find((m) => m.key === selected)?.labelUk}»
            </button>
            <button
              type="button"
              onClick={stretchSelectedToFullCanvas}
              className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-on-surface hover:bg-surface-hover"
            >
              На все полотно (full_canvas)
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-on-surface-variant hover:bg-surface-hover hover:text-on-surface"
            >
              <RotateCcw className="h-3 w-3" />
              Скинути все
            </button>
            <span className="text-[10px] text-on-surface-variant">
              Режим «{PART_META.find((m) => m.key === selected)?.labelUk}»:{" "}
              {placement[selected].mode === "full_canvas"
                ? "full_canvas (усе полотно)"
                : "box (явні координати)"}
            </span>
          </div>

          {/* Тест емоцій / візем / моргання */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-outline-variant bg-surface/70 p-2">
            <span className="text-[10px] font-semibold text-on-surface-variant">
              Перевірка міміки в русі
            </span>
            <div className="flex flex-wrap gap-1">
              {EMOTION_META_LIST.map((em) => (
                <button
                  key={em.code}
                  type="button"
                  onClick={() => setEmotion(em.code)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    emotion === em.code
                      ? "bg-primary text-on-primary"
                      : "bg-canvas text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {em.labelUk}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 text-[10px] text-on-surface-variant">
                Віземи:
              </span>
              {REQUIRED_VISEMES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setViseme(v)}
                  className={`h-5 w-5 rounded font-mono text-[10px] font-bold ${
                    viseme === v
                      ? "bg-primary text-on-primary"
                      : "bg-canvas text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {v}
                </button>
              ))}
              <button
                type="button"
                onClick={triggerBlink}
                className="ml-1 inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-primary hover:bg-surface-hover"
              >
                <Eye className="h-3 w-3" />
                Моргання
              </button>
            </div>
          </div>

          <p className="text-[10px] leading-snug text-on-surface-variant">
            Порада: малюйте шари в одному полотні (наприклад 200×300), тоді
            встановіть рамку голови на все полотно, а очі/брови/рот — точно по
            місцях на малюнку. Рамка очей також використовується для кадру
            кліпання.
          </p>
        </div>
      </div>
    </div>
  );
}
