import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  EMOTION_LABELS_UK,
  getCharacterProfile,
  type EpisodeDsl,
  type ResolvedTimeline,
} from "@syntheframe/dsl";

function toAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe) + 1e-6) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function hexToAssBgr(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "&H0015CCFA&";
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H00${b}${g}${r}&`.toUpperCase();
}

function escapeAssText(text: string): string {
  return text.replace(/[{}]/g, "").replace(/\n/g, " ");
}

export interface AssCharacterProfile {
  nameUk: string;
  accentHex: string;
}

export interface GenerateHyperFramesAssOptions {
  /** Малювати картку спікера по центру (лише для placeholder-режиму без 2D-сцени) */
  includePlaceholderCards?: boolean;
  /** Профілі персонажів із SQLite `assets` (замість хардкодів kai/mira/unit7) */
  characterProfiles?: Record<string, AssCharacterProfile>;
}

/**
 * Генерує ASS-скрипт HyperFrames (1080x1920, 24fps) із плашками персонажів (для placeholder),
 * та живими пословними українськими субтитрами.
 */
export function generateHyperFramesAss(
  episode: EpisodeDsl,
  timeline: ResolvedTimeline,
  options: GenerateHyperFramesAssOptions = {}
): string {
  const includePlaceholderCards = options.includePlaceholderCards ?? false;
  const profilesById = options.characterProfiles ?? {};
  const subCfg = episode.subtitles ?? {
    enabled: true,
    style: "dynamic",
    highlightColor: "#FACC15",
    position: "bottom",
  };
  const hiBgr = hexToAssBgr(subCfg.highlightColor);
  const align =
    subCfg.position === "top" ? 8 : subCfg.position === "center" ? 5 : 2;
  // Safe Zone 9:16: нижній пояс субтитрів (MarginV = 220px @1920, синхронно з bottom 11.5% у SubtitleOverlay),
  // щоб текст ніколи не залазив на обличчя персонажів у середньому плані.
  const marginV = subCfg.position === "center" ? 0 : 220;

  const header = `[Script Info]
Title: ${escapeAssText(episode.title ?? episode.id)}
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: HudTitle,Noto Sans,34,&H00F7F5F5,&H00FFFFFF,&H000C0A0A,&H960C0A0A,-1,0,0,0,100,100,0,0,3,14,0,8,60,60,72,1
Style: SpeakerCard,Noto Sans,44,&H00FF903E,&H00FFFFFF,&H00181414,&HB4181414,-1,0,0,0,100,100,1,0,3,18,0,5,80,80,0,1
Style: SubMain,Noto Sans,58,&H00FFFFFF,&H0015CCFA,&H000A0A0C,&H960A0A0C,-1,0,0,0,100,100,0.4,0,1,6,3,${align},96,96,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  const endAll = toAssTime(timeline.totalDurationSec);
  if (includePlaceholderCards) {
    events.push(
      `Dialogue: 0,0:00:00.00,${endAll},HudTitle,,0,0,0,,SyntheFrame 9:16  |  ${escapeAssText(episode.title ?? episode.id)}`
    );
  }

  for (const line of timeline.lines) {
    const dbProfile = profilesById[line.who.trim().toLowerCase()];
    const fallbackProfile = getCharacterProfile(line.who);
    const nameUk = dbProfile?.nameUk ?? fallbackProfile.nameUk;
    const accentHex = dbProfile?.accentHex ?? fallbackProfile.accentHex;
    const charBgr = hexToAssBgr(accentHex);
    const emotionUk = EMOTION_LABELS_UK[line.emotion];

    if (includePlaceholderCards) {
      events.push(
        `Dialogue: 1,${toAssTime(line.startSec)},${toAssTime(line.endSec)},SpeakerCard,,0,0,0,,{\\pos(540,860)\\c${charBgr}}${escapeAssText(nameUk.toUpperCase())}  •  ${emotionUk}`
      );
    }

    if (!subCfg.enabled) continue;

    if (line.words.length > 0) {
      const chunkSize = 4;
      for (let c = 0; c < line.words.length; c += chunkSize) {
        const chunk = line.words.slice(c, c + chunkSize);
        chunk.forEach((activeWord, wi) => {
          const ws = toAssTime(activeWord.absStartSec);
          const we = toAssTime(
            wi === chunk.length - 1
              ? Math.max(activeWord.absEndSec, chunk[chunk.length - 1]!.absEndSec)
              : chunk[wi + 1]!.absStartSec
          );
          const formatted = chunk
            .map((w, idx) =>
              idx === wi
                ? `{\\c${hiBgr}}${escapeAssText(w.word.toUpperCase())}{\\c&H00FFFFFF&}`
                : escapeAssText(w.word)
            )
            .join(" ");
          events.push(`Dialogue: 2,${ws},${we},SubMain,,0,0,0,,${formatted}`);
        });
      }
    } else {
      events.push(
        `Dialogue: 2,${toAssTime(line.startSec)},${toAssTime(line.endSec)},SubMain,,0,0,0,,${escapeAssText(line.text)}`
      );
    }
  }

  return `${header}${events.join("\n")}\n`;
}

function writePcm16MonoWavHeader(view: DataView, dataByteLen: number, sampleRate: number) {
  const putStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  putStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLen, true);
  putStr(8, "WAVE");
  putStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  putStr(36, "data");
  view.setUint32(40, dataByteLen, true);
}

/**
 * Збирає таймлайн озвучки + SFX у `voice_sfx.wav` та фонову музику у `music_bed.wav` (16kHz PCM).
 */
export async function buildMasterAudioTracks(
  timeline: ResolvedTimeline,
  wavPathsByLineId: Record<string, string>,
  outVoiceSfxPath: string,
  outMusicBedPath: string,
  assetsRootDir?: string
): Promise<void> {
  const sr = 16000;
  const totalSamples = Math.max(sr, Math.ceil(timeline.totalDurationSec * sr));
  const voiceMix = new Int16Array(totalSamples);

  for (const line of timeline.lines) {
    const wavPath = wavPathsByLineId[line.lineId];
    if (!wavPath) continue;
    const buf = await Bun.file(wavPath).arrayBuffer();
    if (buf.byteLength <= 44) continue;
    const view = new DataView(buf);
    let dataOff = 44;
    let dataLen = buf.byteLength - 44;
    let off = 12;
    while (off + 8 <= buf.byteLength) {
      const id = String.fromCharCode(
        view.getUint8(off),
        view.getUint8(off + 1),
        view.getUint8(off + 2),
        view.getUint8(off + 3)
      );
      const sz = view.getUint32(off + 4, true);
      if (id === "data") {
        dataOff = off + 8;
        dataLen = Math.min(sz, buf.byteLength - dataOff);
        break;
      }
      off += 8 + sz + (sz % 2);
    }

    const startSample = Math.floor(line.startSec * sr);
    const sampleCount = Math.floor(dataLen / 2);
    for (let i = 0; i < sampleCount && startSample + i < totalSamples; i++) {
      const s = view.getInt16(dataOff + i * 2, true);
      const mixed = (voiceMix[startSample + i] ?? 0) + s;
      voiceMix[startSample + i] = Math.max(-32760, Math.min(32760, mixed));
    }
  }

  // Мікс реальних SFX-файлів із workspace/assets/sfx (або синтез-фолбек) на точних таймкодах DSL
  for (const ra of timeline.acts) {
    if (ra.act.do !== "sfx") continue;
    const startSample = Math.floor(ra.startSec * sr);
    const gain = Math.min(1.5, Math.max(0.1, ra.act.gain ?? 1));
    const soundSlug = ra.act.sound
      .trim()
      .toLowerCase()
      .replace(/^sfx_/, "")
      .replace(/[^a-z0-9_-]+/g, "_");
    const sfxWavPath = assetsRootDir
      ? join(assetsRootDir, "sfx", `${soundSlug}.wav`)
      : null;

    if (sfxWavPath && existsSync(sfxWavPath)) {
      const buf = await Bun.file(sfxWavPath).arrayBuffer();
      if (buf.byteLength > 44) {
        const view = new DataView(buf);
        const sampleCount = Math.floor((buf.byteLength - 44) / 2);
        for (let i = 0; i < sampleCount && startSample + i < totalSamples; i++) {
          const s = Math.round(view.getInt16(44 + i * 2, true) * gain);
          const mixed = (voiceMix[startSample + i] ?? 0) + s;
          voiceMix[startSample + i] = Math.max(-32760, Math.min(32760, mixed));
        }
        continue;
      }
    }

    const sfxSamples = Math.min(Math.floor(0.32 * sr), totalSamples - startSample);
    for (let i = 0; i < sfxSamples; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 11);
      const sweep = Math.sin(2 * Math.PI * (520 - t * 900) * t);
      const val = Math.round(sweep * env * 12000 * gain);
      const mixed = (voiceMix[startSample + i] ?? 0) + val;
      voiceMix[startSample + i] = Math.max(-32760, Math.min(32760, mixed));
    }
  }

  // М'яка фонова ембієнт-доріжка для sidechain дакінгу у FFmpeg
  const musicBed = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sr;
    const pad =
      0.45 * Math.sin(2 * Math.PI * 110 * t) +
      0.35 * Math.sin(2 * Math.PI * 164.81 * t) +
      0.2 * Math.sin(2 * Math.PI * 220 * t);
    const lfo = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.4 * t);
    musicBed[i] = Math.round(pad * lfo * 4800);
  }

  for (const [dest, pcm] of [
    [outVoiceSfxPath, voiceMix],
    [outMusicBedPath, musicBed],
  ] as const) {
    const out = new Uint8Array(44 + pcm.byteLength);
    writePcm16MonoWavHeader(new DataView(out.buffer), pcm.byteLength, sr);
    out.set(new Uint8Array(pcm.buffer), 44);
    await Bun.write(dest, out);
  }
}
