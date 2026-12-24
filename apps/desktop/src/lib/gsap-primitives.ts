import type { CustomAct } from "@syntheframe/dsl";
import type gsap from "gsap";
import type { CustomPresetItem } from "./assets-api";

export interface CharacterDomRefs {
  rootEl: HTMLElement | null;
  torsoEl: SVGGElement | null;
  headEl: SVGGElement | null;
  jawEl?: SVGGElement | null;
  hairEl: SVGGElement | null;
  armLeftEl: SVGGElement | null;
  armLeftLowerEl?: SVGGElement | null;
  handLeftEl?: SVGGElement | null;
  fingersLeftEl?: SVGGElement | null;
  armRightEl: SVGGElement | null;
  armRightLowerEl?: SVGGElement | null;
  handRightEl?: SVGGElement | null;
  fingersRightEl?: SVGGElement | null;
  legLeftEl?: SVGGElement | null;
  legLeftLowerEl?: SVGGElement | null;
  footLeftEl?: SVGGElement | null;
  legRightEl?: SVGGElement | null;
  legRightLowerEl?: SVGGElement | null;
  footRightEl?: SVGGElement | null;
  tailEl?: SVGGElement | null;
  tailMidEl?: SVGGElement | null;
  tailTipEl?: SVGGElement | null;
  browsEl?: SVGGElement | null;
  eyesOpenEl: SVGGElement | null;
  eyesBlinkEl: SVGGElement | null;
  springLagSec: number;
  springMaxAngle: number;
  deformSquash?: number;
  deformSkewMax?: number;
}

export function resolveCustomPresetOrFallback(
  act: CustomAct,
  customPresets: CustomPresetItem[]
): {
  usedFallback: boolean;
  presetConfig: Record<string, unknown> | null;
  fallbackSpec: string;
} {
  const match = customPresets.find(
    (p) => p.name.trim().toLowerCase() === act.preset.trim().toLowerCase()
  );
  if (match) {
    return {
      usedFallback: false,
      presetConfig: match.gsapConfig,
      fallbackSpec: match.fallback_action,
    };
  }
  const fallbackSpec =
    typeof act.fallback === "string"
      ? act.fallback
      : `${act.fallback.do}:default`;
  return {
    usedFallback: true,
    presetConfig: null,
    fallbackSpec,
  };
}

export const JOINT_ANGLE_LIMITS: Record<string, number> = {
  torso: 10,
  head: 14,
  head_base: 14,
  neck: 10,
  hair: 18,
  hair_front: 18,
  hair_back: 16,
  arm_left: 34,
  arm_right: 34,
  arm_left_upper: 34,
  arm_right_upper: 34,
  arm_left_lower: 28,
  arm_right_lower: 28,
  hand_left: 20,
  hand_right: 20,
  fingers_left: 14,
  fingers_right: 14,
  leg_left_upper: 20,
  leg_right_upper: 20,
  leg_left_lower: 18,
  leg_right_lower: 18,
  foot_left: 12,
  foot_right: 12,
  tail: 26,
  tail_base: 22,
  tail_mid: 26,
  tail_tip: 30,
};

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getJointSvgOrigin(el: SVGGElement | null | undefined): string {
  if (!el) return "100 150";
  const px = Number(el.getAttribute("data-pivot-x"));
  const py = Number(el.getAttribute("data-pivot-y"));
  if (Number.isFinite(px) && Number.isFinite(py)) {
    return `${px} ${py}`;
  }
  return "100 150";
}

export function getJointAngleLimit(el: SVGGElement | null | undefined): number {
  if (!el) return 20;
  const rigId = el.getAttribute("data-rig-id") ?? el.getAttribute("data-rig-layer") ?? "";
  return JOINT_ANGLE_LIMITS[rigId] ?? 22;
}

/**
 * Безпечна анімація суглоба: ЗАВЖДИ прив'язує `svgOrigin` до півоту кістки (`data-pivot-x/y`)
 * та обмежує кути/масштаб/зсув в анатомічних межах, щоб кінцівки ніколи не відривались і не викривлялись.
 */
export function animateJoint(
  tl: gsap.core.Timeline,
  el: SVGGElement | null | undefined,
  vars: gsap.TweenVars,
  atSec: number
): void {
  if (!el) return;
  const maxAngle = getJointAngleLimit(el);
  const rigId = el.getAttribute("data-rig-id") ?? el.getAttribute("data-rig-layer") ?? "";
  const isRootTorso = rigId === "torso";

  const safeVars: gsap.TweenVars = {
    ...vars,
    svgOrigin: getJointSvgOrigin(el),
  };

  if (typeof safeVars.rotation === "number") {
    safeVars.rotation = clampVal(safeVars.rotation, -maxAngle, maxAngle);
  }
  if (typeof safeVars.scaleX === "number") {
    safeVars.scaleX = clampVal(safeVars.scaleX, 0.92, 1.08);
  }
  if (typeof safeVars.scaleY === "number") {
    safeVars.scaleY = clampVal(safeVars.scaleY, 0.92, 1.08);
  }
  if (typeof safeVars.skewX === "number") {
    safeVars.skewX = clampVal(safeVars.skewX, -6, 6);
  }
  if (!isRootTorso) {
    if (typeof safeVars.x === "number") safeVars.x = clampVal(safeVars.x, -4, 4);
    if (typeof safeVars.y === "number") safeVars.y = clampVal(safeVars.y, -4, 4);
  }

  tl.to(el, safeVars, atSec);
}

/**
 * Скидає всі суглоби персонажа в нейтральну позу з фіксацією їхніх `svgOrigin`.
 */
export function resetCharacterJoints(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs,
  atSec = 0
): void {
  if (char.rootEl) {
    tl.set(
      char.rootEl,
      { x: 0, y: 0, scaleX: 1, scaleY: 1, skewX: 0, rotation: 0, transformOrigin: "50% 100%" },
      atSec
    );
  }
  const joints = [
    char.torsoEl,
    char.headEl,
    char.jawEl,
    char.hairEl,
    char.armLeftEl,
    char.armLeftLowerEl,
    char.handLeftEl,
    char.fingersLeftEl,
    char.armRightEl,
    char.armRightLowerEl,
    char.handRightEl,
    char.fingersRightEl,
    char.legLeftEl,
    char.legLeftLowerEl,
    char.footLeftEl,
    char.legRightEl,
    char.legRightLowerEl,
    char.footRightEl,
    char.tailEl,
    char.tailMidEl,
    char.tailTipEl,
    char.browsEl,
  ];
  for (const el of joints) {
    if (!el) continue;
    tl.set(
      el,
      {
        rotation: 0,
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        skewX: 0,
        svgOrigin: getJointSvgOrigin(el),
      },
      atSec
    );
  }
}

export function addSpringFollow(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs | undefined,
  atSec: number,
  impulseDir: number,
  dur: number
): void {
  if (!char?.hairEl) return;
  const lag = char.springLagSec;
  const angle = Math.min(18, char.springMaxAngle) * impulseDir;
  const outDur = Math.max(0.14, dur * 0.45);
  animateJoint(tl, char.hairEl, { rotation: angle, duration: outDur, ease: "power2.out" }, atSec + lag);
  animateJoint(
    tl,
    char.hairEl,
    { rotation: 0, duration: Math.max(0.28, dur * 0.65), ease: "elastic.out(1, 0.42)" },
    atSec + lag + outDur
  );
}

/**
 * Деформація при русі: застосовується до `rootEl` від рівня ніг (`transformOrigin: "50% 100%"`),
 * щоб зберігати 100% цілісність усіх суглобів без викривлення рук чи голови.
 */
export function addMotionDeform(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs | undefined,
  atSec: number,
  dirX: number,
  dur: number,
  intensity = 1
): void {
  const target = char?.rootEl;
  if (!target) return;
  const s = clampVal((char.deformSquash ?? 0.1) * 0.55 * intensity, 0, 0.08);
  const skew = clampVal((char.deformSkewMax ?? 6) * 0.45 * intensity, 0, 4.5) * (dirX >= 0 ? -1 : 1);
  if (s <= 0.004 && Math.abs(skew) < 0.4) return;

  const antDur = Math.min(0.1, dur * 0.16);
  const moveDur = Math.max(0.16, dur * 0.54);
  const settleDur = Math.max(0.14, dur * 0.3);

  tl.to(
    target,
    { scaleX: 1 + s, scaleY: 1 - s * 0.85, skewX: -skew * 0.3, transformOrigin: "50% 100%", duration: antDur, ease: "power2.in" },
    atSec
  )
    .to(
      target,
      { scaleX: 1 - s * 0.65, scaleY: 1 + s * 0.75, skewX: skew, transformOrigin: "50% 100%", duration: moveDur, ease: "power1.inOut" },
      atSec + antDur
    )
    .to(
      target,
      { scaleX: 1 + s * 0.35, scaleY: 1 - s * 0.35, skewX: -skew * 0.2, transformOrigin: "50% 100%", duration: settleDur * 0.5, ease: "power2.out" },
      atSec + antDur + moveDur
    )
    .to(
      target,
      { scaleX: 1, scaleY: 1, skewX: 0, transformOrigin: "50% 100%", duration: settleDur * 0.5, ease: "elastic.out(1, 0.6)" },
      atSec + antDur + moveDur + settleDur * 0.5
    );
}

/**
 * Каскадне відставання (follow-through) по ланцюжку кісток із точним `svgOrigin` та клампінгом кутів.
 */
export function addBoneChainFollow(
  tl: gsap.core.Timeline,
  chain: Array<SVGGElement | null | undefined>,
  atSec: number,
  baseAngle: number,
  dur: number,
  lagStepSec = 0.045
): void {
  chain.forEach((el, idx) => {
    if (!el) return;
    const lag = idx * lagStepSec;
    const angle = baseAngle * (1 + idx * 0.2);
    const outDur = Math.max(0.14, dur * 0.45);
    animateJoint(tl, el, { rotation: angle, duration: outDur, ease: "power2.out" }, atSec + lag);
    animateJoint(
      tl,
      el,
      { rotation: 0, duration: Math.max(0.18, dur * 0.55), ease: "elastic.out(1, 0.55)" },
      atSec + lag + outDur
    );
  });
}

export function addSquashAndStretch(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs | undefined,
  atSec: number,
  intensity = 1
): void {
  const target = char?.rootEl;
  if (!target) return;
  const s = clampVal(0.06 * intensity, 0, 0.09);
  tl.to(
    target,
    { scaleX: 1 + s, scaleY: 1 - s, transformOrigin: "50% 100%", duration: 0.1, ease: "power2.in" },
    atSec
  )
    .to(
      target,
      { scaleX: 1 - s * 0.7, scaleY: 1 + s * 0.85, transformOrigin: "50% 100%", duration: 0.15, ease: "power2.out" },
      atSec + 0.1
    )
    .to(
      target,
      { scaleX: 1, scaleY: 1, transformOrigin: "50% 100%", duration: 0.24, ease: "elastic.out(1, 0.55)" },
      atSec + 0.25
    );
}

export function clampCameraPan(
  panX: number,
  panY: number,
  scale: number,
  stageW = 360,
  stageH = 640
): { x: number; y: number; scale: number } {
  const safeScale = clampVal(scale, 1.0, 1.48);
  const maxX = Math.max(0, (safeScale - 1) * stageW * 0.5);
  const maxY = Math.max(0, (safeScale - 1) * stageH * 0.5);
  return {
    scale: safeScale,
    x: clampVal(panX, -maxX, maxX),
    y: clampVal(panY, -maxY, maxY),
  };
}

export function applyCameraShot(
  tl: gsap.core.Timeline,
  cameraEl: HTMLElement | null,
  shot: string,
  startSec: number,
  dur: number,
  zoom?: number,
  /** Зсув камери до спікера (px у координатах сцени), рахує компілятор за DOM. */
  focusX = 0,
  focusY = 0
): void {
  if (!cameraEl) return;
  const rect = cameraEl.getBoundingClientRect();
  const stageW = rect.width > 0 ? rect.width : 360;
  const stageH = rect.height > 0 ? rect.height : 640;

  if (shot === "shake") {
    const shakeScale = Math.max(1.04, zoom ?? 1.06);
    const base = clampCameraPan(focusX, focusY, shakeScale, stageW, stageH);
    const jx = Math.max(3, Math.min(6, stageW * 0.014));
    const jy = Math.max(1.5, Math.min(3, stageH * 0.004));
    tl.to(
      cameraEl,
      { scale: shakeScale, x: base.x, y: base.y, rotation: 0, duration: 0.04, ease: "power2.out" },
      startSec
    )
      .to(cameraEl, { x: base.x - jx, y: base.y - jy, rotation: -0.75, duration: 0.05, ease: "none" }, startSec + 0.04)
      .to(cameraEl, { x: base.x + jx, y: base.y + jy, rotation: 0.75, duration: 0.055, ease: "none" }, startSec + 0.09)
      .to(cameraEl, { x: base.x - jx * 0.65, y: base.y + jy * 0.4, rotation: -0.45, duration: 0.055, ease: "none" }, startSec + 0.145)
      .to(cameraEl, { x: base.x, y: base.y, rotation: 0, duration: 0.12, ease: "power3.out" }, startSec + 0.2);
    return;
  }

  const rawScale =
    zoom ??
    (shot === "zoom_in"
      ? 1.18
      : shot === "close"
        ? 1.26
        : shot === "mid"
          ? 1.1
          : shot === "zoom_out"
            ? 1.0
            : 1.0);

  const clamped = clampCameraPan(
    (shot === "pan" ? -14 : 0) + focusX,
    focusY,
    rawScale,
    stageW,
    stageH
  );

  if (shot === "cut") {
    tl.set(
      cameraEl,
      { scale: clamped.scale, x: clamped.x, y: clamped.y, rotation: 0 },
      startSec
    );
    return;
  }

  if (shot === "reset") {
    tl.to(
      cameraEl,
      { scale: 1, x: 0, y: 0, rotation: 0, duration: Math.max(0.25, Math.min(0.6, dur)), ease: "power3.out" },
      startSec
    );
    return;
  }

  // Живий "punch-in": швидкий старт з легким overshoot-ом і м'якою посадкою.
  if (shot === "zoom_in" || shot === "close") {
    const punchDur = Math.max(0.16, Math.min(0.42, dur));
    const overshoot = clampVal(rawScale * 1.045, 1.0, 1.48);
    const outDur = punchDur * 0.46;
    const settleDur = Math.max(0.08, punchDur - outDur);
    const kick = (focusX >= 0 ? -1 : 1) * 0.55;
    tl.to(
      cameraEl,
      { scale: overshoot, x: clamped.x, y: clamped.y, rotation: kick, duration: outDur, ease: "power3.out" },
      startSec
    ).to(
      cameraEl,
      { scale: clamped.scale, x: clamped.x, y: clamped.y, rotation: 0, duration: settleDur, ease: "power2.out" },
      startSec + outDur
    );
    return;
  }

  if (shot === "whip") {
    const whipDur = Math.max(0.14, Math.min(0.26, dur));
    const outDur = whipDur * 0.55;
    const kick = (focusX >= 0 ? 1 : -1) * 1.5;
    tl.to(
      cameraEl,
      { scale: clamped.scale, x: clamped.x, y: clamped.y, rotation: kick, duration: outDur, ease: "power4.out" },
      startSec
    ).to(
      cameraEl,
      { rotation: 0, duration: Math.max(0.12, whipDur - outDur), ease: "power3.out" },
      startSec + outDur
    );
    return;
  }

  const tweenDur = shot === "zoom_out" ? Math.max(0.28, dur) : Math.max(0.25, dur);
  const ease =
    shot === "pan" || shot === "zoom"
      ? "sine.inOut"
      : shot === "zoom_out"
        ? "power3.out"
        : shot === "wide" || shot === "mid"
          ? "power3.out"
          : "power2.out";

  tl.to(
    cameraEl,
    {
      scale: clamped.scale,
      x: clamped.x,
      y: clamped.y,
      rotation: 0,
      duration: tweenDur,
      ease,
    },
    startSec
  );
}
