import { useEffect, useRef } from "react";
import {
  DEFAULT_EMOTION_TO_POSE,
  getDefaultRigById,
  normalizeCastEntry,
  resolvePoseForEmotion,
  resolveSceneFraming,
  type CharacterRig,
  type Framing,
  type Line,
  type ResolvedTimeline,
  type SceneAtmosphere,
  type SceneDsl,
  type SceneForeground,
  type SceneLighting,
  type StageSlot,
  type VisemeCode,
} from "@syntheframe/dsl";
import type { CustomPresetItem, SimpleAssetItem } from "../../lib/assets-api";
import {
  dslToGsapTimeline,
  extractSpringParams,
  type CharacterDomRefs,
} from "../../lib/dsl-to-gsap";
import { findActiveVisemeAt, STUDIO_FPS } from "../../lib/timeline-mock";
import { CharacterRigSvg } from "../rig/CharacterRigSvg";

export interface HyperFramesStage2DProps {
  scene: SceneDsl;
  resolvedTimeline: ResolvedTimeline;
  activeLine?: Line;
  currentTimeSec: number;
  isPlaying: boolean;
  rigsById: Record<string, CharacterRig>;
  customPresets: CustomPresetItem[];
  backgrounds?: SimpleAssetItem[];
  /** Детермінований режим покадрового рендеру (вимикає CSS-переходи) */
  deterministic?: boolean;
  /** Відображати поверх персонажів інтерактивний скелет кісток (тільки для прев'ю) */
  showBones?: boolean;
}

const BG_GRADIENTS: Record<string, string> = {
  lab_workbench: "from-[#0E1824] via-[#0B121B] to-[#08090D]",
  lab_kitchen_night: "from-[#0F1B22] via-[#0C1318] to-[#07090C]",
  rooftop_dawn: "from-[#14202C] via-[#0E1620] to-[#080B10]",
  rainy_balcony: "from-[#121D28] via-[#0D141D] to-[#080A0E]",
};

/**
 * Кінематографічне кадрування 9:16 (за правилом третин: очі на ~34–42% від верху):
 * - `medium` (дефолт діалогів): насичений план по стегна/пояс, персонажі заповнюють кадр пліч-о-пліч;
 * - `wide`: повний зріст із підлогою та інтер'єром;
 * - `closeup`: драматичний крупний план по груди/плечі.
 */
const FRAMING_SPECS: Record<
  Framing,
  {
    humanWidthPct: number;
    humanBottomPct: number;
    mascotScale: number;
    mascotLiftPct: number;
    slotCenterPct: Record<StageSlot, number>;
  }
> = {
  wide: {
    humanWidthPct: 80,
    humanBottomPct: 4,
    mascotScale: 0.64,
    mascotLiftPct: 24,
    slotCenterPct: {
      OFF_L: -18,
      left: 27,
      center: 50,
      right: 73,
      OFF_R: 118,
    },
  },
  medium: {
    humanWidthPct: 102,
    humanBottomPct: -18,
    mascotScale: 0.63,
    mascotLiftPct: 44,
    slotCenterPct: {
      OFF_L: -20,
      left: 30,
      center: 50,
      right: 71,
      OFF_R: 120,
    },
  },
  closeup: {
    humanWidthPct: 146,
    humanBottomPct: -48,
    mascotScale: 0.64,
    mascotLiftPct: 62,
    slotCenterPct: {
      OFF_L: -24,
      left: 30,
      center: 50,
      right: 70,
      OFF_R: 124,
    },
  },
};

const BG_ALIASES: Record<string, readonly string[]> = {
  lab_workbench: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night", "cyber_desk", "room_night_3am"],
  room_night_3am: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night"],
  cyber_desk: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night"],
  lab_kitchen_night: ["bg_lab_kitchen_night", "bg_lab_kitchen", "lab_kitchen_night", "lab_kitchen"],
  lab_kitchen: ["bg_lab_kitchen_night", "bg_lab_kitchen", "lab_kitchen_night", "lab_kitchen"],
  rooftop_dawn: ["bg_rooftop_dawn", "bg_rainy_balcony", "rooftop_dawn", "rainy_balcony_night", "rainy_balcony"],
  rainy_balcony: ["bg_rainy_balcony", "bg_rooftop_dawn", "rainy_balcony_night", "rainy_balcony"],
};

function normalizeMediaUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/api/") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("workspace/assets/")) {
    return `/api/media/${trimmed.slice("workspace/".length)}`;
  }
  if (trimmed.startsWith("assets/")) {
    return `/api/media/${trimmed}`;
  }
  return undefined;
}

function findMatchingBackground(
  sceneBg: string,
  backgrounds?: SimpleAssetItem[]
): SimpleAssetItem | undefined {
  if (!backgrounds || backgrounds.length === 0) return undefined;
  const key = sceneBg.trim().toLowerCase();
  const candidates = new Set<string>([
    key,
    `bg_${key}`,
    key.replace(/^bg_/, ""),
    ...(BG_ALIASES[key] ?? []),
    ...(BG_ALIASES[key.replace(/^bg_/, "")] ?? []),
  ]);
  for (const bg of backgrounds) {
    const bid = bg.id.trim().toLowerCase();
    const stem = bid.replace(/^bg_/, "");
    if (candidates.has(bid) || candidates.has(stem)) {
      return bg;
    }
  }
  return undefined;
}

function isFloatingCompactCharacter(rig: CharacterRig): boolean {
  if (rig.id === "spark" || rig.id === "pip") return true;
  const eyesLayer = rig.layers.find((l) => l.id === "eyes");
  const headLayer = rig.layers.find((l) => l.id === "head_base" || l.id === "head");
  const eyeY = eyesLayer?.pivot.y ?? headLayer?.pivot.y ?? 55;
  return eyeY > 98;
}

function inferSceneDefaults(scene: SceneDsl): {
  atmosphere: SceneAtmosphere;
  lighting: SceneLighting;
  foreground: SceneForeground;
} {
  const bgKey = scene.bg.toLowerCase();
  if (bgKey.includes("balcony") || bgKey.includes("rooftop") || bgKey.includes("rain")) {
    return {
      atmosphere: scene.atmosphere ?? "rain",
      lighting: scene.lighting ?? "noir_split",
      foreground: scene.foreground ?? "balcony_railing",
    };
  }
  if (bgKey.includes("kitchen")) {
    return {
      atmosphere: scene.atmosphere ?? "neon_dust",
      lighting: scene.lighting ?? "cyan_rim",
      foreground: scene.foreground ?? "kitchen_counter",
    };
  }
  if (bgKey.includes("workbench") || bgKey.includes("desk") || bgKey.includes("room")) {
    return {
      atmosphere: scene.atmosphere ?? "screen_glow",
      lighting: scene.lighting ?? "cyan_rim",
      foreground: scene.foreground ?? "desk_monitors",
    };
  }
  return {
    atmosphere: scene.atmosphere ?? "neon_dust",
    lighting: scene.lighting ?? "cyan_rim",
    foreground: scene.foreground ?? "vignette_frame",
  };
}

function renderFallbackDarkNeonRoomSvg(): React.ReactNode {
  return (
    <svg
      viewBox="0 0 360 640"
      className="pointer-events-none absolute inset-0 h-full w-full"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="sf-wall-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0D151F" />
          <stop offset="60%" stopColor="#121C27" />
          <stop offset="100%" stopColor="#090C11" />
        </linearGradient>
        <radialGradient id="sf-cyan-glow" cx="72%" cy="56%" r="48%">
          <stop offset="0%" stopColor="rgba(0,184,212,0.28)" />
          <stop offset="100%" stopColor="rgba(0,184,212,0)" />
        </radialGradient>
      </defs>
      <rect width="360" height="640" fill="url(#sf-wall-grad)" />
      {/* Нічне вікно з міським силуетом */}
      <rect x="156" y="48" width="166" height="270" rx="3" fill="#09111B" stroke="#05070A" strokeWidth="5" />
      <rect x="168" y="150" width="28" height="155" fill="#101C2B" />
      <rect x="204" y="118" width="38" height="187" fill="#132234" />
      <rect x="250" y="138" width="32" height="167" fill="#0E1A28" />
      <rect x="212" y="134" width="18" height="4" fill="#00B8D4" opacity="0.55" />
      <rect x="258" y="168" width="14" height="3" fill="#FF3B5C" opacity="0.45" />
      <line x1="239" y1="48" x2="239" y2="318" stroke="#070A0F" strokeWidth="5" />
      <line x1="156" y1="182" x2="322" y2="182" stroke="#070A0F" strokeWidth="5" />
      {/* Полиця з неоновою LED-стрічкою ліворуч */}
      <rect x="0" y="186" width="112" height="8" fill="#1C232B" stroke="#05070A" strokeWidth="2.5" />
      <rect x="4" y="194" width="96" height="3" fill="#00B8D4" opacity="0.85" />
      <rect x="14" y="148" width="34" height="38" fill="#232B32" stroke="#05070A" strokeWidth="2.5" />
      <rect x="54" y="158" width="28" height="28" fill="#1A2128" stroke="#05070A" strokeWidth="2.5" />
      {/* Сяйво моніторів */}
      <rect width="360" height="640" fill="url(#sf-cyan-glow)" />
    </svg>
  );
}

function renderAtmosphereOverlay(
  atmosphere: SceneAtmosphere,
  t: number
): React.ReactNode {
  if (atmosphere === "none") return null;

  if (atmosphere === "rain") {
    const drops = Array.from({ length: 24 }, (_, i) => {
      const seed = (i * 73 + 19) % 100;
      const speed = 290 + (i % 5) * 42;
      const y = ((seed * 6.4 + t * speed) % 720) - 60;
      const x = ((i * 37 + 11) % 380) - Math.floor(y * 0.14);
      const len = 22 + (i % 4) * 9;
      const alpha = 0.14 + (i % 3) * 0.06;
      return (
        <line
          key={`rain-${i}`}
          x1={x}
          y1={y}
          x2={x - len * 0.22}
          y2={y + len}
          stroke="#9EE8F5"
          strokeOpacity={alpha}
          strokeWidth={1.1}
          strokeLinecap="round"
        />
      );
    });
    return (
      <svg
        viewBox="0 0 360 640"
        className="pointer-events-none absolute inset-0 z-12 h-full w-full"
        preserveAspectRatio="none"
      >
        {drops}
      </svg>
    );
  }

  if (atmosphere === "screen_glow") {
    const pulse = 0.11 + Math.sin(t * 2.6) * 0.025;
    return (
      <div
        className="pointer-events-none absolute inset-0 z-11"
        style={{
          background: `radial-gradient(ellipse 68% 44% at 78% 66%, rgba(0, 184, 212, ${pulse.toFixed(3)}) 0%, transparent 72%)`,
        }}
      />
    );
  }

  const motes = Array.from({ length: 14 }, (_, i) => {
    const bx = (i * 59 + 24) % 340 + 10;
    const by = (i * 83 + 40) % 520 + 40;
    const dx = Math.sin(t * 0.75 + i * 1.3) * 9;
    const dy = -((t * (8 + (i % 4) * 3) + i * 29) % 140) + 70;
    const r = 1.1 + (i % 3) * 0.55;
    const color = i % 4 === 0 ? "#FF3B5C" : "#00B8D4";
    const alpha = 0.16 + Math.sin(t * 1.8 + i) * 0.07;
    return (
      <circle
        key={`mote-${i}`}
        cx={bx + dx}
        cy={((by + dy + 640) % 640)}
        r={r}
        fill={color}
        fillOpacity={Math.max(0.05, alpha)}
      />
    );
  });

  return (
    <svg
      viewBox="0 0 360 640"
      className="pointer-events-none absolute inset-0 z-12 h-full w-full"
      preserveAspectRatio="none"
    >
      {motes}
    </svg>
  );
}

function renderForegroundOverlay(
  foreground: SceneForeground,
  _t: number
): React.ReactNode {
  if (foreground === "none") return null;

  if (foreground === "desk_monitors") {
    return (
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-13 h-[22%]"
        style={{
          background:
            "linear-gradient(to top, rgba(6,8,12,0.68) 0%, rgba(0,184,212,0.06) 45%, transparent 100%)",
        }}
      />
    );
  }

  if (foreground === "kitchen_counter") {
    return (
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-13 h-[20%]"
        style={{
          background:
            "linear-gradient(to top, rgba(6,8,12,0.64) 0%, rgba(10,16,22,0.22) 50%, transparent 100%)",
        }}
      />
    );
  }

  if (foreground === "balcony_railing") {
    return (
      <svg
        viewBox="0 0 360 640"
        className="pointer-events-none absolute inset-0 z-13 h-full w-full"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect x="0" y="612" width="360" height="28" fill="#0B0F14" opacity="0.82" />
        <rect x="0" y="608" width="360" height="6" fill="#1F2933" stroke="#050709" strokeWidth="2.5" />
        <line x1="0" y1="609" x2="360" y2="609" stroke="#7CE8FA" strokeOpacity="0.48" strokeWidth="1.4" />
      </svg>
    );
  }

  return null;
}

function resolveLightingOverlayStyle(lighting: SceneLighting): React.CSSProperties {
  switch (lighting) {
    case "crimson_alert":
      return {
        background:
          "radial-gradient(ellipse 85% 65% at 50% 38%, rgba(255,59,92,0.10) 0%, transparent 62%), radial-gradient(ellipse 95% 80% at 50% 42%, transparent 52%, rgba(5,6,10,0.56) 100%)",
      };
    case "noir_split":
      return {
        background:
          "linear-gradient(115deg, rgba(0,184,212,0.11) 0%, transparent 42%, rgba(6,8,14,0.34) 100%), radial-gradient(ellipse 92% 78% at 50% 40%, transparent 54%, rgba(4,6,10,0.58) 100%)",
      };
    case "warm_desk":
      return {
        background:
          "radial-gradient(ellipse 75% 55% at 35% 42%, rgba(250,204,21,0.08) 0%, transparent 60%), radial-gradient(ellipse 92% 78% at 50% 42%, transparent 54%, rgba(5,6,10,0.52) 100%)",
      };
    case "cyan_rim":
      return {
        background:
          "radial-gradient(ellipse 80% 55% at 52% 34%, rgba(0,184,212,0.09) 0%, transparent 64%), radial-gradient(ellipse 94% 80% at 50% 40%, transparent 54%, rgba(5,6,10,0.52) 100%), linear-gradient(to bottom, rgba(4,6,10,0.28) 0%, transparent 18%, transparent 78%, rgba(4,6,10,0.48) 100%)",
      };
    default:
      return {
        background:
          "radial-gradient(ellipse 92% 78% at 50% 40%, transparent 56%, rgba(5,5,8,0.46) 100%)",
      };
  }
}

export function HyperFramesStage2D({
  scene,
  resolvedTimeline,
  activeLine,
  currentTimeSec,
  isPlaying,
  rigsById,
  customPresets,
  backgrounds,
  deterministic = false,
  showBones = false,
}: HyperFramesStage2DProps) {
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const projectileRef = useRef<HTMLDivElement | null>(null);
  const charRootRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const charSvgRefs = useRef<Record<string, SVGSVGElement | null>>({});
  const gsapTlRef = useRef<gsap.core.Timeline | null>(null);

  // Компілюємо GSAP Timeline при зміні сцени, таймінгу, ригів або пресетів
  useEffect(() => {
    gsapTlRef.current?.kill();

    const characters: Record<string, CharacterDomRefs> = {};
    const initialSlots: Record<string, string> = {};
    const floatingChars: Record<string, boolean> = {};

    for (const entry of scene.cast) {
      const { id, slot, y } = normalizeCastEntry(entry);
      const rig = rigsById[id] ?? getDefaultRigById(id);
      const svg = charSvgRefs.current[id] ?? null;
      const spring = extractSpringParams(rig);

      initialSlots[id] = slot;
      floatingChars[id] = isFloatingCompactCharacter(rig) || (typeof y === "number" && y > 10);

      characters[id] = {
        rootEl: charRootRefs.current[id] ?? null,
        torsoEl: svg?.querySelector<SVGGElement>('[data-rig-layer="torso"]') ?? null,
        headEl: svg?.querySelector<SVGGElement>('[data-rig-layer="head"]') ?? null,
        jawEl: svg?.querySelector<SVGGElement>('[data-rig-id="jaw"]') ?? null,
        hairEl: svg?.querySelector<SVGGElement>('[data-rig-layer="hair"]') ?? null,
        armLeftEl: svg?.querySelector<SVGGElement>('[data-rig-layer="arm_left"]') ?? null,
        armLeftLowerEl: svg?.querySelector<SVGGElement>('[data-rig-id="arm_left_lower"]') ?? null,
        handLeftEl: svg?.querySelector<SVGGElement>('[data-rig-id="hand_left"]') ?? null,
        fingersLeftEl: svg?.querySelector<SVGGElement>('[data-rig-id="fingers_left"]') ?? null,
        armRightEl: svg?.querySelector<SVGGElement>('[data-rig-layer="arm_right"]') ?? null,
        armRightLowerEl: svg?.querySelector<SVGGElement>('[data-rig-id="arm_right_lower"]') ?? null,
        handRightEl: svg?.querySelector<SVGGElement>('[data-rig-id="hand_right"]') ?? null,
        fingersRightEl: svg?.querySelector<SVGGElement>('[data-rig-id="fingers_right"]') ?? null,
        legLeftEl: svg?.querySelector<SVGGElement>('[data-rig-id="leg_left_upper"], [data-rig-id="leg_left"]') ?? null,
        legLeftLowerEl: svg?.querySelector<SVGGElement>('[data-rig-id="leg_left_lower"]') ?? null,
        footLeftEl: svg?.querySelector<SVGGElement>('[data-rig-id="foot_left"]') ?? null,
        legRightEl: svg?.querySelector<SVGGElement>('[data-rig-id="leg_right_upper"], [data-rig-id="leg_right"]') ?? null,
        legRightLowerEl: svg?.querySelector<SVGGElement>('[data-rig-id="leg_right_lower"]') ?? null,
        footRightEl: svg?.querySelector<SVGGElement>('[data-rig-id="foot_right"]') ?? null,
        tailEl: svg?.querySelector<SVGGElement>('[data-rig-id="tail_base"], [data-rig-id="tail"]') ?? null,
        tailMidEl: svg?.querySelector<SVGGElement>('[data-rig-id="tail_mid"]') ?? null,
        tailTipEl: svg?.querySelector<SVGGElement>('[data-rig-id="tail_tip"]') ?? null,
        browsEl: svg?.querySelector<SVGGElement>('[data-rig-layer="brows"]') ?? null,
        eyesOpenEl: svg?.querySelector<SVGGElement>('[data-rig-sub="eyes_open"]') ?? null,
        eyesBlinkEl: svg?.querySelector<SVGGElement>('[data-rig-sub="eyes_blink"]') ?? null,
        springLagSec: spring.lagSec,
        springMaxAngle: spring.maxAngle,
        deformSquash: rig.deform?.enabled === false ? 0 : rig.deform?.squashStrength ?? 0.12,
        deformSkewMax: rig.deform?.enabled === false ? 0 : rig.deform?.motionSkewMax ?? 8,
      };
    }

    const emotionPoseByChar: Record<string, Record<string, string>> = {};
    for (const entry of scene.cast) {
      const { id } = normalizeCastEntry(entry);
      const rig = rigsById[id] ?? getDefaultRigById(id);
      const emotions = new Set([
        ...Object.keys(DEFAULT_EMOTION_TO_POSE),
        ...Object.keys(rig.emotionToPose ?? {}),
      ]);
      emotionPoseByChar[id] = Object.fromEntries(
        [...emotions].map((emotion) => [emotion, resolvePoseForEmotion(rig, emotion)])
      );
    }

    const compiled = dslToGsapTimeline(
      resolvedTimeline,
      {
        cameraEl: cameraRef.current,
        projectileEl: projectileRef.current,
        characters,
        emotionPoseByChar,
        initialSlots,
        floatingChars,
      },
      customPresets
    );
    gsapTlRef.current = compiled.timeline;

    const quantized = Math.floor(currentTimeSec * STUDIO_FPS) / STUDIO_FPS;
    compiled.timeline.time(quantized, false);

    return () => {
      compiled.timeline.kill();
    };
  }, [scene, resolvedTimeline, rigsById, customPresets]);

  // Синхронізація GSAP Timeline на точному 24fps кадрі
  useEffect(() => {
    const tl = gsapTlRef.current;
    if (!tl) return;
    const quantized = Math.floor(currentTimeSec * STUDIO_FPS) / STUDIO_FPS;
    tl.time(quantized, false);
  }, [currentTimeSec]);

  const activeBeat = activeLine
    ? resolvedTimeline.lines.find((l) => l.lineId === activeLine.id) ??
      resolvedTimeline.lines[0]
    : undefined;

  const liveViseme: VisemeCode = activeBeat
    ? isPlaying || deterministic
      ? findActiveVisemeAt(activeBeat, currentTimeSec)
      : activeBeat.visemes[0]?.value ?? "X"
    : "X";

  const matchedBg = findMatchingBackground(scene.bg, backgrounds);
  const uploadedBgUrl = normalizeMediaUrl(
    matchedBg?.meta?.filePath ?? matchedBg?.file_path
  );
  const ambientTint = matchedBg?.meta?.ambientTint;
  const tintOpacity = matchedBg?.meta?.tintOpacity ?? 0.16;
  const initialCamZoom =
    typeof scene.cam === "object" && scene.cam !== null && "zoom" in scene.cam
      ? Math.max(1, Math.min(1.4, scene.cam.zoom ?? 1))
      : 1;

  const bgGradient =
    BG_GRADIENTS[scene.bg] ?? "from-[#101622] via-[#0B0F17] to-[#08090D]";

  const framing = resolveSceneFraming(scene);
  const framingSpec = FRAMING_SPECS[framing];
  const { atmosphere, lighting, foreground } = inferSceneDefaults(scene);

  // Перебивка (cutaway): активний акт на поточному часі → оверлей на весь екран.
  const activeCutaway = resolvedTimeline.acts.find(
    (ra) =>
      ra.act.do === "cutaway" &&
      currentTimeSec >= ra.startSec &&
      currentTimeSec < ra.endSec
  );
  const cutawayAct = activeCutaway?.act.do === "cutaway" ? activeCutaway.act : undefined;
  const cutawayProgress = activeCutaway
    ? Math.min(
        1,
        Math.max(
          0,
          (currentTimeSec - activeCutaway.startSec) /
            Math.max(0.01, activeCutaway.durationSec)
        )
      )
    : 0;
  const cutawayAsset = cutawayAct
    ? findMatchingBackground(cutawayAct.assetId, backgrounds)
    : undefined;
  const cutawayUrl = cutawayAct
    ? normalizeMediaUrl(cutawayAct.assetId) ??
      normalizeMediaUrl(cutawayAsset?.meta?.filePath ?? cutawayAsset?.file_path)
    : undefined;
  const cutawayIsVideo = cutawayUrl ? /\.(mp4|webm)(\?|$)/i.test(cutawayUrl) : false;
  const cutawayGlitchX =
    cutawayAct?.transition === "glitch" && activeCutaway && currentTimeSec - activeCutaway.startSec < 0.35
      ? Math.sin(currentTimeSec * 90) * 6
      : 0;

  return (
    <div
      ref={cameraRef}
      className={`relative h-full w-full overflow-hidden bg-gradient-to-b ${bgGradient}`}
      style={{
        transformOrigin: "50% 50%",
        transform: initialCamZoom !== 1 ? `scale(${initialCamZoom})` : undefined,
      }}
    >
      {/* Завантажений 9:16 арт-фон або деталізований темний неоновий інтер'єр-фолбек */}
      {uploadedBgUrl ? (
        <img
          src={uploadedBgUrl}
          alt={matchedBg?.name ?? scene.bg}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        renderFallbackDarkNeonRoomSvg()
      )}

      {ambientTint && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundColor: ambientTint,
            opacity: tintOpacity,
            mixBlendMode: "soft-light",
          }}
        />
      )}

      {/* Персонажі 2D-сцени: правило третин 9:16 (очі у верхній третині, жодних CSS-трансформів на rootEl) */}
      <div className="pointer-events-none absolute inset-0 z-10">
        {scene.cast.map((entry) => {
          const { id, slot, flip, face, e, y, scale, depth } = normalizeCastEntry(entry);
          const rig = rigsById[id] ?? getDefaultRigById(id);
          const isSpeaking = activeLine ? id === activeLine.who : false;
          const hasAnySpeaker = Boolean(activeLine);
          const shouldFlip = face ? face === "left" : flip;
          const isMascot = isFloatingCompactCharacter(rig);

          const liveEmote = resolvedTimeline.acts.find(
            (ra) =>
              ra.act.do === "emote" &&
              ra.act.who === id &&
              currentTimeSec >= ra.startSec &&
              currentTimeSec <= ra.endSec
          );
          const emoteAct = liveEmote?.act.do === "emote" ? liveEmote.act : undefined;
          const activeEmotion =
            emoteAct?.e ?? (isSpeaking && activeLine ? activeLine.e : e ?? "calm");

          const autoScale = isMascot ? framingSpec.mascotScale : 1;
          const userScale = scale ?? 1;
          const depthScale = depth === "back" ? 0.88 : depth === "front" ? 1.08 : 1;
          const effectiveWidthPct =
            framingSpec.humanWidthPct * autoScale * userScale * depthScale;

          const autoLiftPct = isMascot ? framingSpec.mascotLiftPct : 0;
          const userLiftPct = y ?? 0;
          const effectiveBottomPct =
            framingSpec.humanBottomPct + autoLiftPct + userLiftPct;

          const centerPct = framingSpec.slotCenterPct[slot] ?? 50;
          const leftPct = centerPct - effectiveWidthPct * 0.5;
          const offstageOpacity = slot === "OFF_L" || slot === "OFF_R" ? 0.45 : 1;
          const depthZ = depth === "back" ? 2 : depth === "front" ? 8 : 5;
          const zIndex = depthZ + (isSpeaking ? 2 : 0);

          const speakerFilter =
            hasAnySpeaker && !isSpeaking
              ? "brightness(0.92) saturate(0.95)"
              : undefined;

          return (
            <div
              key={id}
              ref={(el) => {
                charRootRefs.current[id] = el;
              }}
              className="absolute flex flex-col items-center"
              style={{
                left: `${leftPct.toFixed(2)}%`,
                bottom: `${effectiveBottomPct.toFixed(2)}%`,
                width: `${effectiveWidthPct.toFixed(2)}%`,
                opacity: offstageOpacity,
                zIndex,
              }}
            >
              <div
                className="w-full"
                style={speakerFilter ? { filter: speakerFilter } : undefined}
              >
                <CharacterRigSvg
                  rig={rig}
                  emotion={activeEmotion}
                  viseme={isSpeaking ? liveViseme : "X"}
                  pose={resolvePoseForEmotion(rig, activeEmotion, emoteAct?.pose)}
                  fx={emoteAct?.fx}
                  flip={shouldFlip}
                  floating={isMascot || userLiftPct > 10}
                  showBones={showBones && !deterministic}
                  deterministic={deterministic}
                  svgRef={(el) => {
                    charSvgRefs.current[id] = el;
                  }}
                  className="h-auto w-full"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Детерміновані атмосферні ефекти (дощ / неоновий пил / світіння моніторів) */}
      {renderAtmosphereOverlay(atmosphere, currentTimeSec)}

      {/* Передній план (2.5D оклюзія столу/стійки/перил) */}
      {renderForegroundOverlay(foreground, currentTimeSec)}

      {/* Кінематографічне світлове об'єднання (lighting color-wrap + віньєтка) */}
      <div
        className="pointer-events-none absolute inset-0 z-14"
        style={resolveLightingOverlayStyle(lighting)}
      />

      {/* Перебивка на весь екран (cutaway) */}
      {cutawayAct && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden bg-[#0A0A0C]">
          {cutawayUrl ? (
            cutawayIsVideo ? (
              <video
                src={cutawayUrl}
                muted
                loop
                playsInline
                autoPlay
                className="h-full w-full object-cover"
                style={{
                  transform: `translateX(${cutawayGlitchX}px) scale(${1 + 0.06 * cutawayProgress})`,
                }}
              />
            ) : (
              <img
                src={cutawayUrl}
                alt={cutawayAct.assetId}
                className="h-full w-full object-cover"
                style={{
                  transform: `translateX(${cutawayGlitchX}px) scale(${1 + 0.08 * cutawayProgress})`,
                }}
              />
            )
          ) : (
            <div
              className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#191330] via-[#111524] to-[#0A0A0C]"
              style={{ transform: `translateX(${cutawayGlitchX}px)` }}
            >
              <span className="px-6 text-center text-sm font-bold tracking-widest text-white/70 uppercase">
                {cutawayAct.assetId}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Реквізит / об'єкт кидка (throw / prop) */}
      <div
        ref={projectileRef}
        className="pointer-events-none absolute top-[44%] left-1/2 z-15 -ml-4 flex h-8 w-8 items-center justify-center rounded-xl border border-warning/70 bg-warning-container/90 text-[10px] font-bold text-warning shadow-lg"
        style={{ opacity: 0 }}
      >
        ⚡
      </div>
    </div>
  );
}
