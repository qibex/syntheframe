import { describe, expect, it } from "bun:test";
import {
  DIRECTOR_ZOOM,
  directSceneCamera,
  parseEpisodeDsl,
  resolveEpisodeTimeline,
  resolvePoseForEmotion,
  resolveSceneFraming,
  resolveTimeline,
  type Act,
  type Line,
} from "../src";

const dialogueLines: Line[] = [
  { id: "l1", who: "kai", e: "calm", t: "Перша репліка" },
  { id: "l2", who: "mira", e: "shock", t: "Шокована репліка Міри" },
  { id: "l3", who: "mira", e: "smug", t: "Довга самовдоволена репліка тієї самої Міри" },
];

describe("Auto-Director — directSceneCamera", () => {
  it("генерує загальний план на старті сцени та shot/reverse shot при зміні спікера", () => {
    const acts = directSceneCamera({
      lines: dialogueLines.map((l, i) => ({
        ...l,
        durationSec: [2.0, 1.5, 3.2][i]!,
      })),
      framing: "medium",
    });

    // Старт сцени: короткий загальний план.
    const establishing = acts.find((a) => a.at === "start");
    expect(establishing?.shot).toBe("wide");
    expect(establishing?.zoom).toBe(1.05);
    expect(establishing?.dur).toBe(0.8);

    // Перша репліка: наїзд на спікера.
    const first = acts.find((a) => a.at === "l1" && a.shot === "zoom_in");
    expect(first?.target).toBe("kai");
    expect(first?.zoom).toBe(DIRECTOR_ZOOM.medium.speaker);

    // Зміна спікера kai → mira: whip на того, хто говорить; репліка shock —
    // емоційний наїзд перекриває базовий зум і тривалість whip-а.
    const reverse = acts.find((a) => a.at === "l2" && a.shot === "whip");
    expect(reverse?.target).toBe("mira");
    expect(reverse?.zoom).toBe(DIRECTOR_ZOOM.medium.emotional);
    expect(reverse?.dur).toBe(0.3);
  });

  it("емоційний акцент shock дає різкий наїзд і мікро-тряску камери", () => {
    const acts = directSceneCamera({
      lines: dialogueLines.map((l, i) => ({
        ...l,
        durationSec: [2.0, 1.5, 3.2][i]!,
      })),
      framing: "wide",
    });

    const emotionalZoom = acts.find(
      (a) => a.at === "l2" && a.zoom === DIRECTOR_ZOOM.wide.emotional
    );
    expect(emotionalZoom).toBeDefined();

    const shake = acts.find((a) => a.at === "l2" && a.shot === "shake");
    expect(shake?.dur).toBe(0.25);
  });

  it("довга репліка отримує повільний push-in (+4% зуму)", () => {
    const acts = directSceneCamera({
      lines: dialogueLines.map((l, i) => ({
        ...l,
        durationSec: [2.0, 1.5, 3.2][i]!,
      })),
      framing: "medium",
    });

    const push = acts.find((a) => a.at === "l3" && a.shot === "zoom");
    expect(push).toBeDefined();
    expect(push?.target).toBe("mira");
    expect(push?.zoom).toBeGreaterThan(DIRECTOR_ZOOM.medium.emotional);
    expect(push?.dur).toBeGreaterThan(2.5);
  });

  it("не генерує камеру для репліки з ручною cam-дією", () => {
    const manualActs: Act[] = [
      { id: "m1", at: "l2", dt: 0, dur: 0.5, do: "cam", shot: "zoom_in", target: "mira" },
    ];
    const acts = directSceneCamera({
      lines: dialogueLines.map((l, i) => ({
        ...l,
        durationSec: [2.0, 1.5, 3.2][i]!,
      })),
      manualActs,
    });

    // Для l2 авто-камери немає (ручна присутня), для інших — є.
    expect(acts.some((a) => a.at === "l2")).toBe(false);
    expect(acts.some((a) => a.at === "l1")).toBe(true);
  });

  it("zoom залежить від framing сцени", () => {
    const lines = dialogueLines.map((l) => ({ ...l, durationSec: 1.0 }));
    const wide = directSceneCamera({ lines, framing: "wide" });
    const closeup = directSceneCamera({ lines, framing: "closeup" });
    const wideZoom = wide.find((a) => a.at === "l1" && a.target)?.zoom;
    const closeupZoom = closeup.find((a) => a.at === "l1" && a.target)?.zoom;
    expect(wideZoom).toBeGreaterThan(closeupZoom!);
  });
});

describe("Auto-Director — інтеграція в resolveTimeline", () => {
  it("directedActs окремі від ручних acts і не ламають їх індекси/тривалість", () => {
    const manualActs: Act[] = [
      { id: "a1", at: "l1", dt: 0.1, dur: 0.5, do: "sfx", sound: "whoosh", gain: 1 },
    ];
    const resolved = resolveTimeline(
      { lines: dialogueLines, acts: manualActs },
      { audioByLineId: { l1: 2.4, l2: 3.1, l3: 1.8 } }
    );

    expect(resolved.acts).toHaveLength(1);
    expect(resolved.acts[0]?.id).toBe("a1");
    expect(resolved.directedActs!.length).toBeGreaterThan(0);
    expect(resolved.directedActs!.every((a) => a.act.do === "cam")).toBe(true);
    // Тривалість сцени визначають репліки/ручні дії, авто-камера не розтягує таймлайн.
    expect(resolved.totalDurationSec).toBe(resolved.lines[2]!.endSec);
  });

  it("autoDirector: false вимикає авто-камеру сцени", () => {
    const resolved = resolveTimeline({
      lines: dialogueLines,
      acts: [],
      autoDirector: false,
    });
    expect(resolved.directedActs).toEqual([]);
  });

  it("resolveEpisodeTimeline скоупить directedActs по сценах", () => {
    const tl = resolveEpisodeTimeline({
      id: "ep_ad",
      bg: "lab_workbench",
      cam: "wide",
      cast: [{ id: "kai", slot: "left", flip: false }],
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Топ-левел" }],
      acts: [],
      scenes: [
        {
          id: "sc_a",
          bg: "lab_workbench",
          cam: "wide",
          cast: [{ id: "kai", slot: "left", flip: false }],
          lines: [{ id: "l1", who: "kai", e: "calm", t: "Сцена A" }],
          acts: [],
        },
        {
          id: "sc_b",
          bg: "rooftop_dawn",
          cam: "wide",
          cast: [{ id: "mira", slot: "right", flip: true }],
          lines: [{ id: "l1", who: "mira", e: "joy", t: "Сцена B" }],
          acts: [],
        },
      ],
    });
    expect(tl.directedActs!.length).toBeGreaterThan(0);
    expect(tl.directedActs!.every((a) => a.sceneId)).toBe(true);
    expect(tl.directedActs!.some((a) => a.id.startsWith("sc_b::"))).toBe(true);
  });
});

describe("DSL — framing, cutaway, emotionToPose", () => {
  it("framing за замовчуванням medium, явно заданий зберігається", () => {
    expect(resolveSceneFraming({})).toBe("medium");
    expect(resolveSceneFraming({ framing: "closeup" })).toBe("closeup");

    const parsed = parseEpisodeDsl({
      id: "ep_framing",
      bg: "lab_workbench",
      cam: "wide",
      framing: undefined,
      cast: ["kai"],
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Привіт" }],
      acts: [],
      scenes: [
        {
          id: "s1",
          bg: "rooftop_dawn",
          cam: "wide",
          framing: "wide",
          cast: ["kai"],
          lines: [{ id: "l1", who: "kai", e: "shock", t: "Кадр широкий" }],
          acts: [
            { id: "c1", at: "l1", dt: 0.2, dur: 2.0, do: "cutaway", assetId: "coffee_explosion", transition: "glitch" },
          ],
        },
      ],
    });
    expect(parsed.scenes?.[0]?.framing).toBe("wide");
    expect(parsed.scenes?.[0]?.autoDirector).toBeUndefined();
    const cutaway = parsed.scenes?.[0]?.acts[0];
    expect(cutaway?.do).toBe("cutaway");
    if (cutaway?.do === "cutaway") {
      expect(cutaway.assetId).toBe("coffee_explosion");
      expect(cutaway.transition).toBe("glitch");
    }
  });

  it("resolvePoseForEmotion: явна поза > мапінг ригу > дефолт студії", () => {
    const rig = { emotionToPose: { tired: "custom_slouch" } };
    expect(resolvePoseForEmotion(rig, "tired")).toBe("custom_slouch");
    expect(resolvePoseForEmotion(rig, "shock")).toBe("hands_up");
    expect(resolvePoseForEmotion(rig, "shock", "point")).toBe("point");
    expect(resolvePoseForEmotion({}, "unknown_emotion")).toBe("stand");
  });
});
