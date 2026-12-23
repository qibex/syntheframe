import { useEffect, useRef, useState } from "react";
import type { CharacterRig, VisemeCode } from "@syntheframe/dsl";
import gsap from "gsap";
import { Eye, Hand, MessageSquare, Wind } from "lucide-react";
import { CharacterRigSvg } from "../rig/CharacterRigSvg";

export type RigTestAnimKind = "blink" | "breathe" | "lipsync" | "wave" | null;

export interface PivotEditorCanvasProps {
  rig: CharacterRig;
  selectedLayerId: string;
  onSelectLayer: (layerId: string) => void;
  onMovePivot: (layerId: string, x: number, y: number) => void;
  onCommitPivot: () => void;
}

const LAYER_COLORS: Record<string, string> = {
  torso: "#3E90FF",
  head: "#64D2FF",
  hair: "#C084FC",
  arm_left: "#FFB340",
  arm_right: "#30D158",
  eyes: "#FACC15",
  mouth: "#FF6961",
};

const TEST_VISEMES: readonly VisemeCode[] = ["A", "D", "E", "F", "C", "H", "B", "X"];

export function PivotEditorCanvas({
  rig,
  selectedLayerId,
  onSelectLayer,
  onMovePivot,
  onCommitPivot,
}: PivotEditorCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [activeTest, setActiveTest] = useState<RigTestAnimKind>(null);
  const [testViseme, setTestViseme] = useState<VisemeCode>("X");
  const [testBlink, setTestBlink] = useState(false);

  // Зупиняємо тестову анімацію при зміні персонажа
  useEffect(() => {
    tlRef.current?.kill();
    tlRef.current = null;
    setActiveTest(null);
    setTestViseme("X");
    setTestBlink(false);
  }, [rig.id]);

  // Цикл ліпсінку для кнопки "Ліпсінк"
  useEffect(() => {
    if (activeTest !== "lipsync") {
      setTestViseme("X");
      return;
    }
    let idx = 0;
    const timer = window.setInterval(() => {
      idx = (idx + 1) % TEST_VISEMES.length;
      setTestViseme(TEST_VISEMES[idx]!);
    }, 140);
    return () => window.clearInterval(timer);
  }, [activeTest]);

  // Цикл моргання для кнопки "Моргання"
  useEffect(() => {
    if (activeTest !== "blink") {
      setTestBlink(false);
      return;
    }
    const triggerBlink = () => {
      setTestBlink(true);
      window.setTimeout(() => setTestBlink(false), 160);
    };
    triggerBlink();
    const timer = window.setInterval(triggerBlink, 1200);
    return () => window.clearInterval(timer);
  }, [activeTest]);

  // GSAP-тести дихання та маху рукою навколо реальних перетягнутих pivot-точок
  useEffect(() => {
    tlRef.current?.kill();
    tlRef.current = null;
    const svg = svgRef.current;
    if (!svg) return;

    const torso = svg.querySelector<SVGGElement>('[data-rig-layer="torso"]');
    const head = svg.querySelector<SVGGElement>('[data-rig-layer="head"]');
    const hair = svg.querySelector<SVGGElement>('[data-rig-layer="hair"]');
    const armRight = svg.querySelector<SVGGElement>('[data-rig-layer="arm_right"]');
    gsap.set([torso, head, hair, armRight], { clearProps: "transform" });

    if (activeTest === "breathe" && torso && head) {
      const tl = gsap.timeline({ repeat: -1, yoyo: true });
      tl.to(torso, { scaleY: 1.03, scaleX: 0.99, y: -3, duration: 0.9, ease: "sine.inOut" }, 0);
      tl.to(head, { y: -2, rotation: 1.5, duration: 0.9, ease: "sine.inOut" }, 0.06);
      if (hair) {
        tl.to(hair, { rotation: -4, duration: 0.9, ease: "sine.inOut" }, 0.14);
      }
      tlRef.current = tl;
    } else if (activeTest === "wave" && armRight) {
      const tl = gsap.timeline({ repeat: -1 });
      tl.to(armRight, { rotation: -125, duration: 0.35, ease: "back.out(1.6)" })
        .to(armRight, { rotation: -95, duration: 0.2, ease: "sine.inOut" })
        .to(armRight, { rotation: -130, duration: 0.2, ease: "sine.inOut" })
        .to(armRight, { rotation: 0, duration: 0.4, ease: "power2.inOut" });
      if (torso) {
        tl.to(torso, { scaleY: 1.04, scaleX: 0.97, duration: 0.2, yoyo: true, repeat: 1 }, 0);
      }
      if (hair) {
        tl.to(hair, { rotation: 10, duration: 0.3, ease: "elastic.out(1, 0.45)" }, 0.08)
          .to(hair, { rotation: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" }, 0.75);
      }
      tlRef.current = tl;
    }

    return () => {
      tlRef.current?.kill();
    };
  }, [activeTest, rig]);

  function clientToViewBox(e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * rig.viewBox.width);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * rig.viewBox.height);
    return {
      x: Math.max(8, Math.min(rig.viewBox.width - 8, x)),
      y: Math.max(8, Math.min(rig.viewBox.height - 8, y)),
    };
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* Полотно Pivot Editor */}
      <div className="relative flex aspect-[4/4.4] w-full items-center justify-center overflow-hidden rounded-2xl border border-outline-variant bg-canvas">
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              "linear-gradient(to right, #525258 1px, transparent 1px), linear-gradient(to bottom, #525258 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        <div className="relative h-full w-full max-w-[240px]">
          <CharacterRigSvg
            rig={rig}
            viseme={testViseme}
            isBlinking={testBlink}
            svgRef={svgRef}
          />

          {/* Інтерактивний шар перетягування pivot-точок суглобів */}
          <svg
            viewBox={`0 0 ${rig.viewBox.width} ${rig.viewBox.height}`}
            className="absolute inset-0 h-full w-full touch-none"
            onPointerMove={(e) => {
              if (!draggingId) return;
              const pt = clientToViewBox(e);
              onMovePivot(draggingId, pt.x, pt.y);
            }}
            onPointerUp={() => {
              if (draggingId) {
                setDraggingId(null);
                onCommitPivot();
              }
            }}
            onPointerLeave={() => {
              if (draggingId) {
                setDraggingId(null);
                onCommitPivot();
              }
            }}
          >
            {/* Лінії ієрархії parent -> child */}
            {rig.layers.map((layer) => {
              if (!layer.parent) return null;
              const parent = rig.layers.find((p) => p.id === layer.parent);
              if (!parent) return null;
              return (
                <line
                  key={`bone-${layer.id}`}
                  x1={parent.pivot.x}
                  y1={parent.pivot.y}
                  x2={layer.pivot.x}
                  y2={layer.pivot.y}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />
              );
            })}

            {/* Перетягувані маркери pivot */}
            {rig.layers.map((layer) => {
              const color = LAYER_COLORS[layer.id] ?? "#3E90FF";
              const selected = layer.id === selectedLayerId;
              return (
                <g
                  key={`pivot-${layer.id}`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                    onSelectLayer(layer.id);
                    setDraggingId(layer.id);
                  }}
                >
                  <circle
                    cx={layer.pivot.x}
                    cy={layer.pivot.y}
                    r={selected ? 9 : 6}
                    fill={selected ? `${color}38` : "rgba(10,10,12,0.7)"}
                    stroke={color}
                    strokeWidth={selected ? 2.2 : 1.5}
                  />
                  <circle cx={layer.pivot.x} cy={layer.pivot.y} r="2.2" fill={color} />
                </g>
              );
            })}
          </svg>
        </div>

        <span className="tabular-timecode pointer-events-none absolute bottom-2 left-2.5 rounded-full bg-surface-elevated/90 px-2.5 py-0.5 text-[10px] text-on-surface-variant">
          Тягніть суглоби мишкою
        </span>
      </div>

      {/* Панель «Тест анімації» */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-on-surface-variant">
          Тест анімації
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ["blink", "Моргання", Eye],
              ["breathe", "Дихання", Wind],
              ["lipsync", "Ліпсінк", MessageSquare],
              ["wave", "Мах рукою", Hand],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTest === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTest(active ? null : id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary text-on-primary"
                    : "bg-surface-elevated text-on-surface hover:bg-surface-hover"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
