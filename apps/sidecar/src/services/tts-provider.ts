import { existsSync, unlinkSync } from "node:fs";
import type { Emotion, WordTiming } from "@syntheframe/dsl";
import { writeSyntheticSpeechWav } from "./wav-analyzer";

export type TtsProviderName =
  | "gemini-tts"
  | "edge-tts"
  | "piper"
  | "elevenlabs"
  | "espeak-ng";

export const DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts";

export interface SynthesizeSpeechInput {
  character: string;
  emotion: Emotion | string;
  text: string;
  outWavPath: string;
  preferredProvider?: string;
  /** Голос із `rig.json` персонажа (напр. `gemini:Kore`, `uk-UA-PolinaNeural`, `espeak-uk-robot`) */
  ttsVoice?: string;
  /** API-ключ Google AI Studio / Gemini (фолбек на `SYNTHEFRAME_GEMINI_API_KEY` або `GEMINI_API_KEY`) */
  geminiApiKey?: string;
  /** Модель Gemini TTS (за замовчуванням `gemini-3.8-flash-tts`) */
  geminiModel?: string;
  /** Додаткова підказка стилю/інтонації для Gemini TTS */
  voiceStyle?: string;
}

export interface SynthesizeSpeechResult {
  wavPath: string;
  engineUsed: string;
  voiceUsed: string;
  wordTimings?: WordTiming[];
}

export interface VoiceProsody {
  edgeVoice: string;
  edgeRate: string;
  edgePitch: string;
  espeakSpeed: number;
  espeakPitch: number;
  espeakAmp: number;
  fallbackHz: number;
}

export function resolveGeminiApiKey(explicitKey?: string): string | null {
  const k =
    explicitKey?.trim() ||
    process.env.SYNTHEFRAME_GEMINI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";
  return k || null;
}

export function resolveGeminiTtsModel(explicitModel?: string): string {
  return (
    explicitModel?.trim() ||
    process.env.SYNTHEFRAME_GEMINI_TTS_MODEL?.trim() ||
    DEFAULT_GEMINI_TTS_MODEL
  );
}

export function resolveGeminiVoiceName(
  character: string,
  ttsVoice?: string
): string {
  const raw = ttsVoice?.trim() ?? "";
  if (raw.toLowerCase().startsWith("gemini:")) {
    const name = raw.slice("gemini:".length).trim();
    if (name) return name;
  }
  const knownGeminiVoices = [
    "Puck",
    "Kore",
    "Charon",
    "Fenrir",
    "Aoede",
    "Leda",
    "Zephyr",
    "Orus",
  ];
  const exact = knownGeminiVoices.find(
    (v) => v.toLowerCase() === raw.toLowerCase()
  );
  if (exact) return exact;

  const lower = raw.toLowerCase();
  const who = character.trim().toLowerCase();
  // Голос береться з `assets.meta_json.ttsVoice` (див. resolveCharacterTtsVoice);
  // тут — лише generic-фолбек за ключовими словами, без хардкоду імен персонажів.
  if (/robot|unit|synth|droid/.test(lower) || /robot|unit|synth|droid/.test(who)) return "Charon";
  if (/female|polina|woman|girl|aria|jenny|natasha|svetlana|sonia/.test(lower)) {
    return "Kore";
  }
  return "Puck";
}

const GEMINI_EMOTION_DIRECTION_UK: Record<string, string> = {
  calm: "спокійно, природно й розмовно",
  idle: "нейтрально й невимушено",
  tired: "втомлено, повільно й трохи приглушено",
  joy: "радісно, жваво й усміхнено",
  angry: "сердито, різко й напружено",
  shock: "сильно здивовано, емоційно й експресивно",
  smug: "самовдоволено, з легкою іронією",
  manic: "гіперактивно, дуже швидко й піднесено",
  eye_roll: "скептично, з легким роздратуванням",
};

export function buildGeminiTtsPrompt(
  text: string,
  emotion: string,
  voiceStyle?: string
): string {
  const emoKey = emotion.trim().toLowerCase();
  const emoDir = GEMINI_EMOTION_DIRECTION_UK[emoKey] ?? "природно";
  const stylePart = voiceStyle?.trim() ? `, ${voiceStyle.trim()}` : "";
  return `Озвуч репліку українською мовою (${emoDir}${stylePart}): ${text.trim()}`;
}

export function buildGeminiTtsRequestBody(input: {
  character: string;
  emotion: string;
  text: string;
  ttsVoice?: string;
  voiceStyle?: string;
}) {
  const voiceName = resolveGeminiVoiceName(input.character, input.ttsVoice);
  return {
    contents: [
      {
        parts: [
          {
            text: buildGeminiTtsPrompt(
              input.text,
              input.emotion,
              input.voiceStyle
            ),
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  };
}

function wrapRawPcm16MonoToWav(
  pcmBytes: Uint8Array,
  sampleRate: number
): Uint8Array {
  const out = new Uint8Array(44 + pcmBytes.byteLength);
  const view = new DataView(out.buffer);
  const put = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  put(0, "RIFF");
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, pcmBytes.byteLength, true);
  out.set(pcmBytes, 44);
  return out;
}

export async function decodeGeminiInlineAudioToWav(
  mimeType: string,
  base64Data: string,
  outWavPath: string
): Promise<boolean> {
  const rawBytes = new Uint8Array(Buffer.from(base64Data, "base64"));
  if (rawBytes.byteLength === 0) return false;

  const lowerMime = mimeType.toLowerCase();
  const isRawPcm =
    lowerMime.includes("audio/l16") ||
    lowerMime.includes("codec=pcm") ||
    lowerMime.includes("audio/pcm");

  const tmpRaw = `${outWavPath}.gemini.tmp`;
  try {
    if (isRawPcm) {
      const rateMatch = lowerMime.match(/rate=(\d+)/);
      const sampleRate = rateMatch?.[1] ? parseInt(rateMatch[1], 10) : 24000;
      const wav24k = wrapRawPcm16MonoToWav(rawBytes, sampleRate);
      await Bun.write(tmpRaw, wav24k);
    } else {
      await Bun.write(tmpRaw, rawBytes);
    }
    const ok = await convertTo16kMonoPcmWav(tmpRaw, outWavPath);
    if (!ok && isRawPcm) {
      // Якщо ffmpeg недоступний, зберігаємо 24kHz WAV напряму
      await Bun.write(outWavPath, Bun.file(tmpRaw));
      return true;
    }
    return ok;
  } finally {
    safeUnlink(tmpRaw);
  }
}

export function resolveEffectiveTtsProvider(
  preferredProvider?: string,
  geminiApiKey?: string,
  geminiModel?: string
): string {
  const preferred = (preferredProvider ?? "edge-tts").trim().toLowerCase();
  const resolvedGeminiKey = resolveGeminiApiKey(geminiApiKey);
  if (preferred === "gemini-tts" && resolvedGeminiKey) {
    return `gemini-tts:${resolveGeminiTtsModel(geminiModel)}`;
  }
  const edgeBin = process.env.SYNTHEFRAME_EDGE_TTS_BIN || Bun.which("edge-tts");
  if (edgeBin && (preferred === "edge-tts" || preferred === "auto" || preferred === "gemini-tts")) {
    return "edge-tts";
  }
  const piperBin = process.env.SYNTHEFRAME_PIPER_BIN || Bun.which("piper");
  const piperModel = process.env.SYNTHEFRAME_PIPER_MODEL;
  if (piperBin && piperModel && existsSync(piperModel) && (preferred === "piper" || preferred === "auto" || preferred === "edge-tts")) {
    return "piper";
  }
  const espeakBin = process.env.SYNTHEFRAME_ESPEAK_BIN || Bun.which("espeak-ng");
  if (espeakBin) {
    return "espeak-ng";
  }
  return "synthetic-pcm";
}

export function resolveProsody(
  character: string,
  emotion: string,
  ttsVoice?: string
): VoiceProsody {
  const who = character.trim().toLowerCase();
  const voiceRaw = ttsVoice?.trim() ?? "";
  const voiceLower = voiceRaw.toLowerCase();

  const hasExplicitEdgeVoice = /^[a-z]{2}-[A-Z]{2}-[A-Za-z0-9]+/.test(voiceRaw);
  const isRobot = voiceLower
    ? /robot|unit|synth|droid/.test(voiceLower)
    : /robot|unit|synth|droid/.test(who);
  const isFemale =
    !isRobot && /female|polina|woman|girl|aria|jenny|natasha|svetlana|sonia/.test(voiceLower);

  let speed = isFemale ? 172 : isRobot ? 158 : 166;
  let pitch = isFemale ? 68 : isRobot ? 38 : 50;
  let amp = 155;
  let ratePct = 0;
  let pitchHzDelta = isRobot ? -12 : 0;

  switch (emotion.trim().toLowerCase()) {
    case "joy":
      speed += 14;
      pitch += 12;
      ratePct = 8;
      pitchHzDelta += 6;
      break;
    case "angry":
      speed += 18;
      pitch -= 6;
      amp = 185;
      ratePct = 10;
      pitchHzDelta -= 4;
      break;
    case "shock":
      speed += 22;
      pitch += 16;
      amp = 180;
      ratePct = 12;
      pitchHzDelta += 10;
      break;
    case "smug":
      speed -= 10;
      pitch -= 4;
      ratePct = -6;
      pitchHzDelta -= 2;
      break;
  }

  return {
    edgeVoice: hasExplicitEdgeVoice
      ? voiceRaw
      : isFemale
        ? "uk-UA-PolinaNeural"
        : "uk-UA-OstapNeural",
    edgeRate: `${ratePct >= 0 ? "+" : ""}${ratePct}%`,
    edgePitch: `${pitchHzDelta >= 0 ? "+" : ""}${pitchHzDelta}Hz`,
    espeakSpeed: Math.max(110, Math.min(240, speed)),
    espeakPitch: Math.max(15, Math.min(92, pitch)),
    espeakAmp: amp,
    fallbackHz: isFemale ? 225 : isRobot ? 130 : 165,
  };
}

function parseVttTimestamp(ts: string): number {
  const parts = ts.trim().replace(",", ".").split(":");
  if (parts.length === 3) {
    return (
      parseFloat(parts[0]!) * 3600 +
      parseFloat(parts[1]!) * 60 +
      parseFloat(parts[2]!)
    );
  }
  if (parts.length === 2) {
    return parseFloat(parts[0]!) * 60 + parseFloat(parts[1]!);
  }
  return parseFloat(ts) || 0;
}

/**
 * Парсить word-boundaries із VTT-субтитрів `edge-tts --write-subtitles`,
 * що дозволяє отримувати точні таймінги слів без Whisper.
 */
export function parseEdgeTtsVttWordTimings(vttText: string): WordTiming[] {
  const blocks = vttText.replace(/\r/g, "").split(/\n\n+/);
  const words: WordTiming[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIdx]!.split("-->").map((s) => s.trim().split(/\s+/)[0] ?? "");
    const startSec = Math.round(parseVttTimestamp(rawStart!) * 1000) / 1000;
    const endSec = Math.round(parseVttTimestamp(rawEnd!) * 1000) / 1000;
    const text = lines
      .slice(timeLineIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!text) continue;
    const tokens = text.split(/\s+/).filter(Boolean);
    const span = Math.max(0.05, endSec - startSec);
    tokens.forEach((tok, idx) => {
      const ws = Math.round((startSec + (span * idx) / tokens.length) * 1000) / 1000;
      const we = Math.round((startSec + (span * (idx + 1)) / tokens.length) * 1000) / 1000;
      words.push({ word: tok, startSec: ws, endSec: Math.max(ws + 0.04, we) });
    });
  }
  return words;
}

async function convertTo16kMonoPcmWav(inputPath: string, outWavPath: string): Promise<boolean> {
  const ffmpegBin = process.env.SYNTHEFRAME_FFMPEG_BIN || Bun.which("ffmpeg");
  if (!ffmpegBin) return false;

  const proc = Bun.spawn(
    [
      ffmpegBin,
      "-y",
      "-loglevel",
      "error",
      "-i",
      inputPath,
      "-ar",
      "16000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      outWavPath,
    ],
    { stdout: "ignore", stderr: "pipe" }
  );
  const code = await proc.exited;
  return code === 0 && existsSync(outWavPath);
}

function safeUnlink(filePath: string): void {
  try {
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {
    // Ігноруємо помилку видалення тимчасового файлу
  }
}

export async function synthesizeBeatWav(
  input: SynthesizeSpeechInput
): Promise<SynthesizeSpeechResult> {
  const prosody = resolveProsody(input.character, input.emotion, input.ttsVoice);
  const voiceUsed = input.ttsVoice?.trim() || prosody.edgeVoice;
  const preferred = (input.preferredProvider ?? "edge-tts").toLowerCase();

  // 0. Спроба Gemini 3.8 Flash TTS API (якщо обрано gemini-tts або голос gemini:...)
  const geminiKey = resolveGeminiApiKey(input.geminiApiKey);
  const wantsGemini =
    preferred === "gemini-tts" ||
    (input.ttsVoice?.trim().toLowerCase().startsWith("gemini:") ?? false);
  if (geminiKey && wantsGemini) {
    const model = resolveGeminiTtsModel(input.geminiModel);
    const geminiVoice = resolveGeminiVoiceName(input.character, input.ttsVoice);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          buildGeminiTtsRequestBody({
            character: input.character,
            emotion: String(input.emotion),
            text: input.text,
            ttsVoice: input.ttsVoice,
            voiceStyle: input.voiceStyle,
          })
        ),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                inlineData?: { mimeType?: string; data?: string };
              }>;
            };
          }>;
        };
        const inline = json.candidates?.[0]?.content?.parts?.find(
          (p) => p.inlineData?.data
        )?.inlineData;
        if (inline?.data) {
          const ok = await decodeGeminiInlineAudioToWav(
            inline.mimeType ?? "audio/L16;codec=pcm;rate=24000",
            inline.data,
            input.outWavPath
          );
          if (ok) {
            return {
              wavPath: input.outWavPath,
              engineUsed: `gemini-tts (${model})`,
              voiceUsed: `gemini:${geminiVoice}`,
            };
          }
        }
      }
    } catch {
      // Фолбек на edge-tts / espeak-ng у разі мережевої помилки або квоти
    }
  }

  // 1. Спроба Edge TTS CLI (якщо встановлено та є мережа) + VTT word-boundaries
  const edgeBin = process.env.SYNTHEFRAME_EDGE_TTS_BIN || Bun.which("edge-tts");
  if (edgeBin && (preferred === "edge-tts" || preferred === "auto" || preferred === "gemini-tts")) {
    const tmpMp3 = `${input.outWavPath}.edge.mp3`;
    const tmpVtt = `${input.outWavPath}.edge.vtt`;
    try {
      const proc = Bun.spawn(
        [
          edgeBin,
          "--voice",
          prosody.edgeVoice,
          `--rate=${prosody.edgeRate}`,
          `--pitch=${prosody.edgePitch}`,
          "--text",
          input.text,
          "--write-media",
          tmpMp3,
          "--write-subtitles",
          tmpVtt,
        ],
        { stdout: "ignore", stderr: "ignore" }
      );
      if ((await proc.exited) === 0 && existsSync(tmpMp3)) {
        const converted = await convertTo16kMonoPcmWav(tmpMp3, input.outWavPath);
        let wordTimings: WordTiming[] | undefined;
        if (existsSync(tmpVtt)) {
          const vttText = await Bun.file(tmpVtt).text();
          const parsedWords = parseEdgeTtsVttWordTimings(vttText);
          if (parsedWords.length > 0) wordTimings = parsedWords;
        }
        safeUnlink(tmpMp3);
        safeUnlink(tmpVtt);
        if (converted) {
          return {
            wavPath: input.outWavPath,
            engineUsed: "edge-tts",
            voiceUsed: prosody.edgeVoice,
            wordTimings,
          };
        }
      }
      safeUnlink(tmpMp3);
      safeUnlink(tmpVtt);
    } catch {
      safeUnlink(tmpMp3);
      safeUnlink(tmpVtt);
    }
  }

  // 2. Спроба Piper TTS CLI (офлайн нейронний TTS, якщо задано модель)
  const piperBin = process.env.SYNTHEFRAME_PIPER_BIN || Bun.which("piper");
  const piperModel = process.env.SYNTHEFRAME_PIPER_MODEL;
  if (piperBin && piperModel && existsSync(piperModel)) {
    const tmpPiper = `${input.outWavPath}.piper.wav`;
    try {
      const proc = Bun.spawn(
        [piperBin, "--model", piperModel, "--output_file", tmpPiper],
        {
          stdin: new Blob([input.text]),
          stdout: "ignore",
          stderr: "ignore",
        }
      );
      if ((await proc.exited) === 0 && existsSync(tmpPiper)) {
        const ok = await convertTo16kMonoPcmWav(tmpPiper, input.outWavPath);
        safeUnlink(tmpPiper);
        if (ok) {
          return { wavPath: input.outWavPath, engineUsed: "piper", voiceUsed };
        }
      }
      safeUnlink(tmpPiper);
    } catch {
      safeUnlink(tmpPiper);
    }
  }

  // 3. Локальний офлайн-синтезатор espeak-ng (український голос `uk`)
  const espeakBin = process.env.SYNTHEFRAME_ESPEAK_BIN || Bun.which("espeak-ng");
  if (espeakBin) {
    const tmpRawWav = `${input.outWavPath}.raw.wav`;
    try {
      const proc = Bun.spawn(
        [
          espeakBin,
          "-v",
          "uk",
          "-s",
          String(prosody.espeakSpeed),
          "-p",
          String(prosody.espeakPitch),
          "-a",
          String(prosody.espeakAmp),
          "-w",
          tmpRawWav,
          input.text,
        ],
        { stdout: "ignore", stderr: "ignore" }
      );
      if ((await proc.exited) === 0 && existsSync(tmpRawWav)) {
        const converted = await convertTo16kMonoPcmWav(tmpRawWav, input.outWavPath);
        if (converted) {
          safeUnlink(tmpRawWav);
          return { wavPath: input.outWavPath, engineUsed: "espeak-ng (uk)", voiceUsed };
        }
        await Bun.write(input.outWavPath, Bun.file(tmpRawWav));
        safeUnlink(tmpRawWav);
        return { wavPath: input.outWavPath, engineUsed: "espeak-ng (raw)", voiceUsed };
      }
      safeUnlink(tmpRawWav);
    } catch {
      safeUnlink(tmpRawWav);
    }
  }

  // 4. Вбудований PCM-синтезатор (гарантія працездатності в будь-якому оточенні)
  await writeSyntheticSpeechWav(input.outWavPath, input.text, prosody.fallbackHz);
  return { wavPath: input.outWavPath, engineUsed: "synthetic-pcm", voiceUsed };
}
