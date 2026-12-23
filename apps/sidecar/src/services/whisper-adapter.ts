import { existsSync, unlinkSync } from "node:fs";
import type { WordTiming } from "@syntheframe/dsl";

export interface WhisperResult {
  words: WordTiming[];
  engineUsed: string;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function countUkrainianSyllables(word: string): number {
  const vowels = word.match(/[аеєиіїоуюяАЕЄИІЇОУЮЯaeiouyAEIOUY]/g);
  return Math.max(1, vowels ? vowels.length : Math.ceil(word.length / 3));
}

function detectSpeechBounds(
  rms20ms: Float32Array,
  durationSec: number
): { startSec: number; endSec: number } {
  if (rms20ms.length === 0) {
    return { startSec: 0.04, endSec: Math.max(0.2, durationSec - 0.04) };
  }
  let maxRms = 0;
  for (let i = 0; i < rms20ms.length; i++) {
    if ((rms20ms[i] ?? 0) > maxRms) maxRms = rms20ms[i]!;
  }
  const threshold = Math.max(0.008, maxRms * 0.12);
  let first = 0;
  let last = rms20ms.length - 1;

  while (first < rms20ms.length && (rms20ms[first] ?? 0) < threshold) first++;
  while (last > first && (rms20ms[last] ?? 0) < threshold) last--;

  if (first >= last) {
    return { startSec: 0.03, endSec: Math.max(0.18, durationSec - 0.03) };
  }

  const startSec = round3(Math.min(durationSec * 0.35, first * 0.02));
  const endSec = round3(
    Math.max(startSec + 0.12, Math.min(durationSec, (last + 1) * 0.02))
  );
  return { startSec, endSec };
}

interface WhisperJsonToken {
  text?: string;
  offsets?: { from?: number; to?: number };
}

async function tryRunWhisperCppCli(
  wavPath: string
): Promise<WordTiming[] | null> {
  const bin =
    process.env.SYNTHEFRAME_WHISPER_BIN ||
    Bun.which("whisper-cli") ||
    Bun.which("whisper-cpp");
  const model = process.env.SYNTHEFRAME_WHISPER_MODEL;

  if (!bin || !model || !existsSync(model)) {
    return null;
  }

  const outPrefix = `${wavPath}.whisper`;
  const jsonFile = `${outPrefix}.json`;

  try {
    const proc = Bun.spawn(
      [bin, "-m", model, "-l", "uk", "-f", wavPath, "-oj", "-ml", "1", "-of", outPrefix],
      { stdout: "ignore", stderr: "ignore" }
    );
    const code = await proc.exited;
    if (code !== 0 || !existsSync(jsonFile)) {
      return null;
    }

    const parsed = (await Bun.file(jsonFile).json()) as {
      transcription?: WhisperJsonToken[];
    };
    try {
      unlinkSync(jsonFile);
    } catch {
      // ignore
    }

    const items = (parsed.transcription ?? [])
      .map((seg) => {
        const word = (seg.text ?? "").trim();
        const startSec = round3((seg.offsets?.from ?? 0) / 1000);
        const endSec = round3(Math.max(startSec + 0.04, (seg.offsets?.to ?? 0) / 1000));
        return { word, startSec, endSec };
      })
      .filter((w) => w.word.length > 0 && !/^\[.*\]$/.test(w.word));

    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

/**
 * Витягує word-level таймінги через `whisper.cpp` (за наявності бінарника та моделі)
 * або акустично вирівнює слова по реальній RMS-обвідній згенерованого PCM `.wav`,
 * зберігаючи результат у `words.json`.
 */
export async function extractWordTimings(
  wavPath: string,
  wordsOutPath: string,
  text: string,
  durationSec: number,
  rms20ms: Float32Array
): Promise<WhisperResult> {
  const cliWords = await tryRunWhisperCppCli(wavPath);
  if (cliWords) {
    await Bun.write(wordsOutPath, JSON.stringify(cliWords, null, 2));
    return { words: cliWords, engineUsed: "whisper.cpp" };
  }

  const rawTokens = text
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !/^[—–-]+$/.test(t));

  if (rawTokens.length === 0) {
    await Bun.write(wordsOutPath, "[]");
    return { words: [], engineUsed: "pcm-word-aligner" };
  }

  const bounds = detectSpeechBounds(rms20ms, durationSec);
  const spanSec = Math.max(0.15, bounds.endSec - bounds.startSec);

  const weights = rawTokens.map((token) => {
    const syllables = countUkrainianSyllables(token);
    const hasPausePunct = /[,.;:!?—]$/.test(token);
    return {
      token,
      speakWeight: syllables + Math.min(1.4, token.length * 0.08),
      pauseAfterWeight: hasPausePunct ? 0.45 : 0.12,
    };
  });

  const totalWeight = weights.reduce(
    (acc, w, idx) =>
      acc + w.speakWeight + (idx < weights.length - 1 ? w.pauseAfterWeight : 0),
    0
  );

  let cursor = bounds.startSec;
  const words: WordTiming[] = weights.map((item, idx) => {
    const wordDur = (item.speakWeight / Math.max(0.1, totalWeight)) * spanSec;
    const pauseDur =
      idx < weights.length - 1
        ? (item.pauseAfterWeight / Math.max(0.1, totalWeight)) * spanSec
        : 0;

    const startSec = round3(cursor);
    const endSec = round3(Math.min(durationSec, Math.max(startSec + 0.05, startSec + wordDur)));
    cursor = endSec + pauseDur;
    return {
      word: item.token,
      startSec,
      endSec,
    };
  });

  await Bun.write(wordsOutPath, JSON.stringify(words, null, 2));
  return { words, engineUsed: "pcm-word-aligner" };
}
