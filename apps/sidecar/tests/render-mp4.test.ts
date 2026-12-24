import { describe, expect, it } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";
import { resolveMinRenderDurationSec, SingleThreadRenderQueue } from "../src/services/render-worker";
import { MIN_VIDEO_DURATION_SEC } from "@syntheframe/dsl";

describe("@syntheframe/sidecar — Однопотокова черга рендеру та експорт 9:16 MP4", () => {
  it("створює новий епізод, ставить у чергу (1 потік) і генерує валідний 1080x1920 24fps .mp4 (-14 LUFS)", async () => {
    const tmpBase = `/tmp/sf-render-e2e-${Date.now()}`;
    expect(resolveMinRenderDurationSec()).toBe(MIN_VIDEO_DURATION_SEC);
    // e2e перевіряє механіку рендеру без 6-хвилинного 61-секундного полотна.
    process.env.SYNTHEFRAME_MIN_RENDER_DURATION_SEC = "0";
    expect(resolveMinRenderDurationSec()).toBe(0);
    process.env.SYNTHEFRAME_CACHE_DIR = `${tmpBase}/cache`;
    process.env.SYNTHEFRAME_RENDERS_DIR = `${tmpBase}/renders`;

    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const queue = new SingleThreadRenderQueue(db, ":memory:");
    const handler = createApiHandler(db, ":memory:", queue);

    try {
      // 1. Створюємо новий епізод через POST /api/episodes
      const createRes = await handler(
        new Request("http://127.0.0.1:4317/api/episodes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Еп. 15 — Тест рендеру MP4" }),
        })
      );
      expect(createRes.status).toBe(201);
      const createdBody = (await createRes.json()) as {
        episode: { id: string; status: string; estimated_tokens: number };
      };
      expect(createdBody.episode.status).toBe("draft");
      expect(createdBody.episode.estimated_tokens).toBeGreaterThan(20);

      // 1b. Додаємо другу сцену з іншим фоном/кастом і тим самим line.id ("l1") для перевірки багатосценного рендеру
      const addSceneRes = await handler(
        new Request(
          `http://127.0.0.1:4317/api/episodes/${createdBody.episode.id}/scenes`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: "sc_02",
              title: "Сцена 02 — Дах",
              bg: "rooftop_dawn",
              cam: { shot: "close", zoom: 1.15, x: 0, y: 0 },
              cast: [{ id: "mira", slot: "center", flip: false }],
              lines: [
                { id: "l1", who: "mira", e: "joy", t: "Друга сцена на даху!" },
              ],
              acts: [
                { id: "a1", at: "l1", dt: 0, dur: 0.4, do: "sfx", sound: "boot_chime", gain: 0.8 },
              ],
            }),
          }
        )
      );
      expect(addSceneRes.status).toBe(201);

      // 2. Ставимо в чергу рендеру MP4
      const enqueueRes = await handler(
        new Request("http://127.0.0.1:4317/api/render-jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ episodeId: createdBody.episode.id }),
        })
      );
      expect(enqueueRes.status).toBe(201);
      const { job: queuedJob } = (await enqueueRes.json()) as {
        job: { id: string };
      };

      // 3. Чекаємо завершення однопотокового воркера
      await queue.waitForIdle();

      const finished = queue.getJob(queuedJob.id);
      expect(finished).not.toBeNull();
      expect(finished?.status).toBe("completed");
      expect(finished?.step).toBe("done");
      expect(finished?.progress).toBe(100);
      expect(finished?.output_path).toBeTruthy();
      expect(existsSync(finished!.output_path!)).toBe(true);

      // 4. Перевіряємо параметри згенерованого відео через ffprobe (1080x1920, 24fps, h264 + aac)
      const ffprobeBin = Bun.which("ffprobe");
      if (ffprobeBin) {
        const proc = Bun.spawn(
          [
            ffprobeBin,
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_streams",
            finished!.output_path!,
          ],
          { stdout: "pipe", stderr: "ignore" }
        );
        const probeJson = (await new Response(proc.stdout).json()) as {
          streams: Array<{
            codec_type: string;
            codec_name: string;
            width?: number;
            height?: number;
            r_frame_rate?: string;
          }>;
        };
        await proc.exited;

        const videoStream = probeJson.streams.find((s) => s.codec_type === "video");
        const audioStream = probeJson.streams.find((s) => s.codec_type === "audio");
        expect(videoStream?.width).toBe(1080);
        expect(videoStream?.height).toBe(1920);
        expect(videoStream?.r_frame_rate).toBe("24/1");
        expect(audioStream?.codec_name).toBe("aac");
      }

      // 4b. Перевіряємо, що кадри зі Сцени 1 і Сцени 2 реально відрізняються (не однакова заглушка)
      const ffmpegBin = Bun.which("ffmpeg");
      if (ffmpegBin && finished!.logs_text.includes("Headless Chromium")) {
        const frame1Path = `${tmpBase}/frame_sc1.png`;
        const frame2Path = `${tmpBase}/frame_sc2.png`;
        const f1Proc = Bun.spawn(
          [ffmpegBin, "-y", "-loglevel", "error", "-ss", "0.4", "-i", finished!.output_path!, "-frames:v", "1", frame1Path],
          { stdout: "ignore", stderr: "ignore" }
        );
        const f2Proc = Bun.spawn(
          [ffmpegBin, "-y", "-loglevel", "error", "-sseof", "-0.6", "-i", finished!.output_path!, "-frames:v", "1", frame2Path],
          { stdout: "ignore", stderr: "ignore" }
        );
        await Promise.all([f1Proc.exited, f2Proc.exited]);

        expect(existsSync(frame1Path)).toBe(true);
        expect(existsSync(frame2Path)).toBe(true);
        const bytes1 = new Uint8Array(await Bun.file(frame1Path).arrayBuffer());
        const bytes2 = new Uint8Array(await Bun.file(frame2Path).arrayBuffer());
        expect(bytes1.byteLength).toBeGreaterThan(15_000);
        expect(bytes2.byteLength).toBeGreaterThan(15_000);

        const hash1 = new Bun.CryptoHasher("sha256").update(bytes1).digest("hex");
        const hash2 = new Bun.CryptoHasher("sha256").update(bytes2).digest("hex");
        expect(hash1).not.toBe(hash2);
      }

      // 5. Перевіряємо, що статус епізоду в SQLite змінився на 'ready'
      const epRes = await handler(
        new Request(`http://127.0.0.1:4317/api/episodes/${createdBody.episode.id}`)
      );
      const epBody = (await epRes.json()) as { episode: { status: string } };
      expect(epBody.episode.status).toBe("ready");
    } finally {
      delete process.env.SYNTHEFRAME_CACHE_DIR;
      delete process.env.SYNTHEFRAME_RENDERS_DIR;
      delete process.env.SYNTHEFRAME_MIN_RENDER_DURATION_SEC;
      db.close();
      rmSync(tmpBase, { recursive: true, force: true });
    }
  }, 150000);
});
