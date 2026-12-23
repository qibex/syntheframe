import { describe, expect, it } from "bun:test";
import {
  EpisodeDslSchema,
  SAMPLE_EPISODE_DSL,
  buildTtsCacheInput,
  estimateEpisodeTokens,
  formatActChipLabel,
  parseEpisodeDsl,
} from "../src";

describe("@syntheframe/dsl — EpisodeDslSchema", () => {
  it("валідує тестовий епізод SAMPLE_EPISODE_DSL", () => {
    const parsed = parseEpisodeDsl(SAMPLE_EPISODE_DSL);
    expect(parsed.id).toBe("ep_14_toaster");
    expect(parsed.lines).toHaveLength(4);
    expect(parsed.acts).toHaveLength(6);
    expect(parsed.scenes).toHaveLength(3);
  });

  it("підтримує мінімальний компактний LLM-формат і підставляє дефолтні поля", () => {
    const compact = {
      id: "ep_01",
      bg: "alley_rain",
      cam: "mid",
      cast: ["kai", "mira"],
      lines: [
        { id: "l1", who: "kai", t: "Де пульт від порталу?" },
        { id: "l2", who: "mira", e: "smug", t: "У моїй кишені." },
      ],
      acts: [
        { at: "l1", do: "move", who: "kai", to: "center" },
        { at: "l1", do: "prop", item: "portal_remote" },
        { at: "l2", do: "react", who: "kai", kind: "flinch" },
        { at: "l2", do: "emote", who: "mira", e: "joy" },
        { at: "after:l1", dt: -0.15, dur: 0.4, do: "sfx", sound: "whoosh" },
      ],
    };

    const parsed = parseEpisodeDsl(compact);
    expect(parsed.lines[0]?.e).toBe("calm");
    expect(parsed.acts[0]?.dt).toBe(0);
    expect(parsed.acts[0]?.dur).toBe(0.6);
    expect(parsed.acts[4]?.dt).toBe(-0.15);
  });

  it("валідує всі 8 типів дій `do` включно з `custom` (preset, hint, fallback)", () => {
    const episode = parseEpisodeDsl({
      id: "ep_all_acts",
      bg: "studio_stage",
      cam: { shot: "wide", zoom: 1.1 },
      cast: [{ id: "kai", slot: "left" }, { id: "mira", slot: "right" }],
      lines: [{ id: "l1", who: "kai", e: "shock", t: "Перевірка всіх дій!" }],
      acts: [
        { at: "start", do: "cam", shot: "zoom_in", target: "kai", zoom: 1.3 },
        { at: "l1", do: "move", who: "kai", to: [120, 40] },
        { at: "l1", do: "throw", from: "kai", to: "mira", item: " wrench", arc: 100 },
        { at: "l1", do: "prop", item: "helmet", op: "attach", who: "mira" },
        { at: "l1", do: "react", who: "mira", kind: "jump" },
        { at: "l1", do: "emote", who: "mira", e: "angry" },
        { at: "after:l1", do: "sfx", sound: "clang", gain: 0.8 },
        {
          at: "after:l1",
          dt: 0.2,
          dur: 1.0,
          do: "custom",
          preset: "hologram_glitch",
          hint: "Голографічне мерехтіння силуету",
          fallback: { do: "react", who: "kai", kind: "shake" },
        },
      ],
    });

    expect(episode.acts).toHaveLength(8);
    expect(formatActChipLabel(episode.acts[0]!)).toBe("cam: zoom_in");
    expect(formatActChipLabel(episode.acts[7]!)).toBe("custom: hologram_glitch");
    expect(estimateEpisodeTokens(episode)).toBeGreaterThan(20);
  });

  it("відхиляє дублікати ID реплік або посилання дії `at` на неіснуючу репліку", () => {
    const brokenAnchor = EpisodeDslSchema.safeParse({
      id: "ep_bad",
      bg: "room",
      cam: "wide",
      cast: ["kai"],
      lines: [{ id: "l1", who: "kai", e: "calm", t: "Привіт" }],
      acts: [{ at: "after:l99", do: "sfx", sound: "pop" }],
    });
    expect(brokenAnchor.success).toBe(false);

    const duplicateLines = EpisodeDslSchema.safeParse({
      id: "ep_dup",
      bg: "room",
      cam: "wide",
      cast: ["kai"],
      lines: [
        { id: "l1", who: "kai", t: "Один" },
        { id: "l1", who: "kai", t: "Два" },
      ],
      acts: [],
    });
    expect(duplicateLines.success).toBe(false);
  });

  it("відхиляє `custom`-дію без обов'язкових полів preset, hint або fallback", () => {
    const missingFallback = EpisodeDslSchema.safeParse({
      id: "ep_custom_bad",
      bg: "room",
      cam: "wide",
      cast: ["kai"],
      lines: [{ id: "l1", who: "kai", t: "Тест" }],
      acts: [{ at: "l1", do: "custom", preset: "spark", hint: "Іскри" }],
    });
    expect(missingFallback.success).toBe(false);
  });

  it("нормалізує вхідний рядок для SHA-256 ключа tts_cache", () => {
    expect(buildTtsCacheInput("  KAI ", "SHOCK", " Привіт! ")).toBe(
      "kai|shock|Привіт!"
    );
  });
});
