import type {
  CharacterRig,
  ResolvedActTiming,
  ResolvedTimeline,
} from "@syntheframe/dsl";
import gsap from "gsap";
import type { CustomPresetItem } from "./assets-api";
import {
  addSpringFollow,
  addSquashAndStretch,
  animateJoint,
  applyCameraShot,
  resetCharacterJoints,
  resolveCustomPresetOrFallback,
  type CharacterDomRefs,
} from "./gsap-primitives";
import {
  applyZeroTokenMoveStyle,
  applyZeroTokenPose,
  applyZeroTokenReaction,
} from "./zero-token-animations";

export type { CharacterDomRefs } from "./gsap-primitives";
export { resolveCustomPresetOrFallback } from "./gsap-primitives";

export interface StageDomTargets {
  cameraEl: HTMLElement | null;
  projectileEl: HTMLElement | null;
  characters: Record<string, CharacterDomRefs>;
  /** Pose-to-Pose: charId → (emotion → pose) із ригу персонажа. */
  emotionPoseByChar?: Record<string, Record<string, string>>;
  /** Початкові слоти персонажів для точного відносного переміщення `move`. */
  initialSlots?: Record<string, string>;
  /** Персонажі, що левітують у повітрі (напр. голограма/демон `spark`). */
  floatingChars?: Record<string, boolean>;
}

/**
 * Обчислює безпечний 2D-фокус камери (X + Y на рівні очей спікера у верхній третині 9:16),
 * щоб при зумі обличчя НІКОЛИ не провалювалося вниз за межі кадру.
 */
function computeCameraFocus(
  targets: StageDomTargets,
  targetId: string | undefined,
  zoom: number
): { x: number; y: number } {
  if (!targetId || !targets.cameraEl) return { x: 0, y: 0 };
  const char = targets.characters[targetId];
  if (!char?.rootEl) return { x: 0, y: 0 };
  const camRect = targets.cameraEl.getBoundingClientRect();
  if (camRect.width === 0 || camRect.height === 0) return { x: 0, y: 0 };

  const eyeSourceEl = char.eyesOpenEl ?? char.headEl ?? char.rootEl;
  const eyeRect = eyeSourceEl.getBoundingClientRect();
  const rootRect = char.rootEl.getBoundingClientRect();

  const eyeCx =
    eyeRect.width > 0
      ? eyeRect.left + eyeRect.width * 0.5 - camRect.left
      : rootRect.left + rootRect.width * 0.5 - camRect.left;
  const eyeCy =
    eyeSourceEl !== char.rootEl && eyeRect.height > 0
      ? eyeRect.top + eyeRect.height * 0.5 - camRect.top
      : rootRect.top + rootRect.height * 0.22 - camRect.top;

  const s = Math.max(1, Math.min(1.48, zoom));
  const desiredScreenX = camRect.width * 0.5;
  const desiredScreenY = camRect.height * 0.37;

  // При transformOrigin: "50% 50%": м'який фокус на спікера без обрізання вух/плечей біля краю кадру
  const rawX = (desiredScreenX - camRect.width * 0.5) - (eyeCx - camRect.width * 0.5) * s * 0.42;
  const rawY = (desiredScreenY - camRect.height * 0.5) - (eyeCy - camRect.height * 0.5) * s * 0.78;

  const maxX = Math.max(0, (s - 1) * camRect.width * 0.5);
  const maxY = Math.max(0, (s - 1) * camRect.height * 0.5);
  return {
    x: Math.max(-maxX, Math.min(maxX, rawX)),
    y: Math.max(-maxY, Math.min(maxY, rawY)),
  };
}

export interface CompiledTimelineReport {
  timeline: gsap.core.Timeline;
  compiledActions: number;
  fallbacksUsed: string[];
}

const SLOT_X_OFFSET: Record<string, number> = {
  OFF_L: -165,
  L: -82,
  left: -82,
  C: 0,
  center: 0,
  R: 82,
  right: 82,
  OFF_R: 165,
};

function compileSingleAct(
  tl: gsap.core.Timeline,
  ra: ResolvedActTiming,
  targets: StageDomTargets,
  customPresets: CustomPresetItem[],
  fallbacksUsed: string[],
  camState: { focusX: number; focusY: number; zoom: number }
): void {
  const { act, startSec, durationSec } = ra;

  switch (act.do) {
    case "cam": {
      const shot = act.shot ?? act.type ?? "mid";
      const zoom = act.zoom ?? act.z;
      if (shot === "shake") {
        applyCameraShot(
          tl,
          targets.cameraEl,
          shot,
          startSec,
          durationSec,
          camState.zoom,
          camState.focusX,
          camState.focusY
        );
        break;
      }
      const effZoom =
        zoom ??
        (shot === "zoom_in"
          ? 1.18
          : shot === "close"
            ? 1.26
            : shot === "mid"
              ? 1.1
              : 1.0);
      const focus = act.target
        ? computeCameraFocus(targets, act.target, effZoom)
        : { x: 0, y: 0 };
      camState.focusX = focus.x;
      camState.focusY = focus.y;
      camState.zoom = effZoom;
      applyCameraShot(
        tl,
        targets.cameraEl,
        shot,
        startSec,
        durationSec,
        zoom,
        focus.x,
        focus.y
      );
      break;
    }

    case "move": {
      const char = targets.characters[act.who];
      if (!char?.rootEl) break;
      const startSlot = targets.initialSlots?.[act.who] ?? "center";
      const startSlotX = SLOT_X_OFFSET[startSlot] ?? 0;
      const destX = Array.isArray(act.to)
        ? act.to[0]
        : (SLOT_X_OFFSET[act.to] ?? 0) - startSlotX;
      applyZeroTokenMoveStyle(tl, char, destX, act.style, startSec, durationSec);
      break;
    }

    case "react": {
      const char = targets.characters[act.who];
      if (!char) break;
      applyZeroTokenReaction(tl, char, act.kind, startSec, durationSec);
      break;
    }

    case "throw": {
      const thrower = targets.characters[act.from];
      animateJoint(tl, thrower?.armRightEl, { rotation: -28, duration: 0.16, ease: "back.out(1.4)" }, startSec);
      animateJoint(tl, thrower?.armRightLowerEl, { rotation: -24, duration: 0.16, ease: "back.out(1.4)" }, startSec + 0.03);
      animateJoint(tl, thrower?.armRightEl, { rotation: 0, duration: 0.28, ease: "power2.out" }, startSec + 0.22);
      animateJoint(tl, thrower?.armRightLowerEl, { rotation: 0, duration: 0.28, ease: "power2.out" }, startSec + 0.25);
      addSpringFollow(tl, thrower, startSec, -1, durationSec);
      if (targets.projectileEl) {
        const arcH = Math.min(90, Math.max(36, (act.arc ?? 120) * 0.45));
        tl.set(targets.projectileEl, { opacity: 1, x: -45, y: 0, scale: 0.8, rotation: 0 }, startSec)
          .to(targets.projectileEl, { x: 48, rotation: 340, duration: durationSec, ease: "none" }, startSec)
          .to(targets.projectileEl, { y: -arcH, scale: 1.15, duration: durationSec * 0.5, ease: "power2.out" }, startSec)
          .to(targets.projectileEl, { y: 4, scale: 0.9, duration: durationSec * 0.5, ease: "power2.in" }, startSec + durationSec * 0.5)
          .to(targets.projectileEl, { opacity: 0, duration: 0.1 }, startSec + durationSec);
      }
      break;
    }

    case "prop": {
      if (targets.projectileEl) {
        tl.set(targets.projectileEl, { opacity: 1, x: 0, y: -12, scale: 0.2 }, startSec)
          .to(targets.projectileEl, { scale: 1.1, duration: 0.25, ease: "back.out(2)" }, startSec)
          .to(targets.projectileEl, { opacity: 0, duration: 0.15 }, startSec + durationSec);
      }
      break;
    }

    case "custom": {
      const resolved = resolveCustomPresetOrFallback(act, customPresets);
      const char = act.who ? targets.characters[act.who] : Object.values(targets.characters)[0];
      if (!resolved.usedFallback && resolved.presetConfig && char?.torsoEl) {
        const cfg = resolved.presetConfig;
        animateJoint(
          tl,
          char.torsoEl,
          {
            x: typeof cfg.x === "number" ? cfg.x : 0,
            y: typeof cfg.y === "number" ? cfg.y : -3,
            rotation: typeof cfg.rotation === "number" ? cfg.rotation : 3,
            duration: Math.min(0.18, durationSec * 0.3),
            repeat: typeof cfg.repeat === "number" ? Math.min(6, cfg.repeat) : 3,
            yoyo: true,
            ease: "sine.inOut",
          },
          startSec
        );
        animateJoint(
          tl,
          char.torsoEl,
          { x: 0, y: 0, rotation: 0, duration: 0.18, ease: "power2.out" },
          startSec + durationSec
        );
        addSpringFollow(tl, char, startSec, 1, durationSec);
      } else {
        fallbacksUsed.push(`${act.preset}->${resolved.fallbackSpec}`);
        if (resolved.fallbackSpec.startsWith("cam:")) {
          applyCameraShot(tl, targets.cameraEl, resolved.fallbackSpec.slice(4), startSec, durationSec);
        } else {
          addSquashAndStretch(tl, char, startSec, 1);
          addSpringFollow(tl, char, startSec, 1, durationSec);
        }
      }
      break;
    }

    case "emote": {
      const char = targets.characters[act.who];
      if (char && act.pose) {
        applyZeroTokenPose(tl, char, act.pose, startSec, durationSec);
      }
      break;
    }

    case "sfx":
      break;

    case "cutaway":
      // Сам оверлей перебивки малює HyperFramesStage2D (React від currentTimeSec,
      // детерміновано для прев'ю та рендеру); тут — лише глітч-тряска на вході.
      if (act.transition === "glitch") {
        applyCameraShot(tl, targets.cameraEl, "shake", startSec, 0.25);
      }
      break;
  }
}

export function dslToGsapTimeline(
  resolved: ResolvedTimeline,
  targets: StageDomTargets,
  customPresets: CustomPresetItem[] = []
): CompiledTimelineReport {
  const tl = gsap.timeline({ paused: true });
  const fallbacksUsed: string[] = [];

  if (targets.cameraEl) {
    tl.set(targets.cameraEl, { scale: 1, x: 0, y: 0, rotation: 0 }, 0);
  }
  if (targets.projectileEl) {
    tl.set(targets.projectileEl, { opacity: 0, x: 0, y: 0, scale: 0.8 }, 0);
  }

  // 0. Ініціалізуємо всі суглоби з точними svgOrigin на t = 0
  const busyByChar = new Map<string, Array<[number, number]>>();
  for (const ra of resolved.acts) {
    const who =
      "who" in ra.act && typeof ra.act.who === "string"
        ? ra.act.who
        : "from" in ra.act && typeof ra.act.from === "string"
          ? ra.act.from
          : null;
    if (who && ra.act.do !== "sfx" && ra.act.do !== "cam") {
      const list = busyByChar.get(who) ?? [];
      list.push([ra.startSec - 0.15, ra.endSec + 0.35]);
      busyByChar.set(who, list);
    }
  }
  const isCharBusy = (charId: string, t: number, span: number) => {
    const list = busyByChar.get(charId);
    if (!list) return false;
    return list.some(([s, e]) => t + span > s && t < e);
  };

  // 1. Базове дихання, суглобовий idle (із точним svgOrigin і без конфліктів з актами) та моргання
  const charEntries = Object.entries(targets.characters);
  charEntries.forEach(([charId, char], idx) => {
    resetCharacterJoints(tl, char, 0);

    if (char.torsoEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.2) {
        if (isCharBusy(charId, t, 2.0)) continue;
        const breathAmp = targets.floatingChars?.[charId] ? 1.012 : 1.024;
        const breathLift = targets.floatingChars?.[charId] ? -0.4 : -0.9;
        animateJoint(tl, char.torsoEl, { scaleY: breathAmp, y: breathLift, duration: 1.05, ease: "sine.inOut" }, t);
        animateJoint(tl, char.torsoEl, { scaleY: 1, y: 0, duration: 1.05, ease: "sine.inOut" }, t + 1.05);
      }
    }
    if (targets.floatingChars?.[charId] && char.torsoEl) {
      // Левітація голограми/маскота: безперервний плавний дрейф по X/Y з нахилом.
      for (let t = 0; t < resolved.totalDurationSec; t += 1.6) {
        if (isCharBusy(charId, t, 1.5)) continue;
        animateJoint(tl, char.torsoEl, { y: -5.5, x: 2.4, rotation: 2.0, duration: 0.78, ease: "sine.inOut" }, t);
        animateJoint(tl, char.torsoEl, { y: 3.5, x: -2.4, rotation: -1.8, duration: 0.78, ease: "sine.inOut" }, t + 0.78);
      }
    }
    if (char.armLeftEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.6) {
        if (isCharBusy(charId, t, 2.4)) continue;
        animateJoint(tl, char.armLeftEl, { rotation: 2.2, duration: 1.25, ease: "sine.inOut" }, t);
        animateJoint(tl, char.armLeftEl, { rotation: -1.4, duration: 1.25, ease: "sine.inOut" }, t + 1.25);
      }
    }
    if (char.armRightEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.6) {
        if (isCharBusy(charId, t, 2.4)) continue;
        animateJoint(tl, char.armRightEl, { rotation: -2.2, duration: 1.25, ease: "sine.inOut" }, t);
        animateJoint(tl, char.armRightEl, { rotation: 1.4, duration: 1.25, ease: "sine.inOut" }, t + 1.25);
      }
    }
    if (char.armLeftLowerEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.6) {
        if (isCharBusy(charId, t, 2.4)) continue;
        animateJoint(tl, char.armLeftLowerEl, { rotation: -3, duration: 1.25, ease: "sine.inOut" }, t + 0.12);
        animateJoint(tl, char.armLeftLowerEl, { rotation: 1.8, duration: 1.25, ease: "sine.inOut" }, t + 1.37);
      }
    }
    if (char.armRightLowerEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.6) {
        if (isCharBusy(charId, t, 2.4)) continue;
        animateJoint(tl, char.armRightLowerEl, { rotation: 3, duration: 1.25, ease: "sine.inOut" }, t + 0.12);
        animateJoint(tl, char.armRightLowerEl, { rotation: -1.8, duration: 1.25, ease: "sine.inOut" }, t + 1.37);
      }
    }
    if (char.tailEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 1.6) {
        if (isCharBusy(charId, t, 1.5)) continue;
        animateJoint(tl, char.tailEl, { rotation: 7, duration: 0.78, ease: "sine.inOut" }, t);
        animateJoint(tl, char.tailEl, { rotation: -5, duration: 0.78, ease: "sine.inOut" }, t + 0.78);
      }
    }
    if (char.tailMidEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 1.6) {
        if (isCharBusy(charId, t, 1.5)) continue;
        animateJoint(tl, char.tailMidEl, { rotation: 10, duration: 0.78, ease: "sine.inOut" }, t + 0.08);
        animateJoint(tl, char.tailMidEl, { rotation: -8, duration: 0.78, ease: "sine.inOut" }, t + 0.86);
      }
    }
    if (char.tailTipEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 1.6) {
        if (isCharBusy(charId, t, 1.5)) continue;
        animateJoint(tl, char.tailTipEl, { rotation: 13, duration: 0.78, ease: "sine.inOut" }, t + 0.16);
        animateJoint(tl, char.tailTipEl, { rotation: -10, duration: 0.78, ease: "sine.inOut" }, t + 0.94);
      }
    }
    if (char.fingersRightEl) {
      for (let t = 0; t < resolved.totalDurationSec; t += 2.6) {
        if (isCharBusy(charId, t, 2.4)) continue;
        animateJoint(tl, char.fingersRightEl, { rotation: 4, duration: 1.25, ease: "sine.inOut" }, t + 0.18);
        animateJoint(tl, char.fingersRightEl, { rotation: -2.5, duration: 1.25, ease: "sine.inOut" }, t + 1.43);
      }
    }
    if (char.eyesOpenEl && char.eyesBlinkEl) {
      tl.set(char.eyesOpenEl, { opacity: 1 }, 0);
      tl.set(char.eyesBlinkEl, { opacity: 0 }, 0);
      for (let b = 1.1 + idx * 0.7; b < resolved.totalDurationSec - 0.2; b += 3.2) {
        tl.set(char.eyesOpenEl, { opacity: 0 }, b)
          .set(char.eyesBlinkEl, { opacity: 1 }, b)
          .set(char.eyesOpenEl, { opacity: 1 }, b + 0.14)
          .set(char.eyesBlinkEl, { opacity: 0 }, b + 0.14);
      }
    }
  });

  // 2. Акцент мовця: м'який кивок голови навколо шиї, підйом брів та легкий жест передпліччям/кистю
  const lastPoseByChar = new Map<string, string>();
  for (const line of resolved.lines) {
    const speaker = targets.characters[line.who];
    if (!speaker) continue;
    // Pose-to-Pose: мікро Squash & Stretch при автоматичній зміні пози під емоцію.
    const poseForLine = targets.emotionPoseByChar?.[line.who]?.[line.emotion];
    if (poseForLine) {
      const prevPose = lastPoseByChar.get(line.who);
      if (prevPose && prevPose !== poseForLine) {
        addSquashAndStretch(tl, speaker, line.startSec, 0.6);
      }
      lastPoseByChar.set(line.who, poseForLine);
    }
    // Мовленнєва артикуляція тіла: серія дрібних кивків у ритмі фраз,
    // синхронна з віземами (замість однієї статичної «репліки-старту»).
    const speechPulses = Math.max(2, Math.min(9, Math.round(line.durationSec / 0.3)));
    const usableSpeechSec = Math.max(0.35, line.durationSec - 0.12);
    const speechStress =
      line.emotion === "shock" || line.emotion === "angry" || line.emotion === "manic"
        ? 1.35
        : 1.0;
    for (let p = 0; p < speechPulses; p++) {
      const at = line.startSec + 0.04 + (p * usableSpeechSec) / speechPulses;
      const step = usableSpeechSec / speechPulses;
      const dir = p % 2 === 0 ? 1 : -1;
      const amp = Math.min(4.2, 2.1 * speechStress * (p === 0 ? 1.25 : 1));
      const outDur = Math.min(0.1, step * 0.35);
      const backDur = Math.min(0.18, step * 0.55);
      animateJoint(tl, speaker.headEl, { rotation: dir * amp, y: -0.9, duration: outDur, ease: "power2.out" }, at);
      animateJoint(tl, speaker.headEl, { rotation: 0, y: 0, duration: backDur, ease: "sine.inOut" }, at + outDur);
    }
    // Акцент брів на старті репліки (підіймаються вище в емоційних фразах).
    const browLift = line.emotion === "shock" || line.emotion === "joy" ? -2.0 : -1.4;
    animateJoint(tl, speaker.browsEl, { y: browLift, duration: 0.14, ease: "power2.out" }, Math.max(0, line.startSec - 0.08));
    animateJoint(tl, speaker.browsEl, { y: 0, duration: 0.28, ease: "sine.inOut" }, line.startSec + 0.22);
    if (!isCharBusy(line.who, line.startSec, 0.7)) {
      animateJoint(tl, speaker.armRightLowerEl, { rotation: -9, duration: 0.22, ease: "back.out(1.4)" }, line.startSec);
      animateJoint(tl, speaker.armRightLowerEl, { rotation: 0, duration: 0.38, ease: "power2.out" }, line.startSec + 0.35);
      animateJoint(tl, speaker.handRightEl, { rotation: -7, duration: 0.2, ease: "power2.out" }, line.startSec + 0.06);
      animateJoint(tl, speaker.handRightEl, { rotation: 0, duration: 0.32, ease: "sine.inOut" }, line.startSec + 0.38);
    }
    // Додатковий жест-підсилення в середині довгої репліки (анти-статика).
    if (line.durationSec > 1.8) {
      const midAt = line.startSec + line.durationSec * 0.46;
      if (!isCharBusy(line.who, midAt, 0.55)) {
        animateJoint(tl, speaker.armLeftLowerEl, { rotation: 8, duration: 0.19, ease: "power2.out" }, midAt);
        animateJoint(tl, speaker.armLeftLowerEl, { rotation: 0, duration: 0.3, ease: "power2.out" }, midAt + 0.21);
        animateJoint(tl, speaker.headEl, { rotation: -1.7, duration: 0.14, ease: "sine.out" }, midAt + 0.04);
        animateJoint(tl, speaker.headEl, { rotation: 0, duration: 0.26, ease: "sine.inOut" }, midAt + 0.2);
      }
    }
    addSpringFollow(tl, speaker, line.startSec, -0.5, 0.45);
  }

  // 3. Компіляція всіх дій DSL у хронологічному порядку (ручні дії + камера Auto-Director)
  const camState = { focusX: 0, focusY: 0, zoom: 1 };
  const allActs = [...resolved.acts, ...(resolved.directedActs ?? [])].sort(
    (a, b) => a.startSec - b.startSec
  );
  for (const ra of allActs) {
    compileSingleAct(tl, ra, targets, customPresets, fallbacksUsed, camState);
  }

  return {
    timeline: tl,
    compiledActions: resolved.acts.length,
    fallbacksUsed,
  };
}

export function extractSpringParams(rig: CharacterRig): {
  lagSec: number;
  maxAngle: number;
} {
  const springLayer = rig.layers.find((l) => Boolean(l.spring));
  return {
    lagSec: springLayer?.spring?.lagSec ?? 0.08,
    maxAngle: springLayer?.spring?.maxAngle ?? 16,
  };
}
