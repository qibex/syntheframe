import {
  resolveTimeline,
  type BeatSyncArtifact,
  type Emotion,
  type LineAudioMeta,
  type ResolvedLineTiming,
  type ResolvedTimeline,
  type SceneDsl,
  type VisemeCode,
} from "@syntheframe/dsl";

export type ComputedBeatTiming = ResolvedLineTiming;

export const STUDIO_FPS = 24;

export function buildSceneResolvedTimeline(
  scene: SceneDsl,
  audioCache: Record<string, BeatSyncArtifact>
): ResolvedTimeline {
  const audioByLineId: Record<string, LineAudioMeta> = {};

  for (const line of scene.lines) {
    const art = audioCache[line.id];
    if (art) {
      audioByLineId[line.id] = {
        durationSec: art.durationSec,
        words: art.words,
        visemes: art.visemes,
        waveform: art.waveform,
        audioUrl: art.audioUrl,
        hash: art.hash,
      };
    }
  }

  return resolveTimeline(scene, {
    fps: STUDIO_FPS,
    lineGapSec: 0.2,
    audioByLineId,
  });
}

export function findActiveVisemeAt(
  beat: ResolvedLineTiming,
  currentTimeSec: number
): VisemeCode {
  if (beat.visemes.length === 0) return "X";
  for (const cue of beat.visemes) {
    if (currentTimeSec >= cue.absStartSec && currentTimeSec <= cue.absEndSec) {
      return cue.value;
    }
  }
  return "X";
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSec = Math.floor(rem);
  const tenths = Math.floor((rem - wholeSec + 1e-6) * 10);
  return `${String(mins).padStart(2, "0")}:${String(wholeSec).padStart(2, "0")}.${tenths}`;
}

export function formatFrameCounter(sec: number): string {
  const frame = Math.max(0, Math.round(sec * STUDIO_FPS));
  return `К:${String(frame).padStart(4, "0")}`;
}

export function pluralizeBeatsUk(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} репліка`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} репліки`;
  }
  return `${count} реплік`;
}

export function buildMockWaveformPeaks(text: string, emotion: Emotion): number[] {
  const seedStr = `${emotion}:${text}`;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const boost = emotion === "angry" || emotion === "shock" ? 0.16 : 0;
  const bars: number[] = [];
  for (let b = 0; b < 20; b++) {
    hash ^= b + 97;
    hash = Math.imul(hash, 16777619);
    const normalized = ((hash >>> 0) % 100) / 100;
    const envelope = Math.sin(((b + 1) / 21) * Math.PI);
    const height = Math.min(
      1,
      Math.max(0.18, 0.22 + normalized * 0.62 * envelope + boost)
    );
    bars.push(Math.round(height * 100) / 100);
  }
  return bars;
}
