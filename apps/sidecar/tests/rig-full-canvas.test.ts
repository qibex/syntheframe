import { describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  CharacterRigSchema,
  createBoxPlacement,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  isFullCanvasImageRatio,
  validateCharacterRig,
} from "@syntheframe/dsl";
import { createCharacterAssetsOnDisk } from "../src/services/asset-storage";

function fakePng(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

describe("автодетекція 2:3 та full_canvas у sidecar", () => {
  it("визначає співвідношення PNG із заголовка", () => {
    expect(isFullCanvasImageRatio(fakePng(400, 600))).toBe(true);
    expect(isFullCanvasImageRatio(fakePng(200, 300))).toBe(true);
    expect(isFullCanvasImageRatio(fakePng(100, 100))).toBe(false);
    expect(isFullCanvasImageRatio(new Uint8Array([1, 2, 3]))).toBe(false);
  });

  it("вмикає full_canvas для шарів і слотів міміки при завантаженні 2:3", async () => {
    const assetsDir = mkdtempSync(join(tmpdir(), "sf-full-canvas-"));
    try {
      const placement = createDefaultMimicryPlacement();
      placement.head = createBoxPlacement(40, 30, 120, 140);
      placement.brows = createBoxPlacement(62, 70, 76, 20);
      placement.eyes = createBoxPlacement(66, 88, 68, 34);
      placement.mouth = createBoxPlacement(74, 120, 52, 30);
      placement.fx = createBoxPlacement(10, 10, 20, 20);

      const uploads: Array<[string, string, [number, number]]> = [
        ["torso.png", "layer:torso", [400, 600]],
        ["head_base.png", "layer:head_base", [400, 600]],
        ["arm_left.png", "layer:arm_left", [100, 100]],
        ["calm.png", "eyes:calm", [400, 600]],
        ["joy.png", "brows:joy", [300, 450]],
        ["D.png", "mouth:D", [100, 100]],
        ["E.png", "mouth:E", [200, 300]],
        ["spark.png", "fx:spark", [400, 600]],
      ];
      const slotMap: Record<string, string> = {};
      const files = uploads.map(([name, slot, [w, h]]) => {
        slotMap[name] = slot;
        return new File([fakePng(w, h).buffer as ArrayBuffer], name, {
          type: "image/png",
        });
      });

      const result = await createCharacterAssetsOnDisk(assetsDir, {
        id: "auto_full",
        nameUk: "Авто Повне",
        format: "png",
        archetype: "human",
        ttsVoice: "uk-UA-OstapNeural",
        proceduralFallback: true,
        mimicryPlacement: placement,
        layerDefs: [
          { id: "torso", labelUk: "Торс", parent: null, zIndex: 10 },
          { id: "head_base", labelUk: "Голова", parent: "torso", zIndex: 12 },
          { id: "arm_left", labelUk: "Рука", parent: "torso", zIndex: 8 },
        ],
        slotMap,
        files,
      });

      const full = createFullCanvasPlacement();
      expect(result.rig.mimicry?.placement).toEqual({
        head: full,
        brows: full,
        eyes: full,
        mouth: full,
        fx: full,
      });
      expect(result.rig.mimicry?.fxByKey.spark).toContain("spark.png");
      for (const url of [
        result.rig.mimicry?.fxByKey.spark,
        ...Object.values(result.rig.mimicry?.eyesByEmotion ?? {}),
        ...Object.values(result.rig.mimicry?.browsByEmotion ?? {}),
        ...Object.values(result.rig.mimicry?.mouthByViseme ?? {}),
      ]) {
        expect(url).toMatch(/^\/api\/media\/assets\/characters\/auto_full\//);
      }
      expect(result.rig.mimicry?.eyesByEmotion.calm).toContain("calm.png");
      expect(result.rig.mimicry?.browsByEmotion.joy).toContain("joy.png");
      expect(result.rig.mimicry?.mouthByViseme.D).toContain("d.png");

      const byId = new Map(result.rig.layers.map((l) => [l.id, l]));
      expect(byId.get("torso")?.place).toEqual({ x: 0, y: 0, width: 200, height: 300 });
      expect(byId.get("head_base")?.place).toEqual({ x: 0, y: 0, width: 200, height: 300 });
      expect(byId.get("arm_left")?.place).toBeUndefined();

      expect(validateCharacterRig(result.rig).valid).toBe(true);
    } finally {
      rmSync(assetsDir, { recursive: true, force: true });
    }
  });

  it("перевіряє анатомічні півоти та валідність ригів ray, mira і spark", () => {
    const repoRoot = resolve(import.meta.dir, "../../..");
    for (const id of ["ray", "mira", "spark"]) {
      const rigPath = join(repoRoot, "workspace/assets/characters", id, "rig.json");
      if (!existsSync(rigPath)) continue;
      const rig = CharacterRigSchema.parse(JSON.parse(readFileSync(rigPath, "utf8")));
      expect(validateCharacterRig(rig).valid).toBe(true);

      const byId = new Map(rig.layers.map((l) => [l.id, l]));
      for (const layer of rig.layers) {
        expect(layer.pivot.x).toBeGreaterThan(0);
        expect(layer.pivot.x).toBeLessThan(rig.viewBox.width);
        expect(layer.pivot.y).toBeGreaterThan(0);
        expect(layer.pivot.y).toBeLessThan(rig.viewBox.height);
        if (layer.src) {
          expect(layer.src.startsWith(`/api/media/assets/characters/${id}/`)).toBe(true);
        }
      }

      const torso = byId.get("torso");
      const armLU = byId.get("arm_left_upper");
      const armRU = byId.get("arm_right_upper");
      if (torso && armLU && armRU) {
        expect(armLU.pivot.x).toBeLessThan(torso.pivot.x);
        expect(armRU.pivot.x).toBeGreaterThan(torso.pivot.x);
      }
    }
  });
});
