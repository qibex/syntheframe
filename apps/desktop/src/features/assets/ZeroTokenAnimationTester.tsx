import { useRef, useState } from "react";
import {
  EMOTION_META_LIST,
  REQUIRED_VISEMES,
  type CharacterRig,
  type Emotion,
  type HandPose,
  type VisemeCode,
} from "@syntheframe/dsl";
import { Cpu, Play } from "lucide-react";
import { CharacterRigSvg } from "../../components/rig/CharacterRigSvg";
import { extractSpringParams } from "../../lib/dsl-to-gsap";
import {
  ZERO_TOKEN_ANIMATIONS,
  playZeroTokenPreview,
} from "../../lib/zero-token-animations";

export interface ZeroTokenAnimationTesterProps {
  rig: CharacterRig;
}

const FX_OPTIONS = [
  { id: "", label: "Без FX" },
  { id: "vape_smoke", label: "Дим" },
  { id: "sweat", label: "Крапля поту" },
  { id: "anger", label: "Злість" },
  { id: "sparkle", label: "Іскри" },
] as const;

export function ZeroTokenAnimationTester({
  rig,
}: ZeroTokenAnimationTesterProps) {
  const [emotion, setEmotion] = useState<Emotion>("calm");
  const [viseme, setViseme] = useState<VisemeCode>("X");
  const [pose, setPose] = useState<HandPose>("stand");
  const [fx, setFx] = useState<string>("");
  const [activeAnimId, setActiveAnimId] = useState<string>("idle_breath");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  function triggerCodeAnim(presetId: string) {
    setActiveAnimId(presetId);
    if (
      presetId === "point" ||
      presetId === "shrug" ||
      presetId === "facepalm" ||
      presetId === "hold_phone"
    ) {
      setPose(presetId);
    } else {
      setPose("stand");
    }

    const svg = svgRef.current;
    if (!svg) return;
    tlRef.current?.kill();
    const sp = extractSpringParams(rig);
    tlRef.current = playZeroTokenPreview(presetId, {
      rootEl: rootRef.current,
      torsoEl: svg.querySelector<SVGGElement>('[data-rig-layer="torso"]'),
      headEl: svg.querySelector<SVGGElement>('[data-rig-layer="head"]'),
      hairEl: svg.querySelector<SVGGElement>('[data-rig-layer="hair"]'),
      armLeftEl: svg.querySelector<SVGGElement>('[data-rig-layer="arm_left"]'),
      armRightEl: svg.querySelector<SVGGElement>('[data-rig-layer="arm_right"]'),
      eyesOpenEl: svg.querySelector<SVGGElement>('[data-rig-sub="eyes_open"]'),
      eyesBlinkEl: svg.querySelector<SVGGElement>('[data-rig-sub="eyes_blink"]'),
      springLagSec: sp.lagSec,
      springMaxAngle: sp.maxAngle,
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-on-surface">
          Бібліотека базових кодових анімацій
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-success-container px-2.5 py-0.5 text-[10px] font-semibold text-success">
          <Cpu className="h-3 w-3" />0 токенів ШІ · Чистий GSAP
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
        {/* Жива сцена персонажа */}
        <div className="flex h-52 items-end justify-center overflow-hidden rounded-xl border border-outline-variant bg-canvas p-2">
          <div ref={rootRef} className="h-44 w-32">
            <CharacterRigSvg
              rig={rig}
              emotion={emotion}
              viseme={viseme}
              pose={pose}
              fx={fx || undefined}
              svgRef={(el) => {
                svgRef.current = el;
              }}
              className="h-full w-full"
            />
          </div>
        </div>

        {/* Перемикачі міміки, візем, FX та 17 готових кодових рухів */}
        <div className="flex flex-col gap-2.5">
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
            <span className="mr-1 text-[10px] text-on-surface-variant">Віземи:</span>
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
            {FX_OPTIONS.map((opt) => (
              <button
                key={opt.id || "none"}
                type="button"
                onClick={() => setFx(opt.id)}
                className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                  fx === opt.id
                    ? "bg-custom-bg text-custom-fg ring-1 ring-custom-fg/40"
                    : "bg-canvas text-on-surface-variant"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid max-h-28 grid-cols-2 gap-1 overflow-y-auto pr-1 sm:grid-cols-3">
            {ZERO_TOKEN_ANIMATIONS.map((anim) => (
              <button
                key={anim.id}
                type="button"
                onClick={() => triggerCodeAnim(anim.id)}
                title={`DSL: ${anim.dslHint}`}
                className={`inline-flex items-center gap-1 truncate rounded-lg px-2 py-1 text-left text-[10px] font-medium transition-colors ${
                  activeAnimId === anim.id
                    ? "bg-primary-container text-on-primary-container ring-1 ring-primary/40"
                    : "bg-canvas text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
                }`}
              >
                <Play className="h-2.5 w-2.5 shrink-0 text-primary" />
                <span className="truncate">{anim.labelUk}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
