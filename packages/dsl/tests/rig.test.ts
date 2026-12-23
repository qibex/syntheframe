import { describe, expect, it } from "bun:test";
import {
  CharacterRigSchema,
  DEFAULT_CHARACTER_RIGS,
  DEFAULT_MIMICRY_PLACEMENT,
  createBoxPlacement,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  getDefaultRigById,
  resolveFaceSlotPlacement,
  syncMimicryPlacementToHead,
  validateCharacterRig,
} from "../src";

describe("@syntheframe/dsl — CharacterRigSchema та валідатор шарів", () => {
  it("валідує всі готові гібридні риги kai, mira, unit7 та pip (head, mouth_A..X, eyes_blink, spring)", () => {
    for (const id of ["kai", "mira", "unit7", "pip"]) {
      const rig = CharacterRigSchema.parse(getDefaultRigById(id));
      const report = validateCharacterRig(rig);
      expect(report.valid).toBe(true);
      expect(report.hasHead).toBe(true);
      expect(report.hasEyesBlink).toBe(true);
      expect(report.hasMouthAll).toBe(true);
      expect(report.missingLayers).toHaveLength(0);
      expect(rig.layers.some((l) => Boolean(l.spring))).toBe(true);
    }
  });

  it("виявляє відсутні шари eyes_blink та віземи mouth_F,G,H у незавершеному ригу", () => {
    const base = DEFAULT_CHARACTER_RIGS.find((r) => r.id === "pip")!;
    const incomplete = {
      ...base,
      mouthVisemes: ["A", "B", "C", "D", "E", "X"] as typeof base.mouthVisemes,
      hasEyesBlink: false,
      layers: base.layers.map((l) =>
        l.id === "eyes"
          ? {
              ...l,
              spritesheet: l.spritesheet
                ? {
                    ...l.spritesheet,
                    frames: { eyes_open: { col: 0, row: 0 } },
                  }
                : undefined,
            }
          : l.id === "mouth"
            ? {
                ...l,
                spritesheet: l.spritesheet
                  ? {
                      ...l.spritesheet,
                      frames: {
                        mouth_A: { col: 0, row: 0 },
                        mouth_B: { col: 1, row: 0 },
                        mouth_C: { col: 2, row: 0 },
                        mouth_D: { col: 3, row: 0 },
                        mouth_E: { col: 4, row: 0 },
                        mouth_X: { col: 8, row: 0 },
                      },
                    }
                  : undefined,
              }
            : l
      ),
    };
    const report = validateCharacterRig(incomplete);
    expect(report.valid).toBe(false);
    expect(report.hasHead).toBe(true);
    expect(report.hasEyesBlink).toBe(false);
    expect(report.hasMouthAll).toBe(false);
    expect(report.missingVisemes).toEqual(["F", "G", "H"]);
  });

  it("виявляє зламане посилання parent у дереві шарів", () => {
    const kai = getDefaultRigById("kai");
    const broken = {
      ...kai,
      layers: kai.layers.map((l) =>
        l.id === "hair" ? { ...l, parent: "missing_parent" } : l
      ),
    };
    const report = validateCharacterRig(broken);
    expect(report.valid).toBe(false);
    expect(report.brokenParents).toContain("hair -> missing_parent");
  });

  it("типово заповнює placement голови/міміки, зберігає layer.place і відхиляє невалідні рамки", () => {
    const kai = CharacterRigSchema.parse({
      ...getDefaultRigById("kai"),
      mimicry: { proceduralFallback: true },
    });
    expect(kai.mimicry?.placement).toEqual(DEFAULT_MIMICRY_PLACEMENT);

    const custom = createDefaultMimicryPlacement();
    custom.eyes = createBoxPlacement(10, 20, 30, 40);
    const layerPlace = { x: 62, y: 70, width: 76, height: 20 };
    const withPlacement = CharacterRigSchema.parse({
      ...kai,
      layers: kai.layers.map((l) =>
        l.id === "torso" ? { ...l, place: layerPlace } : l
      ),
      mimicry: { ...kai.mimicry, placement: custom },
    });
    expect(withPlacement.mimicry?.placement.eyes).toEqual(custom.eyes);
    expect(withPlacement.layers.find((l) => l.id === "torso")?.place).toEqual(
      layerPlace
    );

    expect(() =>
      CharacterRigSchema.parse({
        ...kai,
        mimicry: {
          ...kai.mimicry,
          placement: {
            ...custom,
            eyes: { ...custom.eyes, w: 0 },
          },
        },
      })
    ).toThrow();
  });

  it("синхронізує очі/брови/рот при масштабуванні рамки голови", () => {
    const previous = createDefaultMimicryPlacement();
    previous.head = createFullCanvasPlacement();
    previous.eyes = createBoxPlacement(68, 88, 64, 30);
    previous.brows = createBoxPlacement(68, 76, 64, 24);
    previous.mouth = createBoxPlacement(78, 114, 44, 26);
    previous.fx = createFullCanvasPlacement();

    const next = {
      ...previous,
      head: createBoxPlacement(65, 35, 70, 105),
    };
    const synced = syncMimicryPlacementToHead(previous, next, {
      width: 200,
      height: 300,
    });

    expect(synced.eyes).toEqual(createBoxPlacement(88.8, 65.8, 22.4, 10.5));
    expect(synced.brows).toEqual(createBoxPlacement(88.8, 61.6, 22.4, 8.4));
    expect(synced.mouth).toEqual(createBoxPlacement(92.3, 74.9, 15.4, 9.1));
    expect(synced.fx).toEqual(createFullCanvasPlacement());

    const unchanged = syncMimicryPlacementToHead(synced, synced, {
      width: 200,
      height: 300,
    });
    expect(unchanged).toEqual(synced);
  });

  it("підтримує full_canvas, нормалізує старий placement ширини/висоти та обчислює прямокутник", () => {
    const full = createFullCanvasPlacement();
    const resolved = resolveFaceSlotPlacement(full, DEFAULT_MIMICRY_PLACEMENT.eyes, {
      width: 200,
      height: 300,
    });
    expect(resolved).toEqual({ x: 0, y: 0, width: 200, height: 300 });

    const box = createBoxPlacement(10, 20, 30, 40);
    expect(
      resolveFaceSlotPlacement(box, DEFAULT_MIMICRY_PLACEMENT.eyes, {
        width: 200,
        height: 300,
      })
    ).toEqual({ x: 10, y: 20, width: 30, height: 40 });

    const parsed = CharacterRigSchema.parse({
      ...getDefaultRigById("kai"),
      mimicry: {
        placement: {
          head: { x: 40, y: 30, width: 120, height: 140 },
          brows: { mode: "box", x: 62, y: 70, w: 76, h: 20 },
          eyes: { mode: "full_canvas" },
          mouth: { x: 74, y: 120, width: 52, height: 30 },
        },
      },
    });
    expect(parsed.mimicry?.placement.head).toEqual(
      createBoxPlacement(40, 30, 120, 140)
    );
    expect(parsed.mimicry?.placement.brows).toEqual(
      createBoxPlacement(62, 70, 76, 20)
    );
    expect(parsed.mimicry?.placement.eyes).toEqual(full);
    expect(parsed.mimicry?.placement.mouth).toEqual(
      createBoxPlacement(74, 120, 52, 30)
    );
    expect(parsed.mimicry?.fxByKey).toEqual({});
  });
});
