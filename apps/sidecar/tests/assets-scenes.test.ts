import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BackgroundMeta, CharacterRig, SceneDsl } from "@syntheframe/dsl";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";

describe("@syntheframe/sidecar — Персонажі, Фони та Сцени", () => {
  it("створює персонажа з файлами шарів, оновлює rig.json, завантажує фон із ambientTint, блокує path traversal та додає/оновлює сцену", async () => {
    const testAssetsDir = `/tmp/sf-assets-test-${Date.now()}`;
    process.env.SYNTHEFRAME_ASSETS_DIR = testAssetsDir;

    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    try {
      // 1. POST /api/assets/characters (multipart/form-data)
      const charForm = new FormData();
      charForm.append("nameUk", "Еш");
      charForm.append("id", "ash");
      charForm.append("format", "png");
      charForm.append("archetype", "human");
      charForm.append("ttsVoice", "uk-UA-OstapNeural");
      charForm.append(
        "files",
        new File(["<svg></svg>"], "head.svg", { type: "image/svg+xml" })
      );
      charForm.append(
        "files",
        new File(["<svg></svg>"], "torso.svg", { type: "image/svg+xml" })
      );
      charForm.append(
        "files",
        new File(["<svg></svg>"], "mouth_A.svg", { type: "image/svg+xml" })
      );
      charForm.append(
        "files",
        new File(["<svg></svg>"], "eyes_blink.svg", { type: "image/svg+xml" })
      );

      const createCharRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/characters", {
          method: "POST",
          body: charForm,
        })
      );
      expect(createCharRes.status).toBe(201);
      const createdChar = (await createCharRes.json()) as {
        ok: boolean;
        rig: CharacterRig;
        validation: { hasHead: boolean; hasTorso: boolean; hasEyesBlink: boolean };
        savedFiles: string[];
      };
      expect(createdChar.ok).toBe(true);
      expect(createdChar.rig.id).toBe("ash");
      expect(createdChar.rig.ttsVoice).toBe("uk-UA-OstapNeural");
      expect(createdChar.validation.hasHead).toBe(true);
      expect(createdChar.validation.hasTorso).toBe(true);
      expect(createdChar.validation.hasEyesBlink).toBe(true);
      expect(createdChar.savedFiles.length).toBe(4);
      expect(existsSync(join(testAssetsDir, "characters", "ash", "rig.json"))).toBe(true);

      // 2. PUT /api/assets/characters/:id/rig
      const updatedRig: CharacterRig = {
        ...createdChar.rig,
        ttsVoice: "uk-UA-PolinaNeural",
        layers: createdChar.rig.layers.map((l) =>
          l.id === "head"
            ? { ...l, pivot: { x: 82, y: 120 } }
            : l.id === "torso"
              ? { ...l, place: { x: 30, y: 120, width: 140, height: 150 } }
              : l
        ),
      };
      const putRigRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/characters/ash/rig", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rig: updatedRig }),
        })
      );
      expect(putRigRes.status).toBe(200);
      const diskRig = JSON.parse(
        readFileSync(join(testAssetsDir, "characters", "ash", "rig.json"), "utf8")
      ) as CharacterRig;
      expect(diskRig.ttsVoice).toBe("uk-UA-PolinaNeural");
      expect(diskRig.layers.find((l) => l.id === "torso")?.place).toEqual({
        x: 30,
        y: 120,
        width: 140,
        height: 150,
      });

      // 3. POST /api/assets/backgrounds
      const bgForm = new FormData();
      bgForm.append("nameUk", "Кімната о 3-й ночі");
      bgForm.append("id", "room_night_3am");
      bgForm.append("ambientTint", "#1A2244");
      bgForm.append("tintOpacity", "0.25");
      bgForm.append(
        "file",
        new File(["<svg xmlns='http://www.w3.org/2000/svg'></svg>"], "bg.svg", {
          type: "image/svg+xml",
        })
      );
      const createBgRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/backgrounds", {
          method: "POST",
          body: bgForm,
        })
      );
      expect(createBgRes.status).toBe(201);
      const createdBg = (await createBgRes.json()) as {
        ok: boolean;
        id: string;
        meta: BackgroundMeta;
      };
      expect(createdBg.ok).toBe(true);
      expect(createdBg.id).toBe("room_night_3am");
      expect(createdBg.meta.ambientTint).toBe("#1A2244");

      // 4. GET /api/media/assets/... (безпечна роздача + захист від path traversal)
      const mediaOk = await handler(
        new Request(`http://127.0.0.1:4317${createdBg.meta.filePath}`)
      );
      expect(mediaOk.status).toBe(200);
      expect(mediaOk.headers.get("Content-Type")).toContain("image/svg+xml");

      const traversalRes = await handler(
        new Request(
          "http://127.0.0.1:4317/api/media/assets/%2e%2e/%2e%2e/etc/passwd"
        )
      );
      expect([403, 404]).toContain(traversalRes.status);

      // 5. POST /api/episodes/:episodeId/scenes (порожня нова сцена)
      const createSceneRes = await handler(
        new Request("http://127.0.0.1:4317/api/episodes/ep_14_toaster/scenes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "ep14_s03",
            title: "Сцена 03 — Нічний фінал",
            bg: "room_night_3am",
            cam: { shot: "wide", zoom: 1.05, x: 0, y: 0 },
            cast: [
              { id: "ash", slot: "left", face: "right", e: "calm" },
              { id: "kai", slot: "OFF_R", face: "left", e: "shock" },
            ],
            lines: [],
            acts: [],
          }),
        })
      );
      expect(createSceneRes.status).toBe(201);
      const createdScene = (await createSceneRes.json()) as {
        ok: boolean;
        scene: SceneDsl;
      };
      expect(createdScene.ok).toBe(true);
      expect(createdScene.scene.lines.length).toBe(0);
      expect(createdScene.scene.cast.length).toBe(2);

      // 6. PATCH /api/episodes/:episodeId/scenes/:sceneId
      const patchRes = await handler(
        new Request(
          "http://127.0.0.1:4317/api/episodes/ep_14_toaster/scenes/ep14_s03",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bg: "lab_kitchen_night",
              cam: { shot: "mid", zoom: 1.2, x: 0, y: 0 },
            }),
          }
        )
      );
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as { ok: boolean; scene: SceneDsl };
      expect(patched.ok).toBe(true);
      expect(patched.scene.bg).toBe("lab_kitchen_night");
    } finally {
      delete process.env.SYNTHEFRAME_ASSETS_DIR;
      if (existsSync(testAssetsDir)) {
        rmSync(testAssetsDir, { recursive: true, force: true });
      }
    }
  });

  it("зберігає прив'язку міміки, окремі брови та слоти очей/рота у rig.json", async () => {
    const testAssetsDir = `/tmp/sf-assets-mimicry-test-${Date.now()}`;
    process.env.SYNTHEFRAME_ASSETS_DIR = testAssetsDir;

    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    try {
      const legacyPlacement = {
        head: { x: 40, y: 30, width: 120, height: 140 },
        brows: { x: 62, y: 70, width: 76, height: 20 },
        eyes: { x: 66, y: 88, width: 68, height: 34 },
        mouth: { x: 74, y: 120, width: 52, height: 30 },
      };
      const expectedPlacement = {
        head: { mode: "box", x: 40, y: 30, w: 120, h: 140 },
        brows: { mode: "box", x: 62, y: 70, w: 76, h: 20 },
        eyes: { mode: "box", x: 66, y: 88, w: 68, h: 34 },
        mouth: { mode: "box", x: 74, y: 120, w: 52, h: 30 },
      };
      const form = new FormData();
      form.append("nameUk", "Мімікро");
      form.append("id", "mimikro");
      form.append("format", "png");
      form.append("archetype", "human");
      form.append("ttsVoice", "uk-UA-OstapNeural");
      form.append("proceduralFallback", "false");
      form.append("mimicryPlacement", JSON.stringify(legacyPlacement));
      form.append(
        "layerDefs",
        JSON.stringify([
          { id: "torso", labelUk: "Торс", parent: null, zIndex: 10 },
          { id: "head", labelUk: "Голова", parent: "torso", zIndex: 20 },
        ])
      );
      const uploads: Array<[string, string]> = [
        ["torso_0.png", "layer:torso"],
        ["head_0.png", "layer:head"],
        ["eyes_calm_0.png", "eyes:calm"],
        ["brows_calm_0.png", "brows:calm"],
        ["mouth_A_0.png", "mouth:A"],
        ["blink_0.png", "eyes:blink"],
      ];
      const slotMap: Record<string, string> = {};
      for (const [fileName, slot] of uploads) {
        slotMap[fileName] = slot;
        form.append(
          "files",
          new File(["<svg></svg>"], fileName, { type: "image/svg+xml" })
        );
      }
      form.append("slotMap", JSON.stringify(slotMap));

      const res = await handler(
        new Request("http://127.0.0.1:4317/api/assets/characters", {
          method: "POST",
          body: form,
        })
      );
      expect(res.status).toBe(201);
      const created = (await res.json()) as { rig: CharacterRig };
      expect(created.rig.mimicry?.placement).toMatchObject(expectedPlacement);
      expect(created.rig.mimicry?.fxByKey).toEqual({});
      expect(created.rig.mimicry?.proceduralFallback).toBe(false);
      expect(created.rig.mimicry?.eyesByEmotion.calm).toContain("eyes_calm_0.png");
      expect(created.rig.mimicry?.browsByEmotion.calm).toContain("brows_calm_0.png");
      expect(created.rig.mimicry?.blinkSrc).toContain("blink_0.png");
      expect(created.rig.mimicry?.mouthByViseme.A).toContain("mouth_a_0.png");

      const diskRig = JSON.parse(
        readFileSync(join(testAssetsDir, "characters", "mimikro", "rig.json"), "utf8")
      ) as CharacterRig;
      expect(diskRig.mimicry?.placement).toMatchObject(expectedPlacement);
      expect(diskRig.mimicry?.browsByEmotion.calm).toContain("brows_calm_0.png");
    } finally {
      delete process.env.SYNTHEFRAME_ASSETS_DIR;
      if (existsSync(testAssetsDir)) {
        rmSync(testAssetsDir, { recursive: true, force: true });
      }
    }
  });
});
