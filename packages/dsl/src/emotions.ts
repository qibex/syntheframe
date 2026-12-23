import { z } from "zod";

export const EmotionSchema = z.enum([
  "calm",
  "idle",
  "tired",
  "joy",
  "angry",
  "smug",
  "shock",
  "manic",
  "eye_roll",
]);

export type Emotion = z.infer<typeof EmotionSchema>;

export const HandPoseSchema = z.enum([
  "stand",
  "point",
  "shrug",
  "facepalm",
  "hold_phone",
]);
export type HandPose = z.infer<typeof HandPoseSchema>;

export const MoveStyleSchema = z.enum([
  "walk",
  "run",
  "sneak",
  "slide",
  "jump",
  "storm",
  "fly",
]);
export type MoveStyle = z.infer<typeof MoveStyleSchema>;

export const ReactKindSchema = z.enum([
  "recoil",
  "shake",
  "squash",
  "bounce",
  "spin",
  "fall",
]);
export type ReactKind = z.infer<typeof ReactKindSchema>;

export interface EmotionMeta {
  code: Emotion;
  labelUk: string;
  colorHex: string;
  bgHex: string;
}

export const EMOTION_LABELS_UK: Record<Emotion, string> = {
  calm: "спокій",
  idle: "нейтрал",
  tired: "втома",
  joy: "радість",
  angry: "злість",
  smug: "самовдоволення",
  shock: "шок",
  manic: "маніакальність",
  eye_roll: "закочування очей",
};

export const EMOTION_META_LIST: readonly EmotionMeta[] = [
  { code: "calm", labelUk: "спокій", colorHex: "#98989F", bgHex: "#1A222D" },
  { code: "idle", labelUk: "нейтрал", colorHex: "#A1A1AA", bgHex: "#1C1C22" },
  { code: "tired", labelUk: "втома", colorHex: "#8B95A5", bgHex: "#191E28" },
  { code: "joy", labelUk: "радість", colorHex: "#4ADE80", bgHex: "#132A1C" },
  { code: "angry", labelUk: "злість", colorHex: "#FF6961", bgHex: "#2D1416" },
  { code: "smug", labelUk: "самовдоволення", colorHex: "#FFB340", bgHex: "#2B1E0E" },
  { code: "shock", labelUk: "шок", colorHex: "#64D2FF", bgHex: "#0F2633" },
  { code: "manic", labelUk: "маніакальність", colorHex: "#C084FC", bgHex: "#241833" },
  { code: "eye_roll", labelUk: "закочування очей", colorHex: "#93C5FD", bgHex: "#172033" },
] as const;
