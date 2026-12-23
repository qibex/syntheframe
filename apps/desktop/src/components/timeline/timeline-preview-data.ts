import type {
  AbsoluteVisemeCue,
  AbsoluteWordTiming,
  ActionDo,
  ResolvedActTiming,
  ResolvedTimeline,
  VisemeCode,
} from "@syntheframe/dsl";
import { buildMockWaveformPeaks } from "../../lib/timeline-mock";

export interface ActTrackColorStyle {
  bgFill: string;
  stroke: string;
  diamond: string;
  text: string;
}

export function getActTrackStyle(doType: ActionDo): ActTrackColorStyle {
  switch (doType) {
    case "cam":
      return {
        bgFill: "#003064",
        stroke: "#3E90FF",
        diamond: "#3E90FF",
        text: "#D6E3FF",
      };
    case "throw":
      return {
        bgFill: "#2B1E0E",
        stroke: "#FFB340",
        diamond: "#FFB340",
        text: "#FFB340",
      };
    case "custom":
      return {
        bgFill: "#241833",
        stroke: "#C084FC",
        diamond: "#C084FC",
        text: "#E9D5FF",
      };
    case "sfx":
      return {
        bgFill: "#0F291A",
        stroke: "#30D158",
        diamond: "#30D158",
        text: "#86EFAC",
      };
    case "move":
    case "prop":
    case "react":
    case "emote":
    default:
      return {
        bgFill: "#0F2633",
        stroke: "#64D2FF",
        diamond: "#64D2FF",
        text: "#BAE6FD",
      };
  }
}

function quickCharViseme(word: string): VisemeCode {
  const ch = word.toLowerCase().replace(/[^а-яіїєґa-z]/g, "")[0] ?? "";
  if ("мбп".includes(ch)) return "A";
  if ("ая".includes(ch)) return "D";
  if (ch === "о") return "E";
  if ("ую".includes(ch)) return "F";
  if ("еєиії".includes(ch)) return "C";
  if ("фв".includes(ch)) return "G";
  if ("лрн".includes(ch)) return "H";
  return "B";
}

export interface TimelineVisualModel {
  waveformSamples: Array<{ timeSec: number; amp: number; isSynced: boolean }>;
  words: AbsoluteWordTiming[];
  visemes: AbsoluteVisemeCue[];
  dslActs: ResolvedActTiming[];
  sfxActs: ResolvedActTiming[];
}

export function buildTimelineVisualModel(
  timeline: ResolvedTimeline,
  totalBars = 96
): TimelineVisualModel {
  const total = Math.max(0.5, timeline.totalDurationSec);

  // 1. Загальний waveform сцени по всіх репліках
  const linePeaksMap = new Map<string, number[]>();
  for (const line of timeline.lines) {
    linePeaksMap.set(
      line.lineId,
      line.waveform && line.waveform.length > 0
        ? line.waveform
        : buildMockWaveformPeaks(line.text, line.emotion)
    );
  }

  const waveformSamples: TimelineVisualModel["waveformSamples"] = [];
  for (let i = 0; i < totalBars; i++) {
    const t = ((i + 0.5) / totalBars) * total;
    const hitLine = timeline.lines.find(
      (l) => t >= l.startSec && t <= l.endSec
    );
    if (!hitLine) {
      waveformSamples.push({ timeSec: t, amp: 0.07, isSynced: false });
      continue;
    }
    const peaks = linePeaksMap.get(hitLine.lineId) ?? [0.3];
    const rel = (t - hitLine.startSec) / Math.max(0.1, hitLine.durationSec);
    const idx = Math.min(peaks.length - 1, Math.floor(rel * peaks.length));
    waveformSamples.push({
      timeSec: t,
      amp: peaks[idx] ?? 0.25,
      isSynced: hitLine.isSynced,
    });
  }

  // 2. Блоки слів (реальні Whisper або рівномірні прев'ю до натискання "Оновити")
  const words: AbsoluteWordTiming[] = [];
  const visemes: AbsoluteVisemeCue[] = [];

  for (const line of timeline.lines) {
    if (line.words.length > 0) {
      words.push(...line.words);
    } else {
      const tokens = line.text.trim().split(/\s+/).filter(Boolean);
      const step = line.durationSec / Math.max(1, tokens.length);
      tokens.forEach((tok, idx) => {
        const s = line.startSec + idx * step;
        const e = s + step * 0.88;
        words.push({
          word: tok,
          startSec: idx * step,
          endSec: idx * step + step * 0.88,
          absStartSec: s,
          absEndSec: e,
        });
      });
    }

    if (line.visemes.length > 0) {
      visemes.push(...line.visemes);
    } else {
      const tokens = line.text.trim().split(/\s+/).filter(Boolean);
      const step = line.durationSec / Math.max(1, tokens.length * 2);
      tokens.forEach((tok, idx) => {
        const s = line.startSec + idx * 2 * step;
        visemes.push(
          {
            value: quickCharViseme(tok),
            startSec: s - line.startSec,
            endSec: s - line.startSec + step * 1.3,
            absStartSec: s,
            absEndSec: s + step * 1.3,
          },
          {
            value: "X",
            startSec: s - line.startSec + step * 1.3,
            endSec: s - line.startSec + step * 2,
            absStartSec: s + step * 1.3,
            absEndSec: s + step * 2,
          }
        );
      });
    }
  }

  return {
    waveformSamples,
    words,
    visemes,
    dslActs: timeline.acts.filter((a) => a.act.do !== "sfx"),
    sfxActs: timeline.acts.filter((a) => a.act.do === "sfx"),
  };
}
