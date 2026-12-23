import { describe, expect, it } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BackgroundMeta } from "@syntheframe/dsl";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";

describe("@syntheframe/sidecar — видалення асетів", () => {
  it("видаляє створені асети разом із файлами, а пресети та відсутні записи повертають коректні статуси", async () => {
    const testAssetsDir = `/tmp/sf-assets-delete-test-${Date.now()}`;
    process.env.SYNTHEFRAME_ASSETS_DIR = testAssetsDir;

    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    try {
      const charForm = new FormData();
      charForm.append("nameUk", "Камінь");
      charForm.append("id", "stone");
      charForm.append("format", "png");
      charForm.append("files", new File(["<svg/>"], "head.png", { type: "image/png" }));
      const charRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/characters", {
          method: "POST",
          body: charForm,
        })
      );
      expect(charRes.status).toBe(201);
      expect(existsSync(join(testAssetsDir, "characters", "stone", "rig.json"))).toBe(true);

      const bgForm = new FormData();
      bgForm.append("nameUk", "Печера");
      bgForm.append("id", "cave");
      bgForm.append("file", new File(["<svg/>"], "cave.svg", { type: "image/svg+xml" }));
      const bgRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/backgrounds", {
          method: "POST",
          body: bgForm,
        })
      );
      expect(bgRes.status).toBe(201);
      const createdBg = (await bgRes.json()) as { meta: BackgroundMeta };
      expect(existsSync(join(testAssetsDir, "backgrounds", "cave", "bg.svg"))).toBe(true);

      const presetRes = await handler(
        new Request("http://127.0.0.1:4317/api/custom-presets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "delete_me",
            descriptionUk: "Тимчасовий пресет",
            fallbackAction: "react:shake",
          }),
        })
      );
      expect(presetRes.status).toBe(201);
      const createdPreset = (await presetRes.json()) as { id: string };

      const deleteCharRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/char_stone", { method: "DELETE" })
      );
      expect(deleteCharRes.status).toBe(200);
      const deletedChar = (await deleteCharRes.json()) as {
        ok: boolean;
        removedFiles: string[];
      };
      expect(deletedChar.ok).toBe(true);
      expect(deletedChar.removedFiles).toContain("characters/stone");
      expect(existsSync(join(testAssetsDir, "characters", "stone"))).toBe(false);

      const deleteBgRes = await handler(
        new Request("http://127.0.0.1:4317/api/assets/bg_cave", { method: "DELETE" })
      );
      expect(deleteBgRes.status).toBe(200);
      expect(existsSync(join(testAssetsDir, "backgrounds", "cave"))).toBe(false);
      expect(createdBg.meta.filePath).toContain("/api/media/assets/backgrounds/cave/");

      const deletePresetRes = await handler(
        new Request(
          `http://127.0.0.1:4317/api/custom-presets/${encodeURIComponent(createdPreset.id)}`,
          { method: "DELETE" }
        )
      );
      expect(deletePresetRes.status).toBe(200);
      const deletePresetAgain = await handler(
        new Request(
          `http://127.0.0.1:4317/api/custom-presets/${encodeURIComponent(createdPreset.id)}`,
          { method: "DELETE" }
        )
      );
      expect(deletePresetAgain.status).toBe(404);

      const deleteMissing = await handler(
        new Request("http://127.0.0.1:4317/api/assets/char_missing", {
          method: "DELETE",
        })
      );
      expect(deleteMissing.status).toBe(404);

      const libraryRes = await handler(new Request("http://127.0.0.1:4317/api/assets"));
      const library = (await libraryRes.json()) as {
        characters: Array<{ rig: { id: string } }>;
        backgrounds: Array<{ id: string }>;
        customPresets: Array<{ id: string }>;
      };
      expect(library.characters.some((c) => c.rig.id === "stone")).toBe(false);
      expect(library.backgrounds.some((b) => b.id === "bg_cave")).toBe(false);
      expect(library.customPresets.some((p) => p.id === createdPreset.id)).toBe(false);
    } finally {
      delete process.env.SYNTHEFRAME_ASSETS_DIR;
      if (existsSync(testAssetsDir)) {
        rmSync(testAssetsDir, { recursive: true, force: true });
      }
    }
  });

  it("не відновлює видалені вбудовані риги під час повторного GET /api/assets", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    const deleteAliasRes = await handler(
      new Request("http://127.0.0.1:4317/api/assets/characters/kai", {
        method: "DELETE",
      })
    );
    expect(deleteAliasRes.status).toBe(200);

    const deleteGenericRes = await handler(
      new Request("http://127.0.0.1:4317/api/assets/char_mira", {
        method: "DELETE",
      })
    );
    expect(deleteGenericRes.status).toBe(200);

    const libraryRes = await handler(new Request("http://127.0.0.1:4317/api/assets"));
    const library = (await libraryRes.json()) as {
      characters: Array<{ rig: { id: string } }>;
    };
    const ids = library.characters.map((c) => c.rig.id);
    expect(ids).not.toContain("kai");
    expect(ids).not.toContain("mira");
    expect(ids).toContain("unit7");
  });
});
