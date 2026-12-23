import { describe, expect, it } from "bun:test";
import {
  ARCHITECTURE_SAMPLE_SCENE_JSON,
  normalizeCastEntry,
  normalizeCompactRigV2,
  normalizeCompactSceneDsl,
} from "../src";

describe("@syntheframe/dsl — ARCHITECTURE.md компактний формат", () => {
  it("парсить компактну сцену з аліасами cast, cam.z, emote+fx, move+style та custom object fallback", () => {
    const raw = JSON.parse(ARCHITECTURE_SAMPLE_SCENE_JSON) as unknown;
    const scene = normalizeCompactSceneDsl(raw);

    expect(scene.id).toBe("ep01_s02");
    expect(scene.bg).toBe("room_night_3am");
    expect(scene.cast.length).toBe(3);
    expect(scene.lines.length).toBe(2);
    // Аліаси "k" та "s" розрезолвилися у канонічні ID персонажів
    expect(scene.lines[0]?.who).toBe("kai");
    expect(scene.lines[1]?.who).toBe("unit7");
    expect(scene.lines[1]?.e).toBe("manic");

    expect(scene.acts.length).toBe(4);
    expect(scene.acts[0]?.do).toBe("cam");
    expect(scene.acts[1]?.do).toBe("emote");
    expect(scene.acts[2]?.do).toBe("move");
    expect(scene.acts[3]?.do).toBe("custom");
  });

  it("конвертує компактний rig.json (parts + mouths/{viseme}.png + spring) у CharacterRig", () => {
    const rig = normalizeCompactRigV2({
      id: "kai",
      type: "png_rig",
      ttsVoice: "uk-UA-OstapNeural",
      parts: {
        torso: { src: "torso.png", pivot: [0.5, 0.85], z: 10 },
        head: { src: "head.png", parent: "torso", pivot: [0.5, 0.9], z: 20 },
        hair: { src: "hair.png", parent: "head", pivot: [0.5, 0.3], spring: 0.12, z: 25 },
        arm_R: { src: "arm_r.png", parent: "torso", pivot: [0.2, 0.15], z: 15 },
        mouth: { sprites: "mouths/{viseme}.png", parent: "head", pos: [0, 42], z: 22 },
      },
    });

    expect(rig.id).toBe("kai");
    expect(rig.ttsVoice).toBe("uk-UA-OstapNeural");
    expect(rig.layers.length).toBe(5);
    const hair = rig.layers.find((l) => l.id === "hair");
    expect(hair?.spring?.lagSec).toBe(0.12);
    const mouth = rig.layers.find((l) => l.id === "mouth");
    expect(mouth?.kind).toBe("spritesheet");
    expect(mouth?.offset.y).toBe(42);
  });

  it("зберігає кінематографічні поля композиції сцени (framing, atmosphere, lighting, foreground, cast.y/scale/depth)", () => {
    const scene = normalizeCompactSceneDsl({
      id: "sc_comp_test",
      bg: "lab_workbench",
      cam: { z: 1.08, x: 0, y: 0 },
      framing: "medium",
      atmosphere: "screen_glow",
      lighting: "cyan_rim",
      foreground: "desk_monitors",
      cast: {
        r: { chr: "ray", pos: "L", e: "tired", depth: "mid" },
        s: { chr: "spark", pos: "R", e: "manic", y: 12, scale: 0.95, depth: "front" },
      },
      lines: [
        { id: "l1", who: "r", e: "tired", t: "Четверта ранку." },
        { id: "l2", who: "s", e: "manic", t: "Час рефакторити прод!" },
      ],
      acts: [],
    });

    expect(scene.framing).toBe("medium");
    expect(scene.atmosphere).toBe("screen_glow");
    expect(scene.lighting).toBe("cyan_rim");
    expect(scene.foreground).toBe("desk_monitors");
    const sparkCast = normalizeCastEntry(scene.cast[1]!);
    expect(sparkCast.id).toBe("spark");
    expect(sparkCast.y).toBe(12);
    expect(sparkCast.scale).toBe(0.95);
    expect(sparkCast.depth).toBe("front");
  });
});
