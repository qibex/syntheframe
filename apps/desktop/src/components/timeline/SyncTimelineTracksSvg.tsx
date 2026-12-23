import { useMemo, useRef, useState } from "react";
import {
  computeDraggedActDt,
  formatActChipLabel,
  type ResolvedActTiming,
  type ResolvedTimeline,
} from "@syntheframe/dsl";
import { DraggableActKeyframeSvg } from "./DraggableActKeyframeSvg";
import { buildTimelineVisualModel } from "./timeline-preview-data";

export interface SyncTimelineTracksSvgProps {
  timeline: ResolvedTimeline;
  currentTimeSec: number;
  zoom: number;
  snapToWords: boolean;
  onSeek: (sec: number) => void;
  onUpdateActDt: (actIndex: number, nextDt: number, commit: boolean) => void;
}

const BASE_SVG_WIDTH = 1000;
const SVG_HEIGHT = 122;

function packActsIntoLanes(
  acts: ResolvedActTiming[],
  secToX: (sec: number) => number
): Array<{ ra: ResolvedActTiming; lane: number }> {
  const sorted = [...acts].sort((a, b) => a.startSec - b.startSec);
  const laneEnds: number[] = [];
  return sorted.map((ra) => {
    const startX = secToX(ra.startSec);
    const label = formatActChipLabel(ra.act);
    const pillW = Math.min(180, Math.max(44, 24 + label.length * 6.2));
    const endX = Math.max(secToX(ra.endSec), startX + pillW) + 4;
    let lane = laneEnds.findIndex((lastEnd) => startX >= lastEnd);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(endX);
    } else {
      laneEnds[lane] = endX;
    }
    return { ra, lane };
  });
}

export function SyncTimelineTracksSvg({
  timeline,
  currentTimeSec,
  zoom,
  snapToWords,
  onSeek,
  onUpdateActDt,
}: SyncTimelineTracksSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [draggingAct, setDraggingAct] = useState<{
    actIndex: number;
    lastDt: number;
  } | null>(null);
  const draggingActRef = useRef<{ actIndex: number; lastDt: number } | null>(null);

  const svgWidth = Math.round(BASE_SVG_WIDTH * zoom);
  const totalSec = Math.max(0.5, timeline.totalDurationSec);

  const model = useMemo(
    () => buildTimelineVisualModel(timeline, Math.round(88 * zoom)),
    [timeline, zoom]
  );

  const secToX = (sec: number): number =>
    Math.max(0, Math.min(svgWidth, (sec / totalSec) * svgWidth));

  function clientXToSec(clientX: number): number {
    const el = svgRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))
    );
    return ratio * totalSec;
  }

  const playheadX = secToX(currentTimeSec);
  const packedDslActs = useMemo(
    () => packActsIntoLanes(model.dslActs, secToX),
    [model.dslActs, svgWidth, totalSec]
  );
  const maxLaneCount = Math.max(
    1,
    packedDslActs.reduce((m, item) => Math.max(m, item.lane + 1), 1)
  );
  const dslTrackH = 28;
  const dslLaneH = Math.max(16, Math.floor((dslTrackH - 2) / Math.min(2, maxLaneCount)));

  return (
    <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${svgWidth} ${SVG_HEIGHT}`}
        style={{ width: `${svgWidth}px`, minWidth: "100%", height: `${SVG_HEIGHT}px` }}
        className="block cursor-pointer touch-none select-none"
        onPointerDown={(e) => {
          (e.currentTarget as SVGSVGElement).setPointerCapture?.(e.pointerId);
          setScrubbing(true);
          onSeek(clientXToSec(e.clientX));
        }}
        onPointerMove={(e) => {
          const activeDrag = draggingActRef.current;
          if (activeDrag) {
            const ra = timeline.acts[activeDrag.actIndex];
            if (!ra) return;
            const res = computeDraggedActDt({
              pointerTimeSec: clientXToSec(e.clientX),
              resolvedAct: ra,
              timeline,
              snapToWords,
            });
            draggingActRef.current = {
              actIndex: activeDrag.actIndex,
              lastDt: res.nextDt,
            };
            setDraggingAct(draggingActRef.current);
            onUpdateActDt(activeDrag.actIndex, res.nextDt, false);
            onSeek(res.snappedStartSec);
            return;
          }
          if (scrubbing) {
            onSeek(clientXToSec(e.clientX));
          }
        }}
        onPointerUp={() => {
          const activeDrag = draggingActRef.current;
          if (activeDrag) {
            onUpdateActDt(activeDrag.actIndex, activeDrag.lastDt, true);
            draggingActRef.current = null;
            setDraggingAct(null);
          }
          setScrubbing(false);
        }}
        onPointerCancel={() => {
          const activeDrag = draggingActRef.current;
          if (activeDrag) {
            onUpdateActDt(activeDrag.actIndex, activeDrag.lastDt, true);
            draggingActRef.current = null;
            setDraggingAct(null);
          }
          setScrubbing(false);
        }}
      >
        {/* Фони 4 доріжок */}
        <rect x="0" y="2" width={svgWidth} height="30" rx="6" fill="rgba(10,10,12,0.65)" />
        <rect x="0" y="35" width={svgWidth} height="28" rx="6" fill="rgba(10,10,12,0.65)" />
        <rect x="0" y="66" width={svgWidth} height="24" rx="6" fill="rgba(10,10,12,0.65)" />
        <rect x="0" y="93" width={svgWidth} height="26" rx="6" fill="rgba(10,10,12,0.65)" />

        {timeline.lines.map((line) => {
          const lx = secToX(line.startSec);
          return (
            <line
              key={`grid-${line.lineId}`}
              x1={lx}
              y1="0"
              x2={lx}
              y2={SVG_HEIGHT}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 2"
            />
          );
        })}

        {/* ДОРІЖКА 1: Озвучка (waveform + слова Whisper) */}
        {model.waveformSamples.map((bar, idx) => {
          const bx = secToX(bar.timeSec);
          const bh = Math.max(2, bar.amp * 13);
          return (
            <line
              key={`wf-${idx}`}
              x1={bx}
              y1={30 - bh}
              x2={bx}
              y2={30}
              stroke={bar.isSynced ? "#3E90FF" : "#525258"}
              strokeOpacity={bar.isSynced ? 0.55 : 0.4}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          );
        })}

        {model.words.map((w, idx) => {
          const wx = secToX(w.absStartSec);
          const ww = Math.max(2, secToX(w.absEndSec) - wx - 2);
          const isCurrent =
            currentTimeSec >= w.absStartSec && currentTimeSec <= w.absEndSec;
          const maxChars = Math.floor((ww - 8) / 5.7);
          const text =
            maxChars < 2
              ? ""
              : w.word.length > maxChars
                ? `${w.word.slice(0, Math.max(1, maxChars - 1))}…`
                : w.word;
          return (
            <g key={`word-${idx}`}>
              <title>{w.word}</title>
              <rect
                x={wx}
                y="4"
                width={ww}
                height="15"
                rx="4"
                fill={isCurrent ? "#003064" : "#1C1C22"}
                stroke={isCurrent ? "#3E90FF" : "rgba(255,255,255,0.08)"}
                strokeWidth="0.8"
              />
              {text && (
                <text
                  x={wx + 4}
                  y="14.5"
                  fill={isCurrent ? "#D6E3FF" : "#98989F"}
                  fontSize="8.8"
                  fontFamily="var(--font-mono)"
                  className="pointer-events-none"
                >
                  {text}
                </text>
              )}
            </g>
          );
        })}

        {/* ДОРІЖКА 2: Дії DSL (авто-доріжки без накладання + перетягування dt) */}
        {packedDslActs.map(({ ra, lane }) => {
          const clampedLane = lane % 2;
          return (
            <DraggableActKeyframeSvg
              key={`dsl-${ra.actIndex}`}
              ra={ra}
              trackY={35 + clampedLane * dslLaneH}
              trackH={maxLaneCount >= 2 ? dslLaneH + 2 : dslTrackH}
              svgWidth={svgWidth}
              isDragging={draggingAct?.actIndex === ra.actIndex}
              secToX={secToX}
              onStartDrag={(target) => {
                const nextDrag = { actIndex: target.actIndex, lastDt: target.dt };
                draggingActRef.current = nextDrag;
                setDraggingAct(nextDrag);
                onSeek(target.startSec);
              }}
            />
          );
        })}

        {/* ДОРІЖКА 3: Ліпсінк (смужка візем Rhubarb A–H, X) */}
        {model.visemes.map((v, idx) => {
          const vx = secToX(v.absStartSec);
          const vw = Math.max(2, secToX(v.absEndSec) - vx - 1);
          const active =
            currentTimeSec >= v.absStartSec && currentTimeSec <= v.absEndSec;
          return (
            <g key={`vis-${idx}`}>
              <title>{`Візема ${v.value}`}</title>
              <rect
                x={vx}
                y="69"
                width={vw}
                height="18"
                rx="3"
                fill={
                  active
                    ? "#003064"
                    : v.value === "X"
                      ? "rgba(28,28,34,0.45)"
                      : "#1C1C22"
                }
              />
              {vw >= 13 && (
                <text
                  x={vx + vw / 2}
                  y="81"
                  textAnchor="middle"
                  fill={
                    active
                      ? "#D6E3FF"
                      : v.value === "X"
                        ? "#525258"
                        : "#F5F5F7"
                  }
                  fontSize="9"
                  fontFamily="var(--font-mono)"
                  className="pointer-events-none"
                >
                  {v.value}
                </text>
              )}
            </g>
          );
        })}

        {/* ДОРІЖКА 4: SFX (маркери звукових ефектів) */}
        {model.sfxActs.map((ra) => (
          <DraggableActKeyframeSvg
            key={`sfx-${ra.actIndex}`}
            ra={ra}
            trackY={93}
            trackH={26}
            svgWidth={svgWidth}
            isDragging={draggingAct?.actIndex === ra.actIndex}
            secToX={secToX}
            onStartDrag={(target) => {
              const nextDrag = { actIndex: target.actIndex, lastDt: target.dt };
              draggingActRef.current = nextDrag;
              setDraggingAct(nextDrag);
              onSeek(target.startSec);
            }}
          />
        ))}

        {/* Єдиний вертикальний синій плейхед */}
        <g className="pointer-events-none">
          <line
            x1={playheadX}
            y1="0"
            x2={playheadX}
            y2={SVG_HEIGHT}
            stroke="#3E90FF"
            strokeWidth="2"
          />
          <polygon
            points={`${playheadX - 5},0 ${playheadX + 5},0 ${playheadX + 5},5 ${playheadX},9 ${playheadX - 5},5`}
            fill="#3E90FF"
          />
        </g>
      </svg>
    </div>
  );
}
