import { z } from "zod";
import { EmotionSchema, HandPoseSchema, MoveStyleSchema } from "./emotions";

/**
 * Відносний якір часу в DSL:
 * - "start" | "end"
 * - ID репліки, напр. "l1", "l2"
 * - Відносно завершення/початку репліки: "after:l1", "before:l2"
 */
export const AnchorSchema = z
  .string()
  .min(1)
  .regex(
    /^(start|end|(after:|before:)?[a-zA-Z0-9_-]+)$/,
    "Некоректний формат якоря часу `at` (очікується 'start', 'l1', 'after:l1' тощо)"
  );

export const ActionDoSchema = z.enum([
  "move",
  "throw",
  "prop",
  "react",
  "emote",
  "cam",
  "sfx",
  "custom",
  "cutaway",
]);

export type ActionDo = z.infer<typeof ActionDoSchema>;

export const CameraShotSchema = z.enum([
  "wide",
  "mid",
  "close",
  "pan",
  "zoom_in",
  "zoom_out",
  "shake",
  "cut",
  "zoom",
  "whip",
  "reset",
]);

export type CameraShot = z.infer<typeof CameraShotSchema>;

const BaseTimingFields = {
  id: z.string().min(1).optional(),
  at: AnchorSchema,
  dt: z.number().finite().default(0),
  dur: z.number().positive().default(0.6),
};

export const MoveActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("move"),
  who: z.string().min(1),
  to: z.union([z.string().min(1), z.tuple([z.number(), z.number()])]),
  style: MoveStyleSchema.optional(),
  ease: z.string().min(1).optional(),
});

export const ThrowActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("throw"),
  from: z.string().min(1),
  to: z.string().min(1),
  item: z.string().min(1),
  arc: z.number().min(0).max(600).optional(),
});

export const PropActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("prop"),
  item: z.string().min(1),
  op: z.enum(["spawn", "attach", "drop", "hide"]).default("spawn"),
  who: z.string().min(1).optional(),
  pos: z.tuple([z.number(), z.number()]).optional(),
});

export const ReactActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("react"),
  who: z.string().min(1),
  kind: z.string().min(1),
});

export const EmoteActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("emote"),
  who: z.string().min(1),
  e: EmotionSchema,
  pose: HandPoseSchema.optional(),
  fx: z.string().min(1).optional(),
});

export const CamActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("cam"),
  shot: CameraShotSchema.optional(),
  type: CameraShotSchema.optional(),
  target: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
  zoom: z.number().positive().optional(),
  z: z.number().positive().optional(),
  p: z.number().positive().optional(),
});

export type CamAct = z.infer<typeof CamActSchema>;

export const SfxActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("sfx"),
  sound: z.string().min(1),
  gain: z.number().min(0).max(2).default(1),
});

/**
 * Перебивка на весь екран 9:16: зображення з повільним зумом або відео-луп
 * (`assetId` — id ассета в БД або прямий медіа-шлях `/api/media/...`),
 * після чого сцена автоматично повертається до персонажів.
 */
export const CutawayActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("cutaway"),
  assetId: z.string().min(1),
  transition: z.enum(["cut", "glitch"]).default("cut"),
});
export type CutawayAct = z.infer<typeof CutawayActSchema>;

/**
 * Безпечний fallback для `custom`-дії:
 * дозволяє компактний рядок ("react:jump", "cam:zoom_in", "emote:shock")
 * або структурований базовий об'єкт дії без рекурсії `custom`.
 */
export const FallbackActionObjectSchema = z.discriminatedUnion("do", [
  MoveActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  ThrowActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  PropActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  ReactActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  EmoteActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  CamActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  SfxActSchema.omit({ id: true, at: true, dt: true, dur: true }),
  CutawayActSchema.omit({ id: true, at: true, dt: true, dur: true }),
]);

export const CustomFallbackSchema = z.union([
  z.string().min(1),
  FallbackActionObjectSchema,
]);

export const CustomActSchema = z.object({
  ...BaseTimingFields,
  do: z.literal("custom"),
  preset: z.string().min(1),
  hint: z.string().min(1),
  fallback: CustomFallbackSchema,
  who: z.string().min(1).optional(),
});

export const ActSchema = z.discriminatedUnion("do", [
  MoveActSchema,
  ThrowActSchema,
  PropActSchema,
  ReactActSchema,
  EmoteActSchema,
  CamActSchema,
  SfxActSchema,
  CustomActSchema,
  CutawayActSchema,
]);

export type Act = z.infer<typeof ActSchema>;
export type CustomAct = z.infer<typeof CustomActSchema>;

