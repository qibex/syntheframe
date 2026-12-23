import { z } from "zod";
import { VisemeCodeSchema, type VisemeCode } from "./audio-types";

export const REQUIRED_VISEMES: readonly VisemeCode[] = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "X",
] as const;

export const TTS_VOICE_PRESETS = [
  { id: "uk-UA-OstapNeural", labelUk: "Остап (чоловічий · Edge TTS)" },
  { id: "uk-UA-PolinaNeural", labelUk: "Поліна (жіночий · Edge TTS)" },
  { id: "gemini:Puck", labelUk: "Puck (живий чоловічий · Gemini 3.8 Flash TTS)" },
  { id: "gemini:Kore", labelUk: "Kore (живий жіночий · Gemini 3.8 Flash TTS)" },
  { id: "gemini:Charon", labelUk: "Charon (глибокий чоловічий · Gemini 3.8 Flash TTS)" },
  { id: "gemini:Fenrir", labelUk: "Fenrir (енергійний · Gemini 3.8 Flash TTS)" },
  { id: "gemini:Aoede", labelUk: "Aoede (м'який жіночий · Gemini 3.8 Flash TTS)" },
  { id: "gemini:Zephyr", labelUk: "Zephyr (яскравий · Gemini 3.8 Flash TTS)" },
  { id: "espeak-uk-male", labelUk: "Базовий чоловічий (espeak-ng)" },
  { id: "espeak-uk-robot", labelUk: "Робот / Синтез (espeak-ng)" },
  { id: "piper-uk-lada", labelUk: "Лада (офлайн · Piper)" },
] as const;

export const ARTICULATED_JOINT_IDS = [
  "pelvis",
  "spine_lower",
  "torso",
  "chest",
  "neck",
  "head_base",
  "jaw",
  "ear_left",
  "ear_right",
  "hair_back",
  "hair_front",
  "hair_side_left",
  "hair_side_right",
  "clavicle_left",
  "arm_left_upper",
  "arm_left_lower",
  "hand_left",
  "thumb_left",
  "fingers_left",
  "clavicle_right",
  "arm_right_upper",
  "arm_right_lower",
  "hand_right",
  "thumb_right",
  "fingers_right",
  "leg_left_upper",
  "leg_left_lower",
  "foot_left",
  "toe_left",
  "leg_right_upper",
  "leg_right_lower",
  "foot_right",
  "toe_right",
  "tail",
  "tail_base",
  "tail_mid",
  "tail_tip",
  "cape",
] as const;

export const RigDeformConfigSchema = z.object({
  enabled: z.boolean().default(true),
  /** Інтенсивність об'ємного squash & stretch при рухах (0..0.4) */
  squashStrength: z.number().min(0).max(0.4).default(0.12),
  /** Динамічний нахил (skewX у градусах) під час швидких рухів і реакцій */
  motionSkewMax: z.number().min(0).max(25).default(8),
  /** Морфінг щелепи/рота синхронно з віземами Rhubarb (0..0.25) */
  jawMorphStrength: z.number().min(0).max(0.25).default(0.08),
  /** Хвильова деформація для полум'я/волосся/хвоста через SVG feDisplacementMap (0..1) */
  waveTurbulence: z.number().min(0).max(1).default(0),
});
export type RigDeformConfig = z.infer<typeof RigDeformConfigSchema>;

export const RigLayerKindSchema = z.enum(["svg", "png", "spritesheet"]);
export type RigLayerKind = z.infer<typeof RigLayerKindSchema>;

export const RigPointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type RigPoint = z.infer<typeof RigPointSchema>;

/** Прямокутник розміщення частини зображення у координатах viewBox ригу. */
export const RigPartPlacementSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type RigPartPlacement = z.infer<typeof RigPartPlacementSchema>;

/** Рамка розміщення слота обличчя: або на все полотно, або явний box у координатах viewBox. */
export const FaceSlotPlacementSchema = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const v = raw as Record<string, unknown>;
    if (v.mode === "full_canvas") return { mode: "full_canvas" };
    const w = v.w ?? v.width;
    const h = v.h ?? v.height;
    if (
      (v.mode === "box" || v.mode === undefined) &&
      typeof v.x === "number" &&
      typeof v.y === "number" &&
      typeof w === "number" &&
      typeof h === "number"
    ) {
      return { mode: "box", x: v.x, y: v.y, w, h };
    }
    return raw;
  },
  z.union([
    z.object({ mode: z.literal("full_canvas") }),
    z.object({
      mode: z.literal("box"),
      x: z.number().finite(),
      y: z.number().finite(),
      w: z.number().positive(),
      h: z.number().positive(),
    }),
  ])
);
export type FaceSlotPlacement = z.infer<typeof FaceSlotPlacementSchema>;

export function createFullCanvasPlacement(): FaceSlotPlacement {
  return { mode: "full_canvas" };
}

export function createBoxPlacement(
  x: number,
  y: number,
  w: number,
  h: number
): FaceSlotPlacement {
  return { mode: "box", x, y, w, h };
}

/** Перетворює placement слота у прямокутник (x,y,width,height) координат viewBox. */
export function resolveFaceSlotPlacement(
  placement: FaceSlotPlacement | undefined,
  fallback: FaceSlotPlacement,
  viewBox: { width: number; height: number }
): RigPartPlacement {
  const resolved = placement ?? fallback;
  if (resolved.mode === "full_canvas") {
    return { x: 0, y: 0, width: viewBox.width, height: viewBox.height };
  }
  return { x: resolved.x, y: resolved.y, width: resolved.w, height: resolved.h };
}

/** Прив'язка голови та частин міміки (голова, брови, очі, рот, fx) у координатах viewBox. */
export const HeadMimicryPlacementSchema = z.object({
  head: FaceSlotPlacementSchema,
  brows: FaceSlotPlacementSchema,
  eyes: FaceSlotPlacementSchema,
  mouth: FaceSlotPlacementSchema,
  fx: FaceSlotPlacementSchema.optional(),
});
export type HeadMimicryPlacement = z.infer<typeof HeadMimicryPlacementSchema>;

export const DEFAULT_MIMICRY_PLACEMENT: HeadMimicryPlacement = {
  head: createBoxPlacement(48, 40, 104, 112),
  brows: createBoxPlacement(68, 76, 64, 24),
  eyes: createBoxPlacement(68, 88, 64, 30),
  mouth: createBoxPlacement(78, 114, 44, 26),
  fx: createFullCanvasPlacement(),
};

export function createDefaultMimicryPlacement(): HeadMimicryPlacement {
  const copySlot = (slot: FaceSlotPlacement): FaceSlotPlacement =>
    slot.mode === "full_canvas"
      ? { mode: "full_canvas" }
      : { mode: "box", x: slot.x, y: slot.y, w: slot.w, h: slot.h };
  return {
    head: copySlot(DEFAULT_MIMICRY_PLACEMENT.head),
    brows: copySlot(DEFAULT_MIMICRY_PLACEMENT.brows),
    eyes: copySlot(DEFAULT_MIMICRY_PLACEMENT.eyes),
    mouth: copySlot(DEFAULT_MIMICRY_PLACEMENT.mouth),
    fx: copySlot(DEFAULT_MIMICRY_PLACEMENT.fx ?? createFullCanvasPlacement()),
  };
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function samePlacementRect(a: RigPartPlacement, b: RigPartPlacement): boolean {
  return (
    Math.abs(a.x - b.x) < 0.001 &&
    Math.abs(a.y - b.y) < 0.001 &&
    Math.abs(a.width - b.width) < 0.001 &&
    Math.abs(a.height - b.height) < 0.001
  );
}

/**
 * Синхронізує рамки очей/брів/рота з новою рамкою голови.
 * Використовується, коли користувач масштабує або переміщує всю голову:
 * міміка має рухатися разом із нею, а не залишатися в старому місці.
 */
export function syncMimicryPlacementToHead(
  previous: HeadMimicryPlacement,
  next: HeadMimicryPlacement,
  viewBox: { width: number; height: number } = { width: 200, height: 300 }
): HeadMimicryPlacement {
  const previousHead = resolveFaceSlotPlacement(
    previous.head,
    DEFAULT_MIMICRY_PLACEMENT.head,
    viewBox
  );
  const nextHead = resolveFaceSlotPlacement(
    next.head,
    DEFAULT_MIMICRY_PLACEMENT.head,
    viewBox
  );
  if (samePlacementRect(previousHead, nextHead)) return next;

  const sx = nextHead.width / previousHead.width;
  const sy = nextHead.height / previousHead.height;
  const dx = nextHead.x - previousHead.x * sx;
  const dy = nextHead.y - previousHead.y * sy;

  const transformSlot = (slot: FaceSlotPlacement): FaceSlotPlacement => {
    if (slot.mode === "full_canvas") return slot;
    return createBoxPlacement(
      round3(dx + slot.x * sx),
      round3(dy + slot.y * sy),
      round3(Math.max(1, slot.w * sx)),
      round3(Math.max(1, slot.h * sy))
    );
  };

  return {
    ...next,
    brows: transformSlot(next.brows),
    eyes: transformSlot(next.eyes),
    mouth: transformSlot(next.mouth),
    fx: next.fx ? transformSlot(next.fx) : previous.fx,
  };
}

/** Типові області відображення частин тіла для PNG-шарів (viewBox 200×300). */
export const DEFAULT_LAYER_PLACES: Record<string, RigPartPlacement> = {
  legs: { x: 54, y: 210, width: 92, height: 72 },
  torso: { x: 36, y: 126, width: 128, height: 140 },
  arm_left: { x: 22, y: 142, width: 60, height: 96 },
  arm_right: { x: 118, y: 142, width: 60, height: 96 },
  head: { x: 48, y: 40, width: 104, height: 112 },
  hair: { x: 44, y: 28, width: 112, height: 84 },
};

export const RigSpringSchema = z.object({
  stiffness: z.number().positive().default(180),
  damping: z.number().positive().default(14),
  mass: z.number().positive().default(1),
  maxAngle: z.number().positive().default(18),
  lagSec: z.number().min(0).max(0.5).default(0.08),
});
export type RigSpring = z.infer<typeof RigSpringSchema>;

export const SpriteSheetSchema = z.object({
  src: z.string().min(1),
  frameWidth: z.number().positive(),
  frameHeight: z.number().positive(),
  frames: z.record(
    z.string(),
    z.object({
      col: z.number().int().min(0),
      row: z.number().int().min(0),
    })
  ),
});
export type SpriteSheetMeta = z.infer<typeof SpriteSheetSchema>;

export const RigLayerSchema = z.object({
  id: z.string().min(1),
  labelUk: z.string().min(1),
  kind: RigLayerKindSchema,
  parent: z.string().min(1).nullable().default(null),
  src: z.string().min(1).optional(),
  place: RigPartPlacementSchema.optional(),
  zIndex: z.number().int().default(0),
  pivot: RigPointSchema,
  offset: RigPointSchema.default({ x: 0, y: 0 }),
  spritesheet: SpriteSheetSchema.optional(),
  spring: RigSpringSchema.optional(),
  deform: RigDeformConfigSchema.optional(),
  handPoses: z.record(z.string(), z.string().min(1)).optional(),
  visible: z.boolean().default(true),
});
export type RigLayer = z.infer<typeof RigLayerSchema>;

export const RigPoseVariantSchema = z.object({
  fullSrc: z.string().min(1).optional(),
  torsoSrc: z.string().min(1).optional(),
  armLeftSrc: z.string().min(1).optional(),
  armRightSrc: z.string().min(1).optional(),
});
export type RigPoseVariant = z.infer<typeof RigPoseVariantSchema>;

export const RigMimicrySchema = z.object({
  eyesByEmotion: z.record(z.string(), z.string()).default({}),
  browsByEmotion: z.record(z.string(), z.string()).default({}),
  blinkSrc: z.string().min(1).optional(),
  pupilsSrc: z.string().min(1).optional(),
  cheeksByEmotion: z.record(z.string(), z.string()).optional(),
  mouthByViseme: z.record(z.string(), z.string()).default({}),
  fxByKey: z.record(z.string(), z.string()).default({}),
  proceduralFallback: z.boolean().default(true),
  placement: HeadMimicryPlacementSchema.default(createDefaultMimicryPlacement),
});
export type RigMimicry = z.infer<typeof RigMimicrySchema>;

export const CharacterRigSchema = z.object({
  version: z.literal(1).default(1),
  id: z.string().min(1),
  nameUk: z.string().min(1),
  fileName: z.string().min(1),
  format: z.enum(["hybrid", "svg", "png"]).default("hybrid"),
  archetype: z.enum(["human", "robot"]).default("human"),
  ttsVoice: z.string().min(1).default("uk-UA-OstapNeural"),
  viewBox: z
    .object({
      width: z.number().positive().default(200),
      height: z.number().positive().default(300),
    })
    .default({ width: 200, height: 300 }),
  palette: z.object({
    primary: z.string(),
    secondary: z.string(),
    skin: z.string(),
    accent: z.string(),
    hair: z.string(),
  }),
  layers: z.array(RigLayerSchema).min(1),
  poses: z.record(z.string(), RigPoseVariantSchema).optional(),
  /**
   * Pose-to-Pose: мапінг емоції → назва пози (ключ у `poses` ригу або
   * базова поза рук). Якщо риг не задає — рендерер бере
   * `DEFAULT_EMOTION_TO_POSE` (заборона статичної А-пози в кадрі).
   */
  emotionToPose: z.record(z.string(), z.string().min(1)).optional(),
  mimicry: RigMimicrySchema.optional(),
  deform: RigDeformConfigSchema.optional(),
  mouthVisemes: z.array(VisemeCodeSchema).default([...REQUIRED_VISEMES]),
  hasEyesBlink: z.boolean().default(true),
});
export type CharacterRig = z.infer<typeof CharacterRigSchema>;

/** Дефолтний Pose-to-Pose мапінг емоцій (якщо риг не задає свій `emotionToPose`). */
export const DEFAULT_EMOTION_TO_POSE: Readonly<Record<string, string>> = {
  calm: "stand",
  idle: "stand",
  tired: "slouch_phone",
  joy: "point",
  angry: "lean_forward",
  smug: "hand_on_hip",
  shock: "hands_up",
  manic: "point",
  eye_roll: "facepalm",
};

/**
 * Резолвить активну позу для емоції: явна поза дії (emote/pose) має пріоритет,
 * далі — мапінг ригу, далі — дефолтний мапінг студії.
 */
export function resolvePoseForEmotion(
  rig: Pick<CharacterRig, "emotionToPose">,
  emotion: string,
  explicitPose?: string
): string {
  if (explicitPose) return explicitPose;
  return rig.emotionToPose?.[emotion] ?? DEFAULT_EMOTION_TO_POSE[emotion] ?? "stand";
}

export const BackgroundMetaSchema = z.object({
  id: z.string().min(1),
  nameUk: z.string().min(1),
  filePath: z.string().min(1),
  previewPath: z.string().min(1).optional(),
  foregroundPath: z.string().min(1).optional(),
  ambientTint: z.string().default("#0A0A0C"),
  tintOpacity: z.number().min(0).max(0.65).default(0.18),
});
export type BackgroundMeta = z.infer<typeof BackgroundMetaSchema>;

export interface RigValidationReport {
  valid: boolean;
  hasTorso: boolean;
  hasHead: boolean;
  hasEyesBlink: boolean;
  hasMouthAll: boolean;
  hasMouthClosed: boolean;
  missingLayers: string[];
  missingVisemes: VisemeCode[];
  brokenParents: string[];
}

export function validateCharacterRig(rig: CharacterRig): RigValidationReport {
  const layerIds = new Set(rig.layers.map((l) => l.id));
  const hasHeadBase = layerIds.has("head_base");
  const hasTorso = layerIds.has("torso") || hasHeadBase;
  const hasHead = layerIds.has("head") || hasHeadBase;

  const mimicry = rig.mimicry;
  const proceduralFallback = mimicry?.proceduralFallback ?? false;

  const eyesLayer = rig.layers.find((l) => l.id === "eyes");
  const hasEyesBlink =
    proceduralFallback ||
    Boolean(mimicry?.blinkSrc) ||
    layerIds.has("eyes_blink") ||
    Boolean(eyesLayer?.spritesheet?.frames?.eyes_blink) ||
    (Boolean(eyesLayer) && rig.hasEyesBlink);

  const mouthLayer = rig.layers.find((l) => l.id === "mouth");
  const coveredVisemes = new Set<VisemeCode>();
  if (proceduralFallback) {
    for (const v of REQUIRED_VISEMES) coveredVisemes.add(v);
  }
  for (const v of rig.mouthVisemes) coveredVisemes.add(v);
  if (mimicry?.mouthByViseme) {
    for (const k of Object.keys(mimicry.mouthByViseme)) {
      if (REQUIRED_VISEMES.includes(k as VisemeCode)) {
        coveredVisemes.add(k as VisemeCode);
      }
    }
  }
  for (const v of REQUIRED_VISEMES) {
    if (
      layerIds.has(`mouth_${v}`) ||
      Boolean(mouthLayer?.spritesheet?.frames?.[`mouth_${v}`])
    ) {
      coveredVisemes.add(v);
    }
  }

  const hasMouthClosed =
    layerIds.has("mouth_closed") || coveredVisemes.has("X") || coveredVisemes.has("A");
  const missingVisemes = REQUIRED_VISEMES.filter((v) => !coveredVisemes.has(v));
  const hasMouthAll =
    Boolean(mouthLayer || coveredVisemes.size === REQUIRED_VISEMES.length) &&
    missingVisemes.length === 0;

  const brokenParents: string[] = [];
  for (const layer of rig.layers) {
    if (layer.parent !== null && !layerIds.has(layer.parent)) {
      brokenParents.push(`${layer.id} -> ${layer.parent}`);
    }
  }

  const missingLayers: string[] = [];
  if (!hasTorso) missingLayers.push("torso");
  if (!hasHead) missingLayers.push("head");
  if (!hasEyesBlink) missingLayers.push("eyes_blink");
  if (!hasMouthAll) {
    missingLayers.push(
      missingVisemes.length > 0
        ? `mouth_${missingVisemes.join(",")}`
        : "mouth_A..X"
    );
  }

  return {
    valid: hasHead && hasEyesBlink && hasMouthAll && brokenParents.length === 0,
    hasTorso,
    hasHead,
    hasEyesBlink,
    hasMouthAll,
    hasMouthClosed,
    missingLayers,
    missingVisemes,
    brokenParents,
  };
}

const UK_TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ye",
  ж: "zh", з: "z", и: "y", і: "i", ї: "yi", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "",
  ю: "yu", я: "ya",
};

/** Транслітерує українську назву у валідний латинський ID для DSL. */
export function slugifyLatinId(input: string, fallback = "asset"): string {
  const lowered = input.trim().toLowerCase();
  let out = "";
  for (const ch of lowered) {
    out += UK_TRANSLIT[ch] ?? ch;
  }
  const cleaned = out
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return cleaned || fallback;
}
