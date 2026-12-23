import { formatActChipLabel, type ResolvedActTiming } from "@syntheframe/dsl";
import { formatTimecode } from "../../lib/timeline-mock";
import { getActTrackStyle } from "./timeline-preview-data";

export interface DraggableActKeyframeSvgProps {
  ra: ResolvedActTiming;
  trackY: number;
  trackH: number;
  svgWidth: number;
  isDragging: boolean;
  secToX: (sec: number) => number;
  onStartDrag: (ra: ResolvedActTiming) => void;
}

export function DraggableActKeyframeSvg({
  ra,
  trackY,
  trackH,
  svgWidth,
  isDragging,
  secToX,
  onStartDrag,
}: DraggableActKeyframeSvgProps) {
  const style = getActTrackStyle(ra.act.do);
  const x = secToX(ra.startSec);
  const rawW = secToX(ra.endSec) - x;
  const label = formatActChipLabel(ra.act);
  const idealW = Math.min(180, Math.max(44, 24 + label.length * 6.2));
  const w = Math.min(Math.max(44, rawW > 44 ? rawW : idealW), Math.max(44, svgWidth - x - 2));
  const cy = trackY + trackH / 2;
  const clipId = `act-clip-${ra.actIndex}`;
  const pillH = Math.max(16, trackH - 4);
  const maxChars = Math.max(0, Math.floor((w - 22) / 6.1));
  const displayLabel =
    maxChars <= 0
      ? ""
      : label.length > maxChars
        ? `${label.slice(0, Math.max(1, maxChars - 1))}…`
        : label;

  return (
    <g
      className="cursor-ew-resize"
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
        onStartDrag(ra);
      }}
    >
      <title>{`${formatTimecode(ra.startSec)} · ${label}`}</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={trackY + 2} width={w} height={pillH} rx={8} />
        </clipPath>
      </defs>

      <rect
        x={x}
        y={trackY + 2}
        width={w}
        height={pillH}
        rx={8}
        fill={style.bgFill}
        stroke={style.stroke}
        strokeWidth={isDragging ? 1.8 : 1}
        strokeOpacity={isDragging ? 1 : 0.72}
      />

      {/* Кольоровий ромбик кейфрейму ◆ */}
      <polygon
        points={`${x + 9},${cy - 4.2} ${x + 13.2},${cy} ${x + 9},${cy + 4.2} ${x + 4.8},${cy}`}
        fill={style.diamond}
      />

      {displayLabel && (
        <text
          x={x + 17}
          y={cy + 3.2}
          fill={style.text}
          fontSize="9.5"
          fontFamily="var(--font-mono)"
          clipPath={`url(#${clipId})`}
          className="pointer-events-none select-none"
        >
          {displayLabel}
        </text>
      )}

      {isDragging && (
        <g
          transform={`translate(${Math.min(svgWidth - 115, Math.max(4, x))}, ${Math.max(2, trackY - 17)})`}
        >
          <rect
            width="108"
            height="15"
            rx="5"
            fill="#1C1C22"
            stroke={style.stroke}
            strokeWidth="1"
          />
          <text
            x="6"
            y="11"
            fill="#F5F5F7"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {formatTimecode(ra.startSec)} · dt:
            {ra.dt >= 0 ? `+${ra.dt.toFixed(2)}` : ra.dt.toFixed(2)}с
          </text>
        </g>
      )}
    </g>
  );
}
