import { describe, expect, it } from "bun:test";
import {
  EPISODE_15_DSL,
  STUDIO_CHARACTERS,
  buildScopedLineKey,
  parseEpisodeDsl,
  resolveEpisodeTimeline,
} from "../src";

describe("@syntheframe/dsl — Еп. 15 «Будильник-стрибун» (Рей і Спарк)", () => {
  it("валідується схемою та має 3 сцени лише з наявними персонажами ray/spark", () => {
    const parsed = parseEpisodeDsl(EPISODE_15_DSL);
    expect(parsed.id).toBe("ep_15_alarm_jumper");
    expect(parsed.scenes).toHaveLength(3);

    const castIds = new Set<string>();
    for (const scene of parsed.scenes ?? []) {
      for (const member of scene.cast) {
        castIds.add(typeof member === "string" ? member : member.id);
      }
      // Репліки сцени говорять лише персонажі з касту цієї сцени.
      const sceneCast = new Set(
        scene.cast.map((m) => (typeof m === "string" ? m : m.id))
      );
      for (const line of scene.lines) {
        expect(sceneCast.has(line.who)).toBe(true);
      }
    }
    expect(castIds).toEqual(new Set(["ray", "spark"]));
  });

  it("реєструє Рея і Спарка у фолбек-каталозі STUDIO_CHARACTERS", () => {
    expect(STUDIO_CHARACTERS.find((c) => c.id === "ray")?.nameUk).toBe("Рей");
    expect(STUDIO_CHARACTERS.find((c) => c.id === "spark")?.nameUk).toBe("Спарк");
  });

  it("резолвиться у багатосценний таймлайн зі скоупленими ключами реплік без колізій", () => {
    const timeline = resolveEpisodeTimeline(parseEpisodeDsl(EPISODE_15_DSL));
    expect(timeline.scenes).toHaveLength(3);
    expect(timeline.lines).toHaveLength(12);
    expect(timeline.totalDurationSec).toBeGreaterThan(20);

    const scopedKeys = timeline.lines.map((l) => l.lineId);
    expect(new Set(scopedKeys).size).toBe(scopedKeys.length);
    expect(scopedKeys).toContain(buildScopedLineKey("ep15_s01", "m_l1"));
    expect(scopedKeys).toContain(buildScopedLineKey("ep15_s03", "d_l4"));

    // Усі дії прив'язані до реальних реплік і потрапляють у межі таймлайну.
    for (const act of timeline.acts) {
      expect(act.startSec).toBeGreaterThanOrEqual(0);
      expect(act.endSec).toBeLessThanOrEqual(timeline.totalDurationSec);
    }
  });

  it("використовує лише наявні фони та SFX студії", () => {
    const backgrounds = new Set(["lab_workbench", "lab_kitchen_night", "rooftop_dawn"]);
    const sfx = new Set(["boot_chime", "spring_pop", "whoosh"]);
    for (const scene of EPISODE_15_DSL.scenes ?? []) {
      expect(backgrounds.has(scene.bg)).toBe(true);
      for (const act of scene.acts) {
        if (act.do === "sfx") expect(sfx.has(act.sound)).toBe(true);
        if (act.do === "custom") {
          // Escape hatch завжди має fallback, щоб рендер не впав без пресету.
          expect(act.fallback).toBeDefined();
        }
      }
    }
  });
});
