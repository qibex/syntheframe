import { z } from "zod";
import { ActSchema, type Act } from "./actions";
import { EmotionSchema } from "./emotions";
import { IkiCueSchema } from "./iki";

export const LineSchema = z.object({
  id: z.string().min(1),
  who: z.string().min(1),
  e: EmotionSchema.default("calm"),
  t: z.string().min(1),
  /** Опціональний хеш вручну завантаженої озвучки (напр. з AI Studio) у `tts_cache` */
  manualAudioHash: z.string().min(16).optional(),
  /** Опціональна режисерська підказка інтонації для Gemini TTS / AI Studio */
  voiceStyle: z.string().max(240).optional(),
});

export type Line = z.infer<typeof LineSchema>;

export const StageSlotSchema = z.enum([
  "left",
  "center",
  "right",
  "OFF_L",
  "OFF_R",
]);
export type StageSlot = z.infer<typeof StageSlotSchema>;

export const CastFaceSchema = z.enum(["left", "right"]);
export type CastFace = z.infer<typeof CastFaceSchema>;

export const CastDepthSchema = z.enum(["back", "mid", "front"]);
export type CastDepth = z.infer<typeof CastDepthSchema>;

export const CastEntryObjectSchema = z.object({
  id: z.string().min(1),
  slot: StageSlotSchema.default("center"),
  flip: z.boolean().default(false),
  face: CastFaceSchema.optional(),
  e: EmotionSchema.optional(),
  /** Вертикальне зміщення персонажа у % висоти кадру (+ піднімає вгору, напр. для ширяючого маскота) */
  y: z.number().min(-60).max(60).optional(),
  /** Індивідуальний множник масштабу персонажа у сцені (1.0 = стандартний для плану) */
  scale: z.number().min(0.4).max(2.2).optional(),
  /** План глибини для шарування та 2.5D-паралаксу */
  depth: CastDepthSchema.optional(),
});

export const CastEntrySchema = z.union([
  z.string().min(1),
  CastEntryObjectSchema,
]);

export type CastEntry = z.infer<typeof CastEntrySchema>;
export type CastEntryObject = z.infer<typeof CastEntryObjectSchema>;

export function normalizeCastEntry(entry: CastEntry): CastEntryObject {
  if (typeof entry === "string") {
    return { id: entry, slot: "center", flip: false };
  }
  const face = entry.face ?? (entry.flip ? "left" : "right");
  return {
    id: entry.id,
    slot: entry.slot,
    flip: entry.flip || face === "left",
    face,
    e: entry.e,
    y: entry.y,
    scale: entry.scale,
    depth: entry.depth,
  };
}

export const InitialCameraSchema = z.union([
  z.enum(["wide", "mid", "close"]),
  z.object({
    shot: z.enum(["wide", "mid", "close"]).default("wide"),
    zoom: z.number().positive().default(1),
    x: z.number().default(0),
    y: z.number().default(0),
  }),
]);

export type InitialCamera = z.infer<typeof InitialCameraSchema>;

/**
 * План кадру сцени (вертикальний 9:16):
 * - `medium` — дефолт для діалогів: персонажі у пояс/груди, нижня-середня третина;
 * - `wide` — загальний план для входу/переміщення;
 * - `closeup` — крупний план для кульмінацій.
 */
export const FramingSchema = z.enum(["medium", "wide", "closeup"]);
export type Framing = z.infer<typeof FramingSchema>;

export function resolveSceneFraming(scene: { framing?: Framing }): Framing {
  return scene.framing ?? "medium";
}

export const SceneAtmosphereSchema = z.enum([
  "none",
  "rain",
  "neon_dust",
  "cyber_haze",
  "screen_glow",
]);
export type SceneAtmosphere = z.infer<typeof SceneAtmosphereSchema>;

export const SceneLightingSchema = z.enum([
  "neutral",
  "cyan_rim",
  "crimson_alert",
  "noir_split",
  "warm_desk",
]);
export type SceneLighting = z.infer<typeof SceneLightingSchema>;

export const SceneForegroundSchema = z.enum([
  "none",
  "desk_monitors",
  "kitchen_counter",
  "balcony_railing",
  "vignette_frame",
]);
export type SceneForeground = z.infer<typeof SceneForegroundSchema>;

export const SubtitleConfigSchema = z.object({
  enabled: z.boolean().default(true),
  style: z.enum(["dynamic", "comic", "minimal"]).default("dynamic"),
  highlightColor: z.string().min(4).default("#FACC15"),
  position: z.enum(["top", "center", "bottom"]).default("bottom"),
});

export type SubtitleConfig = z.infer<typeof SubtitleConfigSchema>;

function validateLineAndActAnchors(
  data: { lines: Line[]; acts: Act[] },
  ctx: z.RefinementCtx
): void {
  const seenIds = new Set<string>();
  for (let i = 0; i < data.lines.length; i++) {
    const line = data.lines[i];
    if (!line) continue;
    if (seenIds.has(line.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["lines", i, "id"],
        message: `Дублікат ID репліки: "${line.id}"`,
      });
    }
    seenIds.add(line.id);
  }

  for (let i = 0; i < data.acts.length; i++) {
    const act = data.acts[i];
    if (!act) continue;
    if (act.at === "start" || act.at === "end") continue;
    const refId = act.at.replace(/^(after:|before:)/, "");
    if (!seenIds.has(refId)) {
      ctx.addIssue({
        code: "custom",
        path: ["acts", i, "at"],
        message: `Дія посилається на невідому репліку "${refId}" у полі at="${act.at}"`,
      });
    }
  }
}

/** Сцена може бути створена порожньою (`lines: []`, `acts: []`) перед написанням діалогів. */
export const SceneDslSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).optional(),
    bg: z.string().min(1),
    cam: InitialCameraSchema,
    /** План кадру; без поля — `medium` (діалоговий план за замовчуванням). */
    framing: FramingSchema.optional(),
    /** Атмосферні частинки/погода (детерміновані від часу сцени). */
    atmosphere: SceneAtmosphereSchema.optional(),
    /** Світловий профіль і колірне вклеювання персонажів у фон. */
    lighting: SceneLightingSchema.optional(),
    /** Передній план (2.5D оклюзія столу/стійки/перил для глибини кадру). */
    foreground: SceneForegroundSchema.optional(),
    /**
     * Детермінований Auto-Director: автоматична камера (shot/reverse shot,
     * емоційні наїзди, повільний рух на довгих репліках), якщо для репліки
     * не задано ручної `cam`-дії. `false` — повністю вимкнено для сцени.
     */
    autoDirector: z.boolean().optional(),
    cast: z.array(CastEntrySchema).min(1),
    lines: z.array(LineSchema).default([]),
    acts: z.array(ActSchema).default([]),
  })
  .superRefine(validateLineAndActAnchors);

export type SceneDsl = z.infer<typeof SceneDslSchema>;

export const EpisodeDslSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).optional(),
    bg: z.string().min(1),
    cam: InitialCameraSchema,
    cast: z.array(CastEntrySchema).min(1),
    lines: z.array(LineSchema).min(1),
    acts: z.array(ActSchema).default([]),
    scenes: z.array(SceneDslSchema).optional(),
    subtitles: SubtitleConfigSchema.optional(),
  })
  .superRefine(validateLineAndActAnchors);

export type EpisodeDsl = z.infer<typeof EpisodeDslSchema>;

export function parseEpisodeDsl(input: unknown): EpisodeDsl {
  return EpisodeDslSchema.parse(input);
}
