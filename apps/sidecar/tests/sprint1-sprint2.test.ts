import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "bun:test";
import {
  CharacterRigSchema,
  SAMPLE_EPISODE_DSL,
  getDefaultRigById,
  resolveEpisodeTimeline,
  validateCharacterRig,
} from "@syntheframe/dsl";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";
import { normalizeRigRelativeUrls } from "../src/services/asset-storage";
import { generateHyperFramesAss } from "../src/services/hyperframes-ass";
import { detectRenderCapabilities } from "../src/services/render-capabilities";
import { computeTtsCacheHash } from "../src/services/tts-cache";
import {
  DEFAULT_GEMINI_TTS_MODEL,
  buildGeminiTtsRequestBody,
  decodeGeminiInlineAudioToWav,
  parseEdgeTtsVttWordTimings,
  resolveGeminiVoiceName,
  resolveProsody,
} from "../src/services/tts-provider";
import { writeSyntheticSpeechWav } from "../src/services/wav-analyzer";

describe("@syntheframe/sidecar — Спринт 1/2: голоси, кеш, видалення, відносні URL, ASS", () => {
  it("враховує ttsVoice персонажа в resolveProsody і парсить VTT word-boundaries", () => {
    const customFemale = resolveProsody("custom_hero", "joy", "uk-UA-PolinaNeural");
    expect(customFemale.edgeVoice).toBe("uk-UA-PolinaNeural");
    expect(customFemale.espeakPitch).toBeGreaterThan(70);

    const customRobot = resolveProsody("custom_bot", "calm", "espeak-uk-robot");
    expect(customRobot.espeakPitch).toBeLessThanOrEqual(40);
    expect(customRobot.fallbackHz).toBe(130);

    const vtt = `WEBVTT

00:00:00.100 --> 00:00:00.550
Привіт

00:00:00.600 --> 00:00:01.200
світе!
`;
    const words = parseEdgeTtsVttWordTimings(vtt);
    expect(words).toHaveLength(2);
    expect(words[0]).toEqual({ word: "Привіт", startSec: 0.1, endSec: 0.55 });
    expect(words[1]).toEqual({ word: "світе!", startSec: 0.6, endSec: 1.2 });
  });

  it("включає provider та voice у SHA-256 хеш tts_cache", () => {
    const hEspeakMale = computeTtsCacheHash("hero", "calm", "Привіт", "espeak-ng", "uk-UA-OstapNeural");
    const hEdgeMale = computeTtsCacheHash("hero", "calm", "Привіт", "edge-tts", "uk-UA-OstapNeural");
    const hEdgeFemale = computeTtsCacheHash("hero", "calm", "Привіт", "edge-tts", "uk-UA-PolinaNeural");

    expect(hEspeakMale).not.toBe(hEdgeMale);
    expect(hEdgeMale).not.toBe(hEdgeFemale);
  });

  it("підтримує DELETE /api/episodes/:id та DELETE /api/episodes/:id/scenes/:sceneId", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    // Створюємо новий епізод і додаємо 2-гу сцену
    const createRes = await handler(
      new Request("http://127.0.0.1:4317/api/episodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Тест видалення" }),
      })
    );
    expect(createRes.status).toBe(201);
    const { episode } = (await createRes.json()) as { episode: { id: string } };

    const addSceneRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${episode.id}/scenes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "sc_extra", title: "Зайва сцена", bg: "rooftop_dawn" }),
      })
    );
    expect(addSceneRes.status).toBe(201);

    const delSceneRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${episode.id}/scenes/sc_extra`, {
        method: "DELETE",
      })
    );
    expect(delSceneRes.status).toBe(200);
    const delSceneBody = (await delSceneRes.json()) as { ok: boolean; dsl: { scenes: unknown[] } };
    expect(delSceneBody.ok).toBe(true);
    expect(delSceneBody.dsl.scenes).toHaveLength(1);

    // Заборона видалення останньої сцени
    const delLastRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${episode.id}/scenes/sc_01`, {
        method: "DELETE",
      })
    );
    expect(delLastRes.status).toBe(400);

    // Видалення епізоду
    const delEpRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${episode.id}`, {
        method: "DELETE",
      })
    );
    expect(delEpRes.status).toBe(200);

    const checkRes = await handler(
      new Request(`http://127.0.0.1:4317/api/episodes/${episode.id}`)
    );
    expect(checkRes.status).toBe(404);
    db.close();
  });

  it("створює епізод із канонічними id сцен/реплік і реальними асетами з БД", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    const res = await handler(
      new Request("http://127.0.0.1:4317/api/episodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "P2 канонічні id" }),
      })
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      episode: {
        dsl: {
          scenes: Array<{
            id: string;
            bg: string;
            cast: Array<{ id: string } | string>;
            lines: Array<{ id: string }>;
          }>;
        };
        dirtyLines: string[];
      };
    };
    const scene = body.episode.dsl.scenes[0]!;
    expect(scene.id).toBe("sc_01");
    expect(scene.lines.map((l) => l.id)).toEqual(["s01_l1", "s01_l2"]);
    expect(body.episode.dirtyLines).toEqual(["s01_l1", "s01_l2"]);

    const charIds = (db
      .query<{ meta_json: string }, []>("SELECT meta_json FROM assets WHERE kind = 'character'")
      .all() as Array<{ meta_json: string }>)
      .map((row) => (JSON.parse(row.meta_json) as { id: string }).id);
    const firstCast = scene.cast[0];
    const firstCastId = typeof firstCast === "string" ? firstCast : firstCast!.id;
    expect(charIds).toContain(firstCastId);

    const bgIds = (db
      .query<{ meta_json: string }, []>("SELECT meta_json FROM assets WHERE kind = 'background'")
      .all() as Array<{ meta_json: string }>)
      .map((row) => (JSON.parse(row.meta_json) as { id: string }).id);
    expect(bgIds).toContain(scene.bg);
    db.close();
  });

  it("нормалізує абсолютні localhost URL у rig.json до відносних /api/media/...", () => {
    const kai = getDefaultRigById("kai");
    const dirty = CharacterRigSchema.parse({
      ...kai,
      layers: kai.layers.map((l, idx) =>
        idx === 0
          ? { ...l, src: "http://127.0.0.1:4317/api/media/assets/characters/kai/torso.png" }
          : l
      ),
      mimicry: {
        proceduralFallback: true,
        blinkSrc: "http://localhost:5173/api/media/assets/characters/kai/blink.png",
      },
    });
    const cleaned = normalizeRigRelativeUrls(dirty);
    expect(cleaned.layers[0]?.src).toBe("/api/media/assets/characters/kai/torso.png");
    expect(cleaned.mimicry?.blinkSrc).toBe("/api/media/assets/characters/kai/blink.png");
  });

  it("generateHyperFramesAss бере nameUk та колір кастомного персонажа з characterProfiles", () => {
    const ep = {
      ...SAMPLE_EPISODE_DSL,
      scenes: [
        {
          id: "sc_01",
          bg: "lab_workbench",
          cam: "wide" as const,
          cast: [{ id: "nova", slot: "center" as const, flip: false }],
          lines: [{ id: "l1", who: "nova", e: "joy" as const, t: "Тест кастомного персонажа!" }],
          acts: [],
        },
      ],
    };
    const tl = resolveEpisodeTimeline(ep);
    const ass = generateHyperFramesAss(ep, tl, {
      includePlaceholderCards: true,
      characterProfiles: {
        nova: { nameUk: "Нова Стар", accentHex: "#FF55AA" },
      },
    });
    expect(ass).toContain("НОВА СТАР");
    expect(ass).toContain("&H00AA55FF&");
  });

  it("формує запит Gemini 3.8 Flash TTS і декодує 24kHz PCM L16 у 16kHz WAV", async () => {
    expect(DEFAULT_GEMINI_TTS_MODEL).toBe("gemini-3.8-flash-tts");
    expect(resolveGeminiVoiceName("mira", "gemini:Kore")).toBe("Kore");
    expect(resolveGeminiVoiceName("unit7")).toBe("Charon");

    const reqBody = buildGeminiTtsRequestBody({
      character: "mira",
      emotion: "shock",
      text: "Тостер знову втік!",
      ttsVoice: "gemini:Kore",
      voiceStyle: "швидко й схвильовано",
    });
    expect(reqBody.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(reqBody.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Kore");
    expect(reqBody.contents[0]?.parts[0]?.text).toContain("швидко й схвильовано");

    // 0.25с синусоїди 24kHz PCM 16-bit mono -> base64 -> WAV
    const pcm = new Int16Array(6000);
    for (let i = 0; i < pcm.length; i++) {
      pcm[i] = Math.round(Math.sin((2 * Math.PI * 300 * i) / 24000) * 16000);
    }
    const b64 = Buffer.from(pcm.buffer).toString("base64");
    const outPath = `/tmp/sf-gemini-pcm-test-${Date.now()}.wav`;
    try {
      const ok = await decodeGeminiInlineAudioToWav(
        "audio/L16;codec=pcm;rate=24000",
        b64,
        outPath
      );
      expect(ok).toBe(true);
      expect(existsSync(outPath)).toBe(true);
      expect(Bun.file(outPath).size).toBeGreaterThan(1000);
    } finally {
      rmSync(outPath, { force: true });
    }
  });

  it("імпортує ручну озвучку (POST /api/beats/:id/upload-audio) з FFmpeg-обробкою та зберігає manualAudioHash", async () => {
    const tmpBase = `/tmp/sf-manual-upload-${Date.now()}`;
    process.env.SYNTHEFRAME_CACHE_DIR = `${tmpBase}/cache`;
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    try {
      const srcWav = `${tmpBase}/aistudio_sample.wav`;
      await writeSyntheticSpeechWav(srcWav, "Тестова ручна озвучка з Google AI Studio", 210);
      const bytes = await Bun.file(srcWav).arrayBuffer();

      const form = new FormData();
      form.append("file", new File([bytes], "aistudio_sample.wav", { type: "audio/wav" }));
      form.append("episodeId", SAMPLE_EPISODE_DSL.id);
      form.append("character", "mira");
      form.append("emotion", "joy");
      form.append("text", "Тестова ручна озвучка з Google AI Studio");
      form.append("trimSilence", "true");
      form.append("normalize", "true");
      form.append("speed", "1.05");
      form.append("gainDb", "1");

      const uploadRes = await handler(
        new Request("http://127.0.0.1:4317/api/beats/l2/upload-audio", {
          method: "POST",
          body: form,
        })
      );
      expect(uploadRes.status).toBe(200);
      const uploadBody = (await uploadRes.json()) as {
        ok: boolean;
        manualAudioHash: string;
        beat: { provider: string; durationSec: number; visemes: unknown[]; hash: string };
      };
      expect(uploadBody.ok).toBe(true);
      expect(uploadBody.beat.provider).toBe("manual-upload");
      expect(uploadBody.beat.durationSec).toBeGreaterThan(0.2);
      expect(uploadBody.beat.visemes.length).toBeGreaterThan(0);
      expect(uploadBody.manualAudioHash).toBe(uploadBody.beat.hash);

      // Повторний /sync із manualAudioHash має повернути саме ручну озвучку з кешу
      const syncRes = await handler(
        new Request("http://127.0.0.1:4317/api/beats/l2/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            episodeId: SAMPLE_EPISODE_DSL.id,
            character: "mira",
            emotion: "joy",
            text: "Тестова ручна озвучка з Google AI Studio",
            manualAudioHash: uploadBody.manualAudioHash,
          }),
        })
      );
      expect(syncRes.status).toBe(200);
      const syncBody = (await syncRes.json()) as { beat: { hash: string; cached: boolean; provider: string } };
      expect(syncBody.beat.cached).toBe(true);
      expect(syncBody.beat.hash).toBe(uploadBody.manualAudioHash);
      expect(syncBody.beat.provider).toBe("manual-upload");

      // Перевірка детекції встановлених утиліт
      const caps = detectRenderCapabilities();
      expect(caps.ffmpeg.bin).toBeTruthy();
    } finally {
      delete process.env.SYNTHEFRAME_CACHE_DIR;
      db.close();
      rmSync(tmpBase, { recursive: true, force: true });
    }
    // FFmpeg-обробка під навантаженням сьюту може перевищувати дефолтні 5с bun.
  }, 30000);

  it("валідує створені Неоновий Dark-2D PNG-риги ray та spark (full_canvas, spring, 21/21 відносних PNG-шарів)", async () => {
    const repoAssetsDir = resolve(import.meta.dir, "../../../workspace/assets");
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const prevAssetsDir = process.env.SYNTHEFRAME_ASSETS_DIR;
    process.env.SYNTHEFRAME_ASSETS_DIR = repoAssetsDir;
    const handler = createApiHandler(db, ":memory:");

    try {
      for (const charId of ["ray", "spark"] as const) {
        const rigPath = resolve(repoAssetsDir, "characters", charId, "rig.json");
        expect(existsSync(rigPath)).toBe(true);
        const raw = await Bun.file(rigPath).json();
        const rig = CharacterRigSchema.parse(raw);
        const report = validateCharacterRig(rig);

        expect(rig.format).toBe("png");
        expect(report.valid).toBe(true);
        expect(report.missingLayers).toHaveLength(0);
        expect(report.missingVisemes).toHaveLength(0);
        expect(rig.mimicry?.placement?.eyes).toEqual({ mode: "full_canvas" });
        expect(rig.mimicry?.placement?.mouth).toEqual({ mode: "full_canvas" });
        expect(rig.layers.some((l) => Boolean(l.spring))).toBe(true);
        expect(rig.deform?.enabled).toBe(true);
        expect(rig.deform?.squashStrength).toBeGreaterThan(0);
        expect(rig.deform?.jawMorphStrength).toBeGreaterThan(0);
        expect(rig.layers.length).toBeGreaterThanOrEqual(18);

        const putRes = await handler(
          new Request(`http://127.0.0.1:4317/api/assets/characters/${charId}/rig`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rig }),
          })
        );
        expect(putRes.status).toBe(200);

        const urls = new Set<string>();
        for (const l of rig.layers) if (l.src) urls.add(l.src);
        if (rig.mimicry?.blinkSrc) urls.add(rig.mimicry.blinkSrc);
        for (const u of Object.values(rig.mimicry?.eyesByEmotion ?? {})) urls.add(u);
        for (const u of Object.values(rig.mimicry?.browsByEmotion ?? {})) urls.add(u);
        for (const u of Object.values(rig.mimicry?.mouthByViseme ?? {})) urls.add(u);
        for (const u of Object.values(rig.mimicry?.fxByKey ?? {})) urls.add(u);

        expect(urls.size).toBeGreaterThanOrEqual(30);
        for (const u of urls) {
          expect(u.startsWith(`/api/media/assets/characters/${charId}/`)).toBe(true);
          const mediaRes = await handler(new Request(`http://127.0.0.1:4317${u}`));
          expect(mediaRes.status).toBe(200);
        }
      }
    } finally {
      if (prevAssetsDir === undefined) delete process.env.SYNTHEFRAME_ASSETS_DIR;
      else process.env.SYNTHEFRAME_ASSETS_DIR = prevAssetsDir;
      db.close();
    }
  });
});
