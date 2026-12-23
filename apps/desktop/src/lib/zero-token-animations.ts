import type { HandPose, MoveStyle } from "@syntheframe/dsl";
import gsap from "gsap";
import {
  addBoneChainFollow,
  addMotionDeform,
  addSpringFollow,
  addSquashAndStretch,
  animateJoint,
  resetCharacterJoints,
  type CharacterDomRefs,
} from "./gsap-primitives";

export interface ZeroTokenAnimMeta {
  id: string;
  category: "idle" | "move" | "react" | "pose";
  labelUk: string;
  dslHint: string;
}

/**
 * Вбудований каталог готових детермінованих GSAP-анімацій (0 токенів ШІ).
 * LLM передає лише одне слово в DSL, а весь рух генерує локальний код.
 */
export const ZERO_TOKEN_ANIMATIONS: readonly ZeroTokenAnimMeta[] = [
  { id: "idle_breath", category: "idle", labelUk: "Живий Idle (дихання)", dslHint: "автоматично" },
  { id: "walk", category: "move", labelUk: "Ходьба", dslHint: 'move.style: "walk"' },
  { id: "run", category: "move", labelUk: "Біг", dslHint: 'move.style: "run"' },
  { id: "sneak", category: "move", labelUk: "Крадіння", dslHint: 'move.style: "sneak"' },
  { id: "jump", category: "move", labelUk: "Стрибок по дузі", dslHint: 'move.style: "jump"' },
  { id: "fly", category: "move", labelUk: "Левітація / політ", dslHint: 'move.style: "fly"' },
  { id: "storm", category: "move", labelUk: "Важкий тупіт", dslHint: 'move.style: "storm"' },
  { id: "recoil", category: "react", labelUk: "Віддача назад", dslHint: 'react.kind: "recoil"' },
  { id: "squash", category: "react", labelUk: "Squash & Stretch", dslHint: 'react.kind: "squash"' },
  { id: "bounce", category: "react", labelUk: "Пружний підскок", dslHint: 'react.kind: "bounce"' },
  { id: "shake", category: "react", labelUk: "Тремтіння / шок", dslHint: 'react.kind: "shake"' },
  { id: "spin", category: "react", labelUk: "Оберт 360°", dslHint: 'react.kind: "spin"' },
  { id: "fall", category: "react", labelUk: "Падіння", dslHint: 'react.kind: "fall"' },
  { id: "point", category: "pose", labelUk: "Вказати рукою", dslHint: 'emote.pose: "point"' },
  { id: "shrug", category: "pose", labelUk: "Знизати плечима", dslHint: 'emote.pose: "shrug"' },
  { id: "facepalm", category: "pose", labelUk: "Фейспалм", dslHint: 'emote.pose: "facepalm"' },
  { id: "hold_phone", category: "pose", labelUk: "Скролити телефон", dslHint: 'emote.pose: "hold_phone"' },
] as const;

export function applyZeroTokenMoveStyle(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs,
  destX: number,
  style: MoveStyle | undefined,
  startSec: number,
  dur: number
): void {
  if (!char.rootEl) return;
  const d = Math.max(0.3, dur);
  const mode = style ?? "walk";

  const dir = destX >= 0 ? 1 : -1;

  if (mode === "jump") {
    addMotionDeform(tl, char, startSec, dir, d, 1.25);
    tl.to(char.rootEl, { x: destX, duration: d, ease: "power1.inOut" }, startSec)
      .to(char.rootEl, { y: -36, duration: d * 0.48, ease: "power2.out" }, startSec + 0.08)
      .to(char.rootEl, { y: 0, duration: d * 0.44, ease: "bounce.out" }, startSec + d * 0.56);
    addBoneChainFollow(tl, [char.tailEl, char.tailMidEl, char.tailTipEl], startSec, -14 * dir, d);
    addSpringFollow(tl, char, startSec, -1.2 * dir, d);
    return;
  }

  if (mode === "fly") {
    addMotionDeform(tl, char, startSec, dir, d, 0.85);
    tl.to(char.rootEl, { x: destX, y: -18, duration: d * 0.7, ease: "sine.inOut" }, startSec)
      .to(char.rootEl, { y: -10, duration: d * 0.3, yoyo: true, repeat: 1, ease: "sine.inOut" }, startSec + d * 0.7);
    animateJoint(tl, char.torsoEl, { rotation: dir * 5, duration: d * 0.4, ease: "sine.inOut" }, startSec);
    animateJoint(tl, char.torsoEl, { rotation: 0, duration: d * 0.4, ease: "sine.inOut" }, startSec + d * 0.6);
    addBoneChainFollow(tl, [char.armLeftEl, char.armLeftLowerEl, char.handLeftEl, char.fingersLeftEl], startSec, -8 * dir, d);
    addBoneChainFollow(tl, [char.armRightEl, char.armRightLowerEl, char.handRightEl, char.fingersRightEl], startSec, -8 * dir, d);
    addBoneChainFollow(tl, [char.tailEl, char.tailMidEl, char.tailTipEl], startSec, -14 * dir, d);
    addSpringFollow(tl, char, startSec, -dir, d);
    return;
  }

  const steps = mode === "run" ? 6 : mode === "storm" ? 4 : mode === "sneak" ? 3 : 4;
  const stepDur = d / (steps * 2);
  const bobY = mode === "run" ? -8 : mode === "storm" ? -10 : mode === "sneak" ? -3 : -5;
  const armSwing = mode === "run" ? 22 : mode === "sneak" ? 8 : 14;
  const legSwing = mode === "run" ? 16 : mode === "sneak" ? 8 : 12;

  addMotionDeform(tl, char, startSec, dir, d, mode === "run" || mode === "slide" ? 1.0 : 0.65);
  tl.to(
    char.rootEl,
    { x: destX, duration: d, ease: mode === "slide" ? "back.out(1.4)" : "power1.inOut" },
    startSec
  );

  if (mode !== "slide") {
    animateJoint(
      tl,
      char.torsoEl,
      { y: bobY, rotation: mode === "run" ? 4 * dir : 0, duration: stepDur, repeat: steps * 2 - 1, yoyo: true, ease: "sine.inOut" },
      startSec
    );
    if (char.legLeftEl && char.legRightEl) {
      animateJoint(tl, char.legLeftEl, { rotation: legSwing, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec);
      animateJoint(tl, char.legRightEl, { rotation: -legSwing, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec);
    }
    if (char.legLeftLowerEl && char.legRightLowerEl) {
      animateJoint(tl, char.legLeftLowerEl, { rotation: -legSwing * 0.65, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec + 0.05);
      animateJoint(tl, char.legRightLowerEl, { rotation: legSwing * 0.65, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec + 0.05);
    }
    if (char.armLeftEl && char.armRightEl) {
      animateJoint(tl, char.armLeftEl, { rotation: armSwing, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec);
      animateJoint(tl, char.armRightEl, { rotation: -armSwing, duration: stepDur * 2, repeat: steps - 1, yoyo: true, ease: "sine.inOut" }, startSec);
    }
    // Повертаємо суглоби в нейтраль по завершенню кроку
    const endSec = startSec + d;
    animateJoint(tl, char.torsoEl, { y: 0, rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.armLeftEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.legLeftEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.legRightEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.legLeftLowerEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
    animateJoint(tl, char.legRightLowerEl, { rotation: 0, duration: 0.16, ease: "power2.out" }, endSec);
  }
  addSpringFollow(tl, char, startSec, -dir, d);
}

export function applyZeroTokenReaction(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs,
  kind: string,
  startSec: number,
  dur: number
): void {
  const d = Math.max(0.35, dur);
  switch (kind) {
    case "recoil":
      if (char.rootEl) {
        tl.to(char.rootEl, { x: "-=12", duration: 0.14, ease: "power3.out" }, startSec)
          .to(char.rootEl, { x: "+=12", duration: d - 0.14, ease: "elastic.out(1, 0.5)" }, startSec + 0.14);
      }
      animateJoint(tl, char.torsoEl, { rotation: -7, duration: 0.14, ease: "power3.out" }, startSec);
      animateJoint(tl, char.torsoEl, { rotation: 0, duration: d - 0.14, ease: "elastic.out(1, 0.5)" }, startSec + 0.14);
      addSpringFollow(tl, char, startSec, 1.2, d);
      break;
    case "shake":
      if (char.rootEl) {
        tl.to(char.rootEl, { x: "-=4", duration: 0.045, repeat: 7, yoyo: true, ease: "none" }, startSec);
      }
      break;
    case "bounce":
      if (char.rootEl) {
        tl.to(char.rootEl, { y: -22, scaleY: 1.05, transformOrigin: "50% 100%", duration: 0.18, ease: "power2.out" }, startSec)
          .to(char.rootEl, { y: 0, scaleY: 1, transformOrigin: "50% 100%", duration: 0.42, ease: "bounce.out" }, startSec + 0.18);
      }
      addSpringFollow(tl, char, startSec, -1, d);
      break;
    case "spin":
      if (char.rootEl) {
        tl.to(char.rootEl, { scaleX: -1, transformOrigin: "50% 50%", duration: d * 0.45, ease: "power2.in" }, startSec)
          .to(char.rootEl, { scaleX: 1, transformOrigin: "50% 50%", duration: d * 0.55, ease: "back.out(1.5)" }, startSec + d * 0.45);
      }
      break;
    case "fall":
      if (char.rootEl) {
        tl.to(char.rootEl, { y: 24, rotation: 18, transformOrigin: "50% 100%", duration: 0.28, ease: "power3.in" }, startSec)
          .to(char.rootEl, { y: 0, rotation: 0, transformOrigin: "50% 100%", duration: 0.4, ease: "back.out(1.3)" }, startSec + d);
      }
      break;
    case "squash":
    default:
      addSquashAndStretch(tl, char, startSec, 1.1);
      addSpringFollow(tl, char, startSec, 1, d);
      break;
  }
}

export function applyZeroTokenPose(
  tl: gsap.core.Timeline,
  char: CharacterDomRefs,
  pose: HandPose | undefined,
  startSec: number,
  dur: number
): void {
  if (!pose || pose === "stand") {
    animateJoint(tl, char.armLeftEl, { rotation: 0, duration: 0.25 }, startSec);
    animateJoint(tl, char.armLeftLowerEl, { rotation: 0, duration: 0.25 }, startSec);
    animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.25 }, startSec);
    animateJoint(tl, char.armRightLowerEl, { rotation: 0, duration: 0.25 }, startSec);
    animateJoint(tl, char.headEl, { rotation: 0, y: 0, duration: 0.25 }, startSec);
    return;
  }

  const hold = Math.max(0.4, dur);
  switch (pose) {
    case "point":
      animateJoint(tl, char.armRightEl, { rotation: -26, duration: 0.2, ease: "back.out(1.5)" }, startSec);
      animateJoint(tl, char.armRightLowerEl, { rotation: -22, duration: 0.2, ease: "back.out(1.5)" }, startSec + 0.04);
      animateJoint(tl, char.handRightEl, { rotation: -12, duration: 0.2, ease: "power2.out" }, startSec + 0.08);
      animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.armRightLowerEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.handRightEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      break;
    case "shrug":
      animateJoint(tl, char.armLeftEl, { rotation: 18, duration: 0.22, ease: "back.out(1.5)" }, startSec);
      animateJoint(tl, char.armLeftLowerEl, { rotation: -18, duration: 0.22, ease: "back.out(1.5)" }, startSec + 0.04);
      animateJoint(tl, char.armRightEl, { rotation: -18, duration: 0.22, ease: "back.out(1.5)" }, startSec);
      animateJoint(tl, char.armRightLowerEl, { rotation: 18, duration: 0.22, ease: "back.out(1.5)" }, startSec + 0.04);
      animateJoint(tl, char.headEl, { rotation: 6, duration: 0.2 }, startSec);
      animateJoint(tl, char.armLeftEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.armLeftLowerEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.armRightLowerEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      animateJoint(tl, char.headEl, { rotation: 0, duration: 0.25 }, startSec + hold);
      break;
    case "facepalm":
      animateJoint(tl, char.armRightEl, { rotation: -28, duration: 0.22, ease: "power3.out" }, startSec);
      animateJoint(tl, char.armRightLowerEl, { rotation: -26, duration: 0.22, ease: "power3.out" }, startSec + 0.04);
      animateJoint(tl, char.headEl, { rotation: 8, duration: 0.22 }, startSec);
      animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.3 }, startSec + hold);
      animateJoint(tl, char.armRightLowerEl, { rotation: 0, duration: 0.3 }, startSec + hold);
      animateJoint(tl, char.headEl, { rotation: 0, duration: 0.3 }, startSec + hold);
      break;
    case "hold_phone":
      animateJoint(tl, char.armRightEl, { rotation: -20, duration: 0.22, ease: "power2.out" }, startSec);
      animateJoint(tl, char.armRightLowerEl, { rotation: -22, duration: 0.22, ease: "power2.out" }, startSec + 0.04);
      animateJoint(tl, char.headEl, { rotation: 7, duration: 0.22 }, startSec);
      animateJoint(tl, char.armRightEl, { rotation: 0, duration: 0.25 }, startSec + hold + 0.35);
      animateJoint(tl, char.armRightLowerEl, { rotation: 0, duration: 0.25 }, startSec + hold + 0.35);
      animateJoint(tl, char.headEl, { rotation: 0, duration: 0.25 }, startSec + hold + 0.35);
      break;
  }
  addSpringFollow(tl, char, startSec, 0.8, hold);
}

/** Миттєво запускає будь-яку з 17 вбудованих кодових анімацій у інспекторі (0 токенів ШІ). */
export function playZeroTokenPreview(
  presetId: string,
  char: CharacterDomRefs
): gsap.core.Timeline {
  const tl = gsap.timeline();
  resetCharacterJoints(tl, char, 0);

  if (presetId === "idle_breath") {
    animateJoint(tl, char.torsoEl, { scaleY: 1.022, duration: 0.7, yoyo: true, repeat: 3, ease: "sine.inOut" }, 0);
    animateJoint(tl, char.headEl, { rotation: 2.5, duration: 1.4, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0);
    return tl;
  }

  const moveStyles = ["walk", "run", "sneak", "jump", "fly", "storm"] as const;
  if ((moveStyles as readonly string[]).includes(presetId)) {
    applyZeroTokenMoveStyle(tl, char, 22, presetId as MoveStyle, 0, 0.75);
    applyZeroTokenMoveStyle(tl, char, 0, presetId as MoveStyle, 0.8, 0.75);
    return tl;
  }

  const poses = ["point", "shrug", "facepalm", "hold_phone"] as const;
  if ((poses as readonly string[]).includes(presetId)) {
    applyZeroTokenPose(tl, char, presetId as HandPose, 0, 0.9);
    return tl;
  }

  applyZeroTokenReaction(tl, char, presetId, 0, 0.8);
  return tl;
}
