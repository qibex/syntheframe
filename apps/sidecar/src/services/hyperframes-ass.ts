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
  // Safe Zone 9:16: нижній пояс субтитрів (MarginV = 230px @1920 ≈ 12%, синхронно з bottom-[12%] у SubtitleOverlay),
  // щоб текст ніколи не залазив на обличчя персонажів у середньому плані.
  const marginV = subCfg.position === "center" ? 0 : 230;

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
                ? `{\\c${hiBgr}\\fscx118\\fscy118\\t(0,160,\\fscx100\\fscy100)}${escapeAssText(w.word.toUpperCase())}{\\c&H00FFFFFF&}`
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
 * Збирає таймлайн озвучки + SFX + процедурний foley у `voice_sfx.wav`,
 * а збагачену музичну підкладку (акорди, бас-пульс, перкусія) та сценову
 * ембієнт-доріжку (дощ / кухня / робоче місце) — у `music_bed.wav` (16kHz PCM).
 * FFmpeg далі робить sidechain-дакінг усього bed-у під голос та SFX.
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
  const clampMix = (v: number) => Math.max(-32760, Math.min(32760, Math.round(v)));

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
      voiceMix[startSample + i] = clampMix((voiceMix[startSample + i] ?? 0) + s);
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
          voiceMix[startSample + i] = clampMix((voiceMix[startSample + i] ?? 0) + s);
        }
        continue;
      }
    }

    const sfxSamples = Math.min(Math.floor(0.32 * sr), totalSamples - startSample);
    for (let i = 0; i < sfxSamples; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 11);
      const sweep = Math.sin(2 * Math.PI * (520 - t * 900) * t);
      voiceMix[startSample + i] = clampMix((voiceMix[startSample + i] ?? 0) + sweep * env * 12000 * gain);
    }
  }

  // Foley-шар для рухів/реакцій/кидків, навіть якщо автор не додав окремий sfx-акт.
  for (const ra of timeline.acts) {
    const act = ra.act;
    if (act.do === "sfx" || act.do === "cam" || act.do === "custom") continue;
    let mode: "thud" | "whoosh" | "rattle" | null = null;
    let dur = 0.24;
    let gain = 0.75;
    if (act.do === "react") {
      if (act.kind === "bounce" || act.kind === "fall" || act.kind === "recoil" || act.kind === "squash") {
        mode = "thud";
        dur = 0.26;
        gain = act.kind === "fall" ? 0.95 : 0.72;
      } else if (act.kind === "shake" || act.kind === "spin") {
        mode = "rattle";
        dur = 0.24;
        gain = 0.55;
      }
    } else if (act.do === "move") {
      mode = act.style === "jump" || act.style === "fly" ? "whoosh" : "thud";
      dur = act.style === "jump" || act.style === "fly" ? 0.34 : 0.16;
      gain = act.style === "storm" ? 0.8 : 0.5;
    } else if (act.do === "throw") {
      mode = "whoosh";
      dur = 0.3;
      gain = 0.68;
    } else if (act.do === "cutaway" && act.transition === "glitch") {
      mode = "rattle";
      dur = 0.22;
      gain = 0.6;
    }
    if (!mode) continue;
    const startSample = Math.floor(ra.startSec * sr);
    if (startSample >= totalSamples) continue;
    const count = Math.min(Math.floor(dur * sr), totalSamples - startSample);
    let seed = 0x9e3779b9;
    for (const ch of `${act.do}:${act.id ?? ""}`) {
      seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    }
    for (let i = 0; i < count; i++) {
      const lt = i / sr;
      const p = i / Math.max(1, count - 1);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 0xffffffff) * 2 - 1;
      let val = 0;
      if (mode === "thud") {
        val = Math.sin(2 * Math.PI * (72 - lt * 60) * lt) * Math.exp(-lt * 17) * 4200 * gain;
      } else if (mode === "whoosh") {
        const env = Math.sin(Math.PI * Math.min(1, Math.max(0, p)));
        const sweep = Math.sin(2 * Math.PI * (140 + lt * 620) * lt);
        val = (sweep * 0.45 + noise * 0.55) * env * 2800 * gain;
      } else {
        const env = (1 - p) * Math.exp(-lt * 5);
        val = (noise * 0.72 + Math.sin(2 * Math.PI * 950 * lt) * 0.28) * env * 2600 * gain;
      }
      voiceMix[startSample + i] = clampMix((voiceMix[startSample + i] ?? 0) + val);
    }
  }

  // Музична підкладка + сценова ембієнт-доріжка (обидві duck-яться під голос у FFmpeg).
  const musicBed = new Int16Array(totalSamples);
  const episodeTimeline = timeline as ResolvedTimeline & {
    scenes?: Array<{
      startSec: number;
      endSec: number;
      scene?: { bg?: string; atmosphere?: string };
    }>;
  };
  const segments = episodeTimeline.scenes ?? [];
  const chordProgression: ReadonlyArray<readonly [number, number, number]> = [
    [110.0, 164.81, 220.0],
    [87.31, 130.81, 174.61],
    [130.81, 196.0, 261.63],
    [98.0, 146.83, 196.0],
  ];
  const modeForScene = (scene?: { bg?: string; atmosphere?: string }): "rain" | "kitchen" | "workbench" | "room" => {
    const bg = (scene?.bg ?? "").toLowerCase();
    const atmo = (scene?.atmosphere ?? "").toLowerCase();
    if (atmo === "rain" || bg.includes("rain") || bg.includes("balcony") || bg.includes("rooftop")) {
      return "rain";
    }
    if (bg.includes("kitchen")) return "kitchen";
    if (bg.includes("workbench") || bg.includes("desk") || bg.includes("room")) return "workbench";
    return "room";
  };
  let segIdx = 0;
  let ambienceMode = modeForScene(segments[0]?.scene);
  let noiseState = 0x1a2b3c4d;
  let smoothNoise = 0;
  let ambGain = 0;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sr;
    while (segIdx + 1 < segments.length && t >= segments[segIdx + 1]!.startSec) {
      segIdx += 1;
      ambienceMode = modeForScene(segments[segIdx]?.scene);
    }

    const chordLen = 3.2;
    const chordPos = t / chordLen;
    const chordIdx = ((Math.floor(chordPos) % chordProgression.length) + chordProgression.length) % chordProgression.length;
    const chordFrac = chordPos - Math.floor(chordPos);
    const currentChord = chordProgression[chordIdx]!;
    const nextChord = chordProgression[(chordIdx + 1) % chordProgression.length]!;
    const blend = chordFrac > 0.78 ? (chordFrac - 0.78) / 0.22 : 0;
    let pad = 0;
    for (let n = 0; n < 3; n++) {
      const freq = currentChord[n]! * (1 - blend) + nextChord[n]! * blend;
      const amp = n === 0 ? 0.42 : n === 1 ? 0.3 : 0.22;
      pad += Math.sin(2 * Math.PI * freq * t) * amp;
    }
    const lfo = 0.78 + 0.22 * Math.sin(2 * Math.PI * 0.32 * t);
    let music = pad * lfo * 3200;
    // М'який бас-пульс кожні 0.8с (з нуля, без клацання на межі).
    const beatPhase = t % 0.8;
    music += Math.sin(2 * Math.PI * 52 * beatPhase) * Math.exp(-beatPhase * 9) * 1300;
    // Тихий арпеджіо-перкусійний штрих кожні 0.4с.
    const pluckPhase = t % 0.4;
    const pluckNote = currentChord[Math.floor(t / 0.4) % 3]! * 2;
    music += Math.sin(2 * Math.PI * pluckNote * pluckPhase) * Math.exp(-pluckPhase * 13) * 620;

    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    const white = (noiseState / 0xffffffff) * 2 - 1;
    smoothNoise = smoothNoise * 0.94 + white * 0.06;
    const targetAmbGain = ambienceMode === "rain" ? 1.0 : ambienceMode === "room" ? 0.55 : 0.8;
    ambGain += (targetAmbGain - ambGain) * 0.00035;

    let ambience = 0;
    if (ambienceMode === "rain") {
      const hiss = white * 0.45 + (white - smoothNoise) * 0.55;
      ambience = (hiss * 2500 + Math.sin(2 * Math.PI * 70 * t) * 120) * (0.78 + 0.22 * Math.sin(2 * Math.PI * 0.13 * t));
    } else if (ambienceMode === "kitchen") {
      ambience =
        (Math.sin(2 * Math.PI * 50 * t) * 0.45 +
          Math.sin(2 * Math.PI * 100 * t) * 0.28 +
          Math.sin(2 * Math.PI * 120 * t) * 0.12 +
          smoothNoise * 0.35) *
        2100 *
        (0.8 + 0.2 * Math.sin(2 * Math.PI * 0.27 * t));
    } else if (ambienceMode === "workbench") {
      ambience =
        (Math.sin(2 * Math.PI * 50 * t) * 0.4 +
          Math.sin(2 * Math.PI * 100 * t) * 0.22 +
          smoothNoise * 0.28) *
        1700 *
        (0.82 + 0.18 * Math.sin(2 * Math.PI * 0.21 * t));
    } else {
      ambience = (smoothNoise * 0.4 + Math.sin(2 * Math.PI * 60 * t) * 0.2) * 1100;
    }

    musicBed[i] = clampMix(music + ambience * ambGain);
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
