import { describe, expect, it } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_CHARACTER_RIGS,
  EpisodeDslSchema,
  resolveEpisodeTimeline,
} from "@syntheframe/dsl";
import {
  renderStageFramesWithChromium,
} from "../src/services/headless-compositor";
import {
  detectChromiumBin,
  resolveDesktopDistDir,
} from "../src/services/render-capabilities";

const ffmpegBin = Bun.which("ffmpeg");
const canCaptureStage = Boolean(
  ffmpegBin && detectChromiumBin() && resolveDesktopDistDir()
);

function countNearColor(
  raw: Uint8Array,
  r: number,
  g: number,
  b: number,
  tolerance = 60
): number {
  let count = 0;
  for (let i = 0; i + 2 < raw.length; i += 3) {
    const dist =
      Math.abs(raw[i]! - r) + Math.abs(raw[i + 1]! - g) + Math.abs(raw[i + 2]! - b);
    if (dist < tolerance) count++;
  }
  return count;
}

describe("@syntheframe/sidecar — Stage2D кадр містить риг персонажа", () => {
  const runTest = canCaptureStage ? it : it.skip;

  runTest(
    "рендерить фон і шари рига kai у кадрі 1080×1920",
    async () => {
      const base = `/tmp/sf-stage-rig-${Date.now()}`;
      const assetsRootDir = join(base, "assets");
      const tmpDir = join(base, "tmp");
      mkdirSync(join(assetsRootDir, "backgrounds"), { recursive: true });
      mkdirSync(tmpDir, { recursive: true });

      try {
        await Bun.write(
          join(assetsRootDir, "backgrounds", "solid_green.svg"),
          `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><rect width="1080" height="1920" fill="#00ff00"/></svg>`
        );

        const scene = {
          id: "sc_01",
          title: "Сцена 01",
          bg: "solid_green",
          cam: "wide" as const,
          cast: [{ id: "kai", slot: "center" as const, flip: false }],
          lines: [
            { id: "s01_l1", who: "kai", e: "calm" as const, t: "Перевірка рига" },
          ],
          acts: [],
        };
        const episode = EpisodeDslSchema.parse({
          id: "ep_stage_rig_probe",
          title: "Stage rig probe",
          bg: scene.bg,
          cam: scene.cam,
          cast: scene.cast,
          lines: scene.lines,
          acts: [],
          scenes: [scene],
        });
        const timeline = resolveEpisodeTimeline(episode, {
          fps: 24,
          lineGapSec: 0.2,
          audioByLineId: {},
        });

        let pngBytes: Uint8Array | null = null;
        await renderStageFramesWithChromium({
          episode,
          timeline: { ...timeline, totalFrames: 1 },
          assets: {
            rigsById: Object.fromEntries(
              DEFAULT_CHARACTER_RIGS.map((rig) => [rig.id, rig])
            ),
            customPresets: [],
            backgrounds: [
              {
                id: "bg_solid_green",
                kind: "background",
                name: "Solid green",
                file_path: "/api/media/assets/backgrounds/solid_green.svg",
                is_valid: 1,
              },
            ],
          },
          assetsRootDir,
          tmpDir,
          frameFormat: "png",
          onFrame: async (bytes) => {
            pngBytes = bytes;
          },
        });
        expect(pngBytes).not.toBeNull();
        expect(pngBytes!.byteLength).toBeGreaterThan(10_000);

        const pngPath = join(base, "frame.png");
        await Bun.write(pngPath, pngBytes!);
        const proc = Bun.spawn(
          [
            ffmpegBin!,
            "-v",
            "error",
            "-i",
            pngPath,
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
          ],
          { stdout: "pipe", stderr: "ignore" }
        );
        const raw = new Uint8Array(
          await new Response(proc.stdout).arrayBuffer()
        );
        await proc.exited;
        expect(raw.byteLength).toBe(1080 * 1920 * 3);

        // Фон залишається зеленим, а поверх нього є великі області палітри kai (primary/skin).
        expect(countNearColor(raw, 0, 255, 0)).toBeGreaterThan(500_000);
        expect(countNearColor(raw, 0x3e, 0x90, 0xff)).toBeGreaterThan(20_000);
        expect(countNearColor(raw, 0xf4, 0xc9, 0xa8)).toBeGreaterThan(15_000);
      } finally {
        rmSync(base, { recursive: true, force: true });
      }
    },
    150000
  );
});
