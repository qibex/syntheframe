import { z } from "zod";

/**
 * Віземи Rhubarb Lip Sync (Preston Blair A–H + X для тиші/закритого рота).
 */
export const VisemeCodeSchema = z.enum([
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "X",
]);

export type VisemeCode = z.infer<typeof VisemeCodeSchema>;

export const WordTimingSchema = z.object({
  word: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
});

export type WordTiming = z.infer<typeof WordTimingSchema>;

export const VisemeCueSchema = z.object({
  value: VisemeCodeSchema,
  startSec: z.number().min(0),
  endSec: z.number().min(0),
});

export type VisemeCue = z.infer<typeof VisemeCueSchema>;

export interface BeatSyncArtifact {
  lineId: string;
  hash: string;
  cached: boolean;
  elapsedMs: number;
  provider: string;
  wavPath: string;
  wordsPath: string;
  visemesPath: string;
  audioUrl: string;
  durationSec: number;
  waveform: number[];
  words: WordTiming[];
  visemes: VisemeCue[];
  engines?: {
    tts: string;
    whisper: string;
    rhubarb: string;
  };
}
