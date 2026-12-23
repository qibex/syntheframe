import { describe, expect, it } from "bun:test";
import { EPISODE_15_DSL, SAMPLE_EPISODE_DSL } from "@syntheframe/dsl";
import {
  createDatabase,
  getTableCounts,
  listExistingTables,
  seedDefaultStudioData,
} from "../src/db/client";
import { REQUIRED_TABLES } from "../src/db/schema";
import { createApiHandler } from "../src/routes/api";
import {
  computeTtsCacheHash,
  findTtsCacheEntry,
  upsertTtsCacheEntry,
} from "../src/services/tts-cache";

describe("@syntheframe/sidecar — SQLite та TTS SHA-256 кеш", () => {
  it("створює всі 6 обов'язкових таблиць SQLite та початкові дані студії", () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);

    const tables = listExistingTables(db);
    for (const required of REQUIRED_TABLES) {
      expect(tables).toContain(required);
    }

    const counts = getTableCounts(db);
    expect(counts.projects).toBe(1);
    // Сід містить Еп. 14 (образець) та Еп. 15 «Будильник-стрибун» (Рей і Спарк).
    expect(counts.episodes).toBe(2);
    expect(counts.assets).toBe(10);
    expect(counts.custom_presets).toBe(2);
    expect(counts.tts_cache).toBe(0);
    expect(counts.render_jobs).toBe(0);
    db.close();
  });

  it("сіє Еп. 15 з Реєм і Спарком ідемпотентно (повторний сід не дублює серію)", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    // Повторний запуск сіду (існуюча БД) не повинен створювати дубль Еп. 15.
    seedDefaultStudioData(db);

    const counts = getTableCounts(db);
    expect(counts.episodes).toBe(2);

    const handler = createApiHandler(db, ":memory:");
    const epRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${EPISODE_15_DSL.id}`)
    );
    expect(epRes.status).toBe(200);
    const epBody = (await epRes.json()) as {
      episode: {
        id: string;
        status: string;
        dirtyLines: string[];
        dsl: { scenes?: Array<{ cast: Array<{ id: string }> }> };
      };
    };
    expect(epBody.episode.id).toBe("ep_15_alarm_jumper");
    expect(epBody.episode.status).toBe("draft");
    expect(epBody.episode.dsl.scenes).toHaveLength(3);
    const castIds = new Set(
      (epBody.episode.dsl.scenes ?? []).flatMap((s) => s.cast.map((c) => c.id))
    );
    expect(castIds).toEqual(new Set(["ray", "spark"]));
    // Усі 12 репліки (3 сцени × 4) позначені dirty через скоуплені ключі.
    expect(epBody.episode.dirtyLines).toHaveLength(12);
    expect(epBody.episode.dirtyLines).toContain("ep15_s01::m_l1");
    db.close();
  });

  it("обчислює детермінований SHA-256 ключ від character + emotion + text і зберігає в tts_cache", () => {
    const db = createDatabase(":memory:");

    const h1 = computeTtsCacheHash("kai", "shock", "Привіт, тостере!");
    const h2 = computeTtsCacheHash("  KAI ", "SHOCK", " Привіт, тостере! ");
    const hDiffEmotion = computeTtsCacheHash("kai", "joy", "Привіт, тостере!");

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hDiffEmotion);

    const saved = upsertTtsCacheEntry(db, {
      character: "kai",
      emotion: "shock",
      text: "Привіт, тостере!",
      wavPath: "/tmp/tts/kai_shock.wav",
      words: [{ w: "Привіт", s: 0.0, e: 0.42 }],
      visemes: [{ v: "A", t: 0.05 }, { v: "X", t: 0.8 }],
      waveform: [0.15, 0.72, 0.9, 0.3],
      durationSec: 0.85,
    });

    expect(saved.hash).toBe(h1);
    const cached = findTtsCacheEntry(db, "KAI", "shock", "Привіт, тостере!");
    expect(cached?.wav_path).toBe("/tmp/tts/kai_shock.wav");
    expect(cached?.duration_sec).toBe(0.85);
    db.close();
  });

  it("відповідає через HTTP роутер /api/health та /api/episodes/:id", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    const healthRes = await handler(new Request("http://127.0.0.1:4317/api/health"));
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      renderConcurrency: number;
      tables: string[];
    };
    expect(health.ok).toBe(true);
    expect(health.renderConcurrency).toBe(1);
    expect(health.tables).toEqual(expect.arrayContaining([...REQUIRED_TABLES]));

    const epRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${SAMPLE_EPISODE_DSL.id}`)
    );
    expect(epRes.status).toBe(200);
    const epBody = (await epRes.json()) as {
      episode: { id: string; dsl: { lines: unknown[]; scenes?: unknown[] } };
    };
    expect(epBody.episode.id).toBe("ep_14_toaster");
    expect(epBody.episode.dsl.lines).toHaveLength(4);
    expect(epBody.episode.dsl.scenes).toHaveLength(3);

    const updatedDsl = {
      ...SAMPLE_EPISODE_DSL,
      subtitles: {
        enabled: true,
        style: "comic" as const,
        highlightColor: "#64D2FF",
        position: "center" as const,
      },
    };
    const putRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${SAMPLE_EPISODE_DSL.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: updatedDsl.title,
          dsl: updatedDsl,
          dirtyLines: ["l1", "l2"],
        }),
      })
    );
    expect(putRes.status).toBe(200);

    const afterPutRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${SAMPLE_EPISODE_DSL.id}`)
    );
    const afterPut = (await afterPutRes.json()) as {
      episode: {
        status: string;
        dirtyLines: string[];
        dsl: { subtitles?: { style: string; position: string } };
      };
    };
    expect(afterPut.episode.status).toBe("draft");
    expect(afterPut.episode.dirtyLines).toEqual(["l1", "l2"]);
    expect(afterPut.episode.dsl.subtitles?.style).toBe("comic");
    expect(afterPut.episode.dsl.subtitles?.position).toBe("center");

    // Перевірка API бібліотеки асетів та збереження pivot у rig.json
    const assetsRes = await handler(new Request("http://127.0.0.1:4317/api/assets"));
    expect(assetsRes.status).toBe(200);
    const assetsBody = (await assetsRes.json()) as {
      characters: Array<{ rig: { id: string; layers: Array<{ id: string; pivot: { x: number; y: number } }> } }>;
    };
    const kaiRig = assetsBody.characters.find((c) => c.rig.id === "kai")?.rig;
    expect(kaiRig).toBeDefined();
    const updatedKai = {
      ...kaiRig!,
      layers: kaiRig!.layers.map((l) =>
        l.id === "arm_right" ? { ...l, pivot: { x: 142, y: 158 } } : l
      ),
    };
    const putRigRes = await handler(
      new Request("http://127.0.0.1:4317/api/assets/kai/rig", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rig: updatedKai }),
      })
    );
    expect(putRigRes.status).toBe(200);
    const afterRigRes = await handler(new Request("http://127.0.0.1:4317/api/assets"));
    const afterRigBody = (await afterRigRes.json()) as typeof assetsBody;
    const savedArm = afterRigBody.characters
      .find((c) => c.rig.id === "kai")
      ?.rig.layers.find((l) => l.id === "arm_right");
    expect(savedArm?.pivot).toEqual({ x: 142, y: 158 });
    db.close();
  });
});
