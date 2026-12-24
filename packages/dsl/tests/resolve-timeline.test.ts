import { describe, expect, it } from "bun:test";
import {
  applyActDt,
  MIN_VIDEO_DURATION_SEC,
  buildScopedLineKey,
  computeDraggedActDt,
  resolveEpisodeTimeline,
  resolveTimeline,
  type Act,
  type EpisodeDsl,
  type Line,
} from "../src";

describe("@syntheframe/dsl — resolveTimeline", () => {
  const lines: Line[] = [
    { id: "l1", who: "kai", e: "shock", t: "Перша репліка Кая" },
    { id: "l2", who: "mira", e: "smug", t: "Друга репліка Міри" },
    { id: "l3", who: "unit7", e: "angry", t: "Третя репліка робота" },
  ];

  const acts: Act[] = [
    { id: "a_start", at: "start", dt: 0.1, dur: 0.5, do: "cam", shot: "wide" },
    { id: "a_l1", at: "l1", dt: 0.3, dur: 0.7, do: "cam", shot: "zoom_in", target: "kai" },
    { id: "a_after_l2", at: "after:l2", dt: 0.25, dur: 0.6, do: "move", who: "mira", to: "center" },
    { id: "a_neg_dt", at: "l1", dt: -0.5, dur: 0.4, do: "sfx", sound: "whoosh", gain: 1 },
    { id: "a_end", at: "end", dt: 0.1, dur: 0.8, do: "sfx", sound: "outro", gain: 0.8 },
  ];

  it("перетворює відносні якорі DSL (l1, dt: 0.3, after:l2, start, end) у точні секунди з реальних тривалостей .wav", () => {
    const resolved = resolveTimeline(
      { lines, acts },
      {
        fps: 24,
        lineGapSec: 0.2,
        audioByLineId: {
          l1: {
            durationSec: 2.4,
            words: [
              { word: "Перша", startSec: 0.05, endSec: 0.7 },
              { word: "репліка", startSec: 0.75, endSec: 1.5 },
            ],
            visemes: [
              { value: "A", startSec: 0.05, endSec: 0.2 },
              { value: "D", startSec: 0.2, endSec: 0.7 },
            ],
          },
          l2: 3.1,
          l3: 1.8,
        },
      }
    );

    // l1: 0.0 -> 2.4, gap 0.2 => l2: 2.6 -> 5.7, gap 0.2 => l3: 5.9 -> 7.7
    expect(resolved.lines[0]?.startSec).toBe(0);
    expect(resolved.lines[0]?.endSec).toBe(2.4);
    expect(resolved.lines[1]?.startSec).toBe(2.6);
    expect(resolved.lines[1]?.endSec).toBe(5.7);
    expect(resolved.lines[2]?.startSec).toBe(5.9);
    expect(resolved.lines[2]?.endSec).toBe(7.7);

    // Перевірка зміщення абсолютних таймкодів слів та візем
    expect(resolved.lines[0]?.words[1]?.absStartSec).toBe(0.75);
    expect(resolved.lines[0]?.visemes[1]?.value).toBe("D");

    // Перевірка якорів дій:
    // a_start: 0 + 0.1 = 0.1
    expect(resolved.acts[0]?.startSec).toBe(0.1);
    // a_l1: l1.start(0) + 0.3 = 0.3, end = 1.0
    expect(resolved.acts[1]?.startSec).toBe(0.3);
    expect(resolved.acts[1]?.endSec).toBe(1.0);
    // a_after_l2: l2.end(5.7) + 0.25 = 5.95, end = 6.55
    expect(resolved.acts[2]?.startSec).toBe(5.95);
    expect(resolved.acts[2]?.endSec).toBe(6.55);
    // a_neg_dt: clamp(0 - 0.5) = 0
    expect(resolved.acts[3]?.startSec).toBe(0);
    // a_end: linesEnd(7.7) + 0.1 = 7.8, end = 8.6 => розширює totalDurationSec до 8.6
    expect(resolved.acts[4]?.startSec).toBe(7.8);
    expect(resolved.totalDurationSec).toBe(8.6);
    expect(resolved.totalFrames).toBe(Math.ceil(8.6 * 24));

    // Перевірка drag-and-drop кейфрейму: перетягування a_after_l2 (anchorBase = 5.7) на 6.1с => dt = 0.4
    const dragged = computeDraggedActDt({
      pointerTimeSec: 6.1,
      resolvedAct: resolved.acts[2]!,
      timeline: resolved,
      snapToWords: false,
    });
    expect(dragged.nextDt).toBe(0.4);
    expect(dragged.snappedStartSec).toBe(6.1);

    // Перевірка прив'язки (Snap) до початку слова "репліка" (0.75с) для a_l1 (anchorBase = 0)
    const snapped = computeDraggedActDt({
      pointerTimeSec: 0.79,
      resolvedAct: resolved.acts[1]!,
      timeline: resolved,
      snapToWords: true,
      snapThresholdSec: 0.08,
    });
    expect(snapped.snappedToAnchor).toBe(true);
    expect(snapped.snappedStartSec).toBe(0.75);
    expect(snapped.nextDt).toBe(0.75);
  });

  it("applyActDt записує новий dt у сцену, а resolveTimeline одразу перераховує старт дії", () => {
    const scene = { lines, acts };
    const updated = applyActDt(scene, 2, 0.4);
    expect(updated.acts[2]?.dt).toBe(0.4);
    expect(scene.acts[2]?.dt).toBe(0.25);
    const resolved = resolveTimeline(updated, {
      audioByLineId: { l1: 2.4, l2: 3.1, l3: 1.8 },
    });
    // l2.end = 5.7 + новий dt 0.4 = 6.1
    expect(resolved.acts[2]?.startSec).toBe(6.1);
  });

  it("resolveEpisodeTimeline добирає outro-tail до мінімальної тривалості 61с, а довший контент не обрізає", () => {
    const shortEp: EpisodeDsl = {
      id: "ep_short",
      title: "Короткий епізод",
      bg: "lab_workbench",
      cam: "wide",
      cast: [{ id: "kai", slot: "center", flip: false }],
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Коротка репліка" }],
      acts: [],
    };
    const shortTl = resolveEpisodeTimeline(shortEp, {
      audioByLineId: { l1: 5.0 },
      minDurationSec: MIN_VIDEO_DURATION_SEC,
    });
    expect(MIN_VIDEO_DURATION_SEC).toBe(61);
    expect(shortTl.naturalDurationSec).toBe(5);
    expect(shortTl.totalDurationSec).toBe(61);
    expect(shortTl.outroStartSec).toBe(5);
    expect(shortTl.outroDurationSec).toBe(56);
    expect(shortTl.totalFrames).toBe(Math.ceil(61 * 24));

    const longEp: EpisodeDsl = {
      ...shortEp,
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Довга репліка" }],
    };
    const longTl = resolveEpisodeTimeline(longEp, {
      audioByLineId: { l1: 70 },
      minDurationSec: MIN_VIDEO_DURATION_SEC,
    });
    expect(longTl.naturalDurationSec).toBe(70);
    expect(longTl.totalDurationSec).toBe(70);
    expect(longTl.outroStartSec).toBeUndefined();
    expect(longTl.outroDurationSec).toBe(0);
    expect(longTl.totalFrames).toBe(Math.ceil(70 * 24));
  });

  it("resolveEpisodeTimeline зберігає межі сцен (bg/cast/cam) і простір імен для однакових line.id між сценами", () => {
    const ep: EpisodeDsl = {
      id: "ep_multi",
      title: "Багатосценна серія",
      bg: "lab_workbench",
      cam: "wide",
      cast: [{ id: "kai", slot: "left", flip: false }],
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Сцена 1" }],
      acts: [],
      scenes: [
        {
          id: "sc_01",
          title: "Сцена 1",
          bg: "lab_workbench",
          cam: "wide",
          cast: [{ id: "kai", slot: "left", flip: false }],
          lines: [{ id: "l1", who: "kai", e: "calm", t: "Привіт із першої сцени" }],
          acts: [{ id: "a1", at: "l1", dt: 0.2, dur: 0.5, do: "cam", shot: "zoom_in" }],
        },
        {
          id: "sc_02",
          title: "Сцена 2",
          bg: "rooftop_dawn",
          cam: { shot: "close", zoom: 1.25, x: 0, y: 0 },
          cast: [{ id: "mira", slot: "right", flip: true }],
          lines: [{ id: "l1", who: "mira", e: "joy", t: "Привіт із другої сцени" }],
          acts: [{ id: "a1", at: "l1", dt: 0.1, dur: 0.4, do: "sfx", sound: "whoosh", gain: 1 }],
        },
      ],
    };

    const tl = resolveEpisodeTimeline(ep, {
      fps: 24,
      sceneGapSec: 0.25,
      audioByLineId: {
        [buildScopedLineKey("sc_01", "l1")]: 2.0,
        [buildScopedLineKey("sc_02", "l1")]: 3.0,
      },
    });

    expect(tl.scenes).toHaveLength(2);
    expect(tl.scenes[0]?.scene.bg).toBe("lab_workbench");
    expect(tl.scenes[1]?.scene.bg).toBe("rooftop_dawn");
    expect(tl.scenes[0]?.startSec).toBe(0);
    expect(tl.scenes[0]?.endSec).toBe(2.0);
    expect(tl.scenes[1]?.startSec).toBe(2.25);
    expect(tl.scenes[1]?.endSec).toBe(5.25);

    expect(tl.lines.map((l) => l.lineId)).toEqual(["sc_01::l1", "sc_02::l1"]);
    expect(tl.lines[1]?.startSec).toBe(2.25);
    expect(tl.acts[0]?.startSec).toBe(0.2);
    expect(tl.acts[1]?.startSec).toBe(2.35);
    expect(tl.totalDurationSec).toBe(5.25);
  });
});
