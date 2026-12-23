import { existsSync, unlinkSync } from "node:fs";
import {
  VisemeCodeSchema,
  type VisemeCode,
  type VisemeCue,
  type WordTiming,
} from "@syntheframe/dsl";

export interface RhubarbResult {
  visemes: VisemeCue[];
  engineUsed: string;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function mapUkrainianCharToViseme(ch: string): VisemeCode {
  switch (ch) {
    case "м":
    case "б":
    case "п":
      return "A";
    case "а":
    case "я":
      return "D";
    case "о":
      return "E";
    case "у":
    case "ю":
      return "F";
    case "е":
    case "є":
    case "и":
    case "і":
    case "ї":
      return "C";
    case "ф":
    case "в":
      return "G";
    case "л":
    case "р":
    case "н":
      return "H";
    default:
      return "B";
  }
}

function wordToPhoneticVisemes(word: string): VisemeCode[] {
  const letters = word
    .toLowerCase()
    .replace(/[^а-яіїєґa-z]/g, "")
    .split("");
  if (letters.length === 0) return ["B"];

  const seq: VisemeCode[] = [];
  for (const ch of letters) {
    const v = mapUkrainianCharToViseme(ch);
    if (seq[seq.length - 1] !== v) {
      seq.push(v);
    }
  }
  // Обмежуємо щільність візем (до ~5 на слово), як у Rhubarb Lip Sync
  return seq.slice(0, Math.max(2, Math.min(6, seq.length)));
}

async function tryRunRhubarbCli(
  wavPath: string,
  visemesOutPath: string,
  text: string
): Promise<VisemeCue[] | null> {
  const bin = process.env.SYNTHEFRAME_RHUBARB_BIN || Bun.which("rhubarb");
  if (!bin) return null;

  const dialogPath = `${visemesOutPath}.dialog.txt`;
  try {
    await Bun.write(dialogPath, text);
    const proc = Bun.spawn(
      [
        bin,
        "-f",
        "json",
        "-r",
        "phonetic",
        "--extendedShapes",
        "GHX",
        "-d",
        dialogPath,
        "-o",
        visemesOutPath,
        wavPath,
      ],
      { stdout: "ignore", stderr: "ignore" }
    );
    const code = await proc.exited;
    try {
      unlinkSync(dialogPath);
    } catch {
      // ignore
    }

    if (code !== 0 || !existsSync(visemesOutPath)) {
      return null;
    }

    const raw = (await Bun.file(visemesOutPath).json()) as {
      mouthCues?: Array<{ start?: number; end?: number; value?: string }>;
    };
    const cues: VisemeCue[] = [];
    for (const cue of raw.mouthCues ?? []) {
      const parsedVal = VisemeCodeSchema.safeParse(cue.value);
      if (!parsedVal.success) continue;
      cues.push({
        value: parsedVal.data,
        startSec: round3(cue.start ?? 0),
        endSec: round3(cue.end ?? 0),
      });
    }
    return cues.length > 0 ? cues : null;
  } catch {
    try {
      unlinkSync(dialogPath);
    } catch {
      // ignore
    }
    return null;
  }
}

/**
 * Генерує фонеми/віземи (`A`–`H`, `X`) через `Rhubarb Lip Sync` CLI
 * або фонетично-акустичний аналізатор українського мовлення по PCM RMS-обвідній `.wav`.
 */
export async function extractVisemeCues(
  wavPath: string,
  visemesOutPath: string,
  text: string,
  words: WordTiming[],
  durationSec: number,
  rms20ms: Float32Array
): Promise<RhubarbResult> {
  const cliCues = await tryRunRhubarbCli(wavPath, visemesOutPath, text);
  if (cliCues) {
    await Bun.write(visemesOutPath, JSON.stringify(cliCues, null, 2));
    return { visemes: cliCues, engineUsed: "rhubarb" };
  }

  let maxRms = 0;
  for (let i = 0; i < rms20ms.length; i++) {
    if ((rms20ms[i] ?? 0) > maxRms) maxRms = rms20ms[i]!;
  }
  const silenceThreshold = Math.max(0.006, maxRms * 0.08);

  const rawCues: VisemeCue[] = [];
  let cursor = 0;

  for (const w of words) {
    if (w.startSec - cursor >= 0.04) {
      rawCues.push({
        value: "X",
        startSec: round3(cursor),
        endSec: round3(w.startSec),
      });
    }

    const shapes = wordToPhoneticVisemes(w.word);
    const wordSpan = Math.max(0.05, w.endSec - w.startSec);
    const step = wordSpan / shapes.length;

    shapes.forEach((shape, idx) => {
      const s = round3(w.startSec + idx * step);
      const e = round3(
        idx === shapes.length - 1 ? w.endSec : w.startSec + (idx + 1) * step
      );
      const midIdx = Math.min(
        Math.max(0, rms20ms.length - 1),
        Math.floor(((s + e) * 0.5) / 0.02)
      );
      const isSilent = rms20ms.length > 0 && (rms20ms[midIdx] ?? 0) < silenceThreshold;
      rawCues.push({
        value: isSilent ? "X" : shape,
        startSec: s,
        endSec: Math.max(round3(s + 0.02), e),
      });
    });

    cursor = w.endSec;
  }

  if (durationSec - cursor >= 0.03) {
    rawCues.push({
      value: "X",
      startSec: round3(cursor),
      endSec: round3(durationSec),
    });
  }

  // Зливаємо сусідні однакові віземи у неперервні сегменти
  const merged: VisemeCue[] = [];
  for (const cue of rawCues) {
    const prev = merged[merged.length - 1];
    if (prev && prev.value === cue.value && Math.abs(prev.endSec - cue.startSec) < 0.015) {
      prev.endSec = cue.endSec;
    } else {
      merged.push({ ...cue });
    }
  }

  if (merged.length === 0) {
    merged.push({ value: "X", startSec: 0, endSec: round3(durationSec) });
  }

  await Bun.write(visemesOutPath, JSON.stringify(merged, null, 2));
  return { visemes: merged, engineUsed: "uk-phonetic-pcm" };
}
