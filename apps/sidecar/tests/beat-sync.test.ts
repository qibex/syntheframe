import { describe, expect, it } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import type { BeatSyncArtifact } from "@syntheframe/dsl";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";

describe("@syntheframe/sidecar — POST /api/beats/:id/sync та <10ms tts_cache", () => {
  it("генерує реальний .wav, words.json, visemes.json (A–H, X), скидає isDirty і бере повторний виклик з кешу за <10ms", async () => {
    const testCacheDir = `/tmp/sf-beat-sync-test-${Date.now()}`;
    process.env.SYNTHEFRAME_CACHE_DIR = testCacheDir;

    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    try {
      // Переконуємося, що l2 спочатку позначена як isDirty у сіді
      const beforeEpRes = await handler(
        new Request("http://127.0.0.1:4317/api/episodes/ep_14_toaster")
      );
      const beforeEp = (await beforeEpRes.json()) as {
        episode: { dirtyLines: string[] };
      };
      expect(beforeEp.episode.dirtyLines).toContain("l2");

      // 1-й виклик: промах кешу -> генерація WAV + Whisper words + Rhubarb visemes
      const firstRes = await handler(
        new Request("http://127.0.0.1:4317/api/beats/l2/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: "ep_14_toaster",
            character: "mira",
            emotion: "smug",
            text: "Розслабся, генію. Звичайне оновлення прошивки!",
          }),
        })
      );
      expect(firstRes.status).toBe(200);
      const firstBody = (await firstRes.json()) as {
        ok: boolean;
        beat: BeatSyncArtifact;
      };
      expect(firstBody.ok).toBe(true);
      expect(firstBody.beat.cached).toBe(false);
      expect(existsSync(firstBody.beat.wavPath)).toBe(true);
      expect(existsSync(firstBody.beat.wordsPath)).toBe(true);
      expect(existsSync(firstBody.beat.visemesPath)).toBe(true);
      expect(firstBody.beat.durationSec).toBeGreaterThan(0.5);
      expect(firstBody.beat.waveform).toHaveLength(24);
      expect(firstBody.beat.words.length).toBeGreaterThanOrEqual(4);
      expect(firstBody.beat.visemes.length).toBeGreaterThan(3);

      // Перевірка RIFF заголовка та HTTP роздачі .wav
      const mediaRes = await handler(
        new Request(`http://127.0.0.1:4317${firstBody.beat.audioUrl}`)
      );
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get("Content-Type")).toBe("audio/wav");
      const wavBytes = new Uint8Array(await mediaRes.arrayBuffer());
      const riffMagic = String.fromCharCode(
        wavBytes[0]!,
        wavBytes[1]!,
        wavBytes[2]!,
        wavBytes[3]!
      );
      expect(riffMagic).toBe("RIFF");

      // Перевірка скидання isDirty = false у SQLite
      const afterEpRes = await handler(
        new Request("http://127.0.0.1:4317/api/episodes/ep_14_toaster")
      );
      const afterEp = (await afterEpRes.json()) as {
        episode: { dirtyLines: string[]; status: string };
      };
      expect(afterEp.episode.dirtyLines).not.toContain("l2");
      expect(afterEp.episode.status).toBe("voiced");

      // 2-й виклик тієї ж репліки: миттєве повернення з tts_cache за < 10ms
      const t0 = performance.now();
      const secondRes = await handler(
        new Request("http://127.0.0.1:4317/api/beats/l2/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: "ep_14_toaster",
            character: "mira",
            emotion: "smug",
            text: "Розслабся, генію. Звичайне оновлення прошивки!",
          }),
        })
      );
      const secondBody = (await secondRes.json()) as {
        ok: boolean;
        beat: BeatSyncArtifact;
      };
      const totalHttpElapsedMs = performance.now() - t0;

      expect(secondBody.beat.cached).toBe(true);
      expect(secondBody.beat.hash).toBe(firstBody.beat.hash);
      expect(secondBody.beat.elapsedMs).toBeLessThan(10);
      expect(totalHttpElapsedMs).toBeLessThan(10);
    } finally {
      delete process.env.SYNTHEFRAME_CACHE_DIR;
      db.close();
      rmSync(testCacheDir, { recursive: true, force: true });
    }
    // Реальний виклик edge-tts може займати >5с (дефолтний таймаут bun) — як у render-mp4.test.ts.
  }, 30000);
});
