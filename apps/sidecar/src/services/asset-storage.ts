import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import {
  DEFAULT_CHARACTER_RIGS,
  REQUIRED_VISEMES,
  createDefaultMimicryPlacement,
  createFullCanvasPlacement,
  isFullCanvasImageRatio,
  slugifyLatinId,
  validateCharacterRig,
  type CharacterRig,
  type HeadMimicryPlacement,
  type RigLayer,
  type VisemeCode,
} from "@syntheframe/dsl";

export function resolveWorkspaceAssetsDir(dbPath: string): string {
  if (process.env.SYNTHEFRAME_ASSETS_DIR) {
    return resolve(process.env.SYNTHEFRAME_ASSETS_DIR);
  }
  if (dbPath === ":memory:") {
    return resolve("/tmp/syntheframe-test-workspace-assets");
  }
  // Корінь монорепозиторію: workspace/assets
  return resolve(import.meta.dir, "../../../../workspace/assets");
}

export function sanitizeAssetId(raw: string, fallback = "asset"): string {
  return slugifyLatinId(raw, fallback);
}

export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? "file";
  const ext = extname(base).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const stem = base
    .slice(0, base.length - ext.length)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${stem || "layer"}${ext || ".png"}`;
}

export function resolveSafeAssetFilePath(
  assetsRootDir: string,
  relativePath: string
): string | null {
  const cleaned = normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = resolve(assetsRootDir, cleaned);
  const root = resolve(assetsRootDir);
  if (!full.startsWith(`${root}/`) && full !== root) {
    return null;
  }
  return full;
}

export function detectMimeType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".wav") return "audio/wav";
  return "application/octet-stream";
}

function stripLocalSidecarOrigin(url: string | undefined): string | undefined {
  if (!url) return url;
  return url.replace(/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(\/api\/media\/)/i, "$1");
}

function normalizeRigRecordUrls(
  rec?: Record<string, string>
): Record<string, string> {
  if (!rec) return {};
  return Object.fromEntries(
    Object.entries(rec).map(([k, v]) => [k, stripLocalSidecarOrigin(v) ?? v])
  );
}

/**
 * Приводить усі URL у `rig.json` до відносних (`/api/media/...`),
 * щоб конфігурація рига не ламалася при зміні порту sidecar.
 */
export function normalizeRigRelativeUrls(rig: CharacterRig): CharacterRig {
  return {
    ...rig,
    layers: rig.layers.map((layer) => ({
      ...layer,
      src: stripLocalSidecarOrigin(layer.src),
      spritesheet: layer.spritesheet
        ? {
            ...layer.spritesheet,
            src: stripLocalSidecarOrigin(layer.spritesheet.src) ?? layer.spritesheet.src,
          }
        : undefined,
    })),
    poses: rig.poses
      ? Object.fromEntries(
          Object.entries(rig.poses).map(([key, pose]) => [
            key,
            {
              ...pose,
              torsoSrc: stripLocalSidecarOrigin(pose.torsoSrc),
              armLeftSrc: stripLocalSidecarOrigin(pose.armLeftSrc),
              armRightSrc: stripLocalSidecarOrigin(pose.armRightSrc),
            },
          ])
        )
      : undefined,
    mimicry: rig.mimicry
      ? {
          ...rig.mimicry,
          eyesByEmotion: normalizeRigRecordUrls(rig.mimicry.eyesByEmotion),
          browsByEmotion: normalizeRigRecordUrls(rig.mimicry.browsByEmotion),
          blinkSrc: stripLocalSidecarOrigin(rig.mimicry.blinkSrc),
          mouthByViseme: normalizeRigRecordUrls(rig.mimicry.mouthByViseme),
          fxByKey: normalizeRigRecordUrls(rig.mimicry.fxByKey),
        }
      : undefined,
  };
}

export async function writeRigJsonToDisk(
  assetsRootDir: string,
  rig: CharacterRig
): Promise<string> {
  const normalized = normalizeRigRelativeUrls(rig);
  const charDir = join(assetsRootDir, "characters", sanitizeAssetId(normalized.id, "char"));
  mkdirSync(charDir, { recursive: true });
  const rigPath = join(charDir, "rig.json");
  await Bun.write(rigPath, JSON.stringify(normalized, null, 2));
  return rigPath;
}

function buildSeedWavBytes(
  durationSec: number,
  sampleFn: (t: number, durationSec: number) => number
): Uint8Array {
  const sr = 16000;
  const count = Math.max(800, Math.floor(sr * durationSec));
  const pcm = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const val = Math.max(-1, Math.min(1, sampleFn(i / sr, durationSec)));
    pcm[i] = Math.round(val * 26000);
  }
  const out = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(out.buffer);
  const put = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  put(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  out.set(new Uint8Array(pcm.buffer), 44);
  return out;
}

const SEED_BACKGROUNDS_SVG: Record<string, string> = {
  "lab_workbench.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#13223F"/>
      <stop offset="55%" stop-color="#0E1526"/>
      <stop offset="100%" stop-color="#090B12"/>
    </linearGradient>
    <radialGradient id="glow1" cx="50%" cy="28%" r="45%">
      <stop offset="0%" stop-color="#3E90FF" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#3E90FF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#g1)"/>
  <rect width="1080" height="1920" fill="url(#glow1)"/>
  <g stroke="#3E90FF" stroke-opacity="0.09" stroke-width="2">
    <line x1="0" y1="240" x2="1080" y2="240"/><line x1="0" y1="480" x2="1080" y2="480"/>
    <line x1="0" y1="720" x2="1080" y2="720"/><line x1="0" y1="960" x2="1080" y2="960"/>
    <line x1="270" y1="0" x2="270" y2="1380"/><line x1="540" y1="0" x2="540" y2="1380"/>
    <line x1="810" y1="0" x2="810" y2="1380"/>
  </g>
  <rect x="110" y="280" width="860" height="440" rx="32" fill="#0B1220" stroke="#3E90FF" stroke-opacity="0.32" stroke-width="4"/>
  <path d="M160 520 Q280 390 400 520 T640 520 T920 460" fill="none" stroke="#64D2FF" stroke-width="6" stroke-linecap="round"/>
  <rect x="0" y="1380" width="1080" height="540" fill="#101420"/>
  <line x1="0" y1="1380" x2="1080" y2="1380" stroke="#3E90FF" stroke-width="6" stroke-opacity="0.55"/>
  <rect x="120" y="1430" width="840" height="24" rx="12" fill="#1D2740"/>
</svg>`,
  "lab_kitchen_night.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1D1438"/>
      <stop offset="58%" stop-color="#121629"/>
      <stop offset="100%" stop-color="#090A10"/>
    </linearGradient>
    <radialGradient id="glow2" cx="72%" cy="22%" r="42%">
      <stop offset="0%" stop-color="#A855F7" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#A855F7" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#g2)"/>
  <rect width="1080" height="1920" fill="url(#glow2)"/>
  <rect x="580" y="220" width="380" height="460" rx="28" fill="#0D1020" stroke="#A855F7" stroke-opacity="0.35" stroke-width="4"/>
  <circle cx="830" cy="350" r="56" fill="#FDE68A" fill-opacity="0.85"/>
  <rect x="100" y="300" width="400" height="28" rx="14" fill="#22253E"/>
  <rect x="100" y="440" width="400" height="28" rx="14" fill="#22253E"/>
  <rect x="0" y="1390" width="1080" height="530" fill="#121322"/>
  <line x1="0" y1="1390" x2="1080" y2="1390" stroke="#A855F7" stroke-width="6" stroke-opacity="0.5"/>
</svg>`,
  "rooftop_dawn.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="g3" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#22173B"/>
      <stop offset="48%" stop-color="#5B2A58"/>
      <stop offset="76%" stop-color="#D97757"/>
      <stop offset="100%" stop-color="#14141D"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#g3)"/>
  <circle cx="540" cy="1120" r="190" fill="#FDE68A" fill-opacity="0.35"/>
  <path d="M0 1320 L0 1020 L130 1020 L130 1120 L250 1120 L250 920 L410 920 L410 1150 L570 1150 L570 860 L720 860 L720 1080 L880 1080 L880 960 L1080 960 L1080 1320 Z" fill="#131320" fill-opacity="0.88"/>
  <rect x="0" y="1380" width="1080" height="540" fill="#161622"/>
  <line x1="0" y1="1380" x2="1080" y2="1380" stroke="#F59E0B" stroke-width="5" stroke-opacity="0.6"/>
</svg>`,
};

/**
 * Ідемпотентно створює реальні файли засіяних фонів (9:16 SVG) та SFX (16kHz WAV)
 * у `workspace/assets`, щоб UI та рендер працювали з реальними URL `/api/media/assets/...`.
 */
export function ensureSeededMediaAssetsOnDisk(assetsRootDir: string): void {
  const bgDir = join(assetsRootDir, "backgrounds");
  const sfxDir = join(assetsRootDir, "sfx");
  mkdirSync(bgDir, { recursive: true });
  mkdirSync(sfxDir, { recursive: true });

  for (const [fileName, svg] of Object.entries(SEED_BACKGROUNDS_SVG)) {
    const dest = join(bgDir, fileName);
    if (!existsSync(dest)) {
      Bun.write(dest, svg);
    }
  }

  const sfxSpecs: Array<[string, number, (t: number, d: number) => number]> = [
    [
      "spring_pop.wav",
      0.34,
      (t) => Math.sin(2 * Math.PI * (240 + 480 * t) * t) * Math.exp(-t * 10),
    ],
    [
      "boot_chime.wav",
      0.48,
      (t) => {
        const freq = t < 0.16 ? 523.25 : t < 0.32 ? 659.25 : 783.99;
        return Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 4.5);
      },
    ],
    [
      "whoosh.wav",
      0.36,
      (t, d) => {
        const env = Math.sin((Math.PI * t) / d);
        const sweep = Math.sin(2 * Math.PI * (620 - 460 * (t / d)) * t);
        return sweep * env * 0.7;
      },
    ],
  ];

  for (const [fileName, dur, fn] of sfxSpecs) {
    const dest = join(sfxDir, fileName);
    if (!existsSync(dest)) {
      Bun.write(dest, buildSeedWavBytes(dur, fn));
    }
  }
}

const DEFAULT_PART_PIVOTS: Record<
  string,
  { labelUk: string; parent: string | null; zIndex: number; pivot: { x: number; y: number } }
> = {
  torso: { labelUk: "Торс", parent: null, zIndex: 10, pivot: { x: 100, y: 215 } },
  arm_left: { labelUk: "Ліва рука", parent: "torso", zIndex: 8, pivot: { x: 64, y: 162 } },
  arm_right: { labelUk: "Права рука", parent: "torso", zIndex: 22, pivot: { x: 136, y: 162 } },
  head: { labelUk: "Голова", parent: "torso", zIndex: 20, pivot: { x: 100, y: 146 } },
  head_base: { labelUk: "Голова (база)", parent: "torso", zIndex: 12, pivot: { x: 100, y: 146 } },
  hair: { labelUk: "Волосся (Spring)", parent: "head", zIndex: 25, pivot: { x: 100, y: 66 } },
  hair_back: { labelUk: "Волосся позаду", parent: "head_base", zIndex: 5, pivot: { x: 100, y: 66 } },
  hair_front: { labelUk: "Волосся спереду", parent: "head_base", zIndex: 20, pivot: { x: 100, y: 66 } },
  eyes: { labelUk: "Очі", parent: "head", zIndex: 23, pivot: { x: 100, y: 102 } },
  mouth: { labelUk: "Рот (Віземи A–X)", parent: "head", zIndex: 24, pivot: { x: 100, y: 126 } },
};

function matchLayerIdFromFilename(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  if (/^torso\b|body/.test(lower)) return "torso";
  if (/^head_base/.test(lower)) return "head_base";
  if (/^head\b/.test(lower)) return "head";
  if (/^hair_back/.test(lower)) return "hair_back";
  if (/^hair_front/.test(lower)) return "hair_front";
  if (/^hair\b|antenna/.test(lower)) return "hair";
  if (/arm_l|arm_left|hand_l/.test(lower)) return "arm_left";
  if (/arm_r|arm_right|hand_r/.test(lower)) return "arm_right";
  if (/eyes?_blink/.test(lower)) return "eyes_blink";
  if (/^eyes?\b/.test(lower)) return "eyes";
  const mouthMatch = lower.match(/mouth_([a-hx]|closed)/);
  if (mouthMatch?.[1]) {
    return mouthMatch[1] === "closed" ? "mouth_X" : `mouth_${mouthMatch[1].toUpperCase()}`;
  }
  if (/^mouth\b/.test(lower)) return "mouth";
  return null;
}

export interface CharacterLayerDefInput {
  id: string;
  labelUk?: string;
  parent?: string | null;
  zIndex?: number;
}

export interface BuildCharacterFromUploadInput {
  id: string;
  nameUk: string;
  format: "hybrid" | "svg" | "png";
  archetype: "human" | "robot";
  ttsVoice: string;
  primaryColor?: string;
  secondaryColor?: string;
  skinColor?: string;
  accentColor?: string;
  hairColor?: string;
  springLagSec?: number;
  proceduralFallback?: boolean;
  /** Редаговані користувачем шари (id, підпис, parent, zIndex) */
  layerDefs?: CharacterLayerDefInput[];
  /** Прив'язка голови та частин міміки у координатах viewBox */
  mimicryPlacement?: HeadMimicryPlacement;
  /** Мапа filename -> слот ("layer:torso", "pose:point:full", "pose:point:arm_right", "eyes:angry", "eyes:blink", "mouth:D", "fx:sparkle") */
  slotMap?: Record<string, string>;
  files: File[];
}

export async function createCharacterAssetsOnDisk(
  assetsRootDir: string,
  input: BuildCharacterFromUploadInput
) {
  const charId = sanitizeAssetId(input.id || input.nameUk, "char");
  const charDir = join(assetsRootDir, "characters", charId);
  mkdirSync(charDir, { recursive: true });

  const baseTemplate = DEFAULT_CHARACTER_RIGS[0]!;
  const layerDefsById = new Map<string, CharacterLayerDefInput>();
  for (const def of input.layerDefs ?? []) {
    const defId = typeof def?.id === "string" ? def.id.trim() : "";
    if (defId) layerDefsById.set(defId, def);
  }
  const layersMap = new Map<string, RigLayer>();
  const detectedVisemes = new Set<VisemeCode>();
  let detectedBlink = false;
  const savedFiles: string[] = [];
  const poses: NonNullable<CharacterRig["poses"]> = {};
  const eyesByEmotion: Record<string, string> = {};
  const browsByEmotion: Record<string, string> = {};
  const mouthByViseme: Record<string, string> = {};
  const fxByKey: Record<string, string> = {};
  const autoFullCanvas = {
    head: false,
    brows: false,
    eyes: false,
    mouth: false,
    fx: false,
  };
  let blinkSrc: string | undefined;

  for (const file of input.files) {
    const explicitSlot = input.slotMap?.[file.name];
    const safeName = sanitizeFileName(file.name);
    const dest = join(charDir, safeName);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await Bun.write(dest, bytes);
    const fullCanvasImage = isFullCanvasImageRatio(bytes);
    const relUrl = `characters/${charId}/${safeName}`;
    const mediaUrl = `/api/media/assets/${relUrl}`;
    savedFiles.push(relUrl);

    if (explicitSlot?.startsWith("pose:")) {
      const [, poseId, part = "full"] = explicitSlot.split(":");
      if (poseId) {
        const entry = poses[poseId] ?? {};
        if (part === "arm_left") entry.armLeftSrc = mediaUrl;
        else if (part === "arm_right") entry.armRightSrc = mediaUrl;
        else if (part === "torso") entry.torsoSrc = mediaUrl;
        else entry.fullSrc = mediaUrl;
        poses[poseId] = entry;
      }
      continue;
    }
    if (explicitSlot?.startsWith("eyes:")) {
      const emo = explicitSlot.slice(5);
      if (fullCanvasImage) autoFullCanvas.eyes = true;
      if (emo === "blink") {
        blinkSrc = mediaUrl;
        detectedBlink = true;
      } else if (emo) {
        eyesByEmotion[emo] = mediaUrl;
      }
      continue;
    }
    if (explicitSlot?.startsWith("brows:")) {
      const emo = explicitSlot.slice(6);
      if (emo) {
        browsByEmotion[emo] = mediaUrl;
        if (fullCanvasImage) autoFullCanvas.brows = true;
      }
      continue;
    }
    if (explicitSlot?.startsWith("mouth:")) {
      const code = explicitSlot.slice(6).toUpperCase() as VisemeCode;
      mouthByViseme[code] = mediaUrl;
      if (fullCanvasImage) autoFullCanvas.mouth = true;
      if (REQUIRED_VISEMES.includes(code)) detectedVisemes.add(code);
      continue;
    }
    if (explicitSlot?.startsWith("fx:")) {
      const fxKey = explicitSlot.slice(3);
      if (fxKey) {
        fxByKey[fxKey] = mediaUrl;
        if (fullCanvasImage) autoFullCanvas.fx = true;
      }
      continue;
    }

    const ext = extname(safeName).toLowerCase();
    const kind = ext === ".svg" ? "svg" : "png";
    const matchedId = explicitSlot?.startsWith("layer:")
      ? explicitSlot.slice(6)
      : matchLayerIdFromFilename(safeName);

    if (fullCanvasImage && matchedId) {
      if (matchedId === "head" || matchedId === "head_base") {
        autoFullCanvas.head = true;
      }
    }
    if (matchedId === "eyes_blink") {
      detectedBlink = true;
      blinkSrc = mediaUrl;
    }
    if (matchedId?.startsWith("mouth_")) {
      const code = matchedId.slice("mouth_".length) as VisemeCode;
      mouthByViseme[code] = mediaUrl;
      if (fullCanvasImage) autoFullCanvas.mouth = true;
      if (REQUIRED_VISEMES.includes(code)) detectedVisemes.add(code);
    }

    const id = matchedId ?? safeName.replace(/\.[^.]+$/, "");
    const preset = DEFAULT_PART_PIVOTS[id];
    const layerDef = layerDefsById.get(id);
    layersMap.set(id, {
      id,
      labelUk: layerDef?.labelUk?.trim() || preset?.labelUk || id,
      kind,
      parent: layerDef
        ? layerDef.parent ?? null
        : preset?.parent ??
          (id.startsWith("mouth_") || id === "eyes_blink"
            ? "head"
            : id === "legs"
              ? null
              : "torso"),
      src: mediaUrl,
      place: fullCanvasImage
        ? { x: 0, y: 0, width: 200, height: 300 }
        : undefined,
      zIndex:
        typeof layerDef?.zIndex === "number" && Number.isFinite(layerDef.zIndex)
          ? layerDef.zIndex
          : preset?.zIndex ?? (id === "legs" ? 5 : 15),
      pivot: preset?.pivot ?? { x: 100, y: 150 },
      offset: { x: 0, y: 0 },
      spring:
        id === "hair" ||
        id === "antenna" ||
        id === "hair_back" ||
        id === "hair_front"
          ? { stiffness: 170, damping: 12, mass: 1, maxAngle: 16, lagSec: input.springLagSec ?? 0.08 }
          : undefined,
      visible: true,
    });
  }

  // Якщо файли не завантажувались або бракує базових шарів — додаємо векторну основу з пресету,
  // але НЕ маскуємо відсутність візем/моргання, якщо користувач явно завантажив часткові PNG-шари.
  const hasUploadedFiles = input.files.length > 0;
  const hasLayerDefs = layerDefsById.size > 0;
  for (const baseLayer of baseTemplate.layers) {
    if (!layersMap.has(baseLayer.id)) {
      const isMimicryLayer =
        baseLayer.id === "eyes" || baseLayer.id === "mouth";
      if (hasLayerDefs && !layerDefsById.has(baseLayer.id) && !isMimicryLayer) {
        continue;
      }
      if (hasUploadedFiles && isMimicryLayer) {
        continue;
      }
      const layerDef = layerDefsById.get(baseLayer.id);
      layersMap.set(baseLayer.id, {
        ...baseLayer,
        labelUk: layerDef?.labelUk?.trim() || baseLayer.labelUk,
        parent: layerDef ? layerDef.parent ?? null : baseLayer.parent,
        zIndex:
          typeof layerDef?.zIndex === "number" && Number.isFinite(layerDef.zIndex)
            ? layerDef.zIndex
            : baseLayer.zIndex,
        spring:
          baseLayer.id === "hair" || baseLayer.id === "antenna"
            ? {
                stiffness: 170,
                damping: 12,
                mass: 1,
                maxAngle: 16,
                lagSec: input.springLagSec ?? 0.08,
              }
            : undefined,
      });
    }
  }

  const useProceduralFallback = input.proceduralFallback === true;
  const basePlacement = input.mimicryPlacement ?? createDefaultMimicryPlacement();
  const placement: HeadMimicryPlacement = {
    ...basePlacement,
    head: autoFullCanvas.head
      ? createFullCanvasPlacement()
      : basePlacement.head,
    brows: autoFullCanvas.brows
      ? createFullCanvasPlacement()
      : basePlacement.brows,
    eyes: autoFullCanvas.eyes
      ? createFullCanvasPlacement()
      : basePlacement.eyes,
    mouth: autoFullCanvas.mouth
      ? createFullCanvasPlacement()
      : basePlacement.mouth,
    fx:
      autoFullCanvas.fx && basePlacement.fx
        ? createFullCanvasPlacement()
        : basePlacement.fx,
  };
  const hasMimicryData =
    Object.keys(eyesByEmotion).length > 0 ||
    Object.keys(browsByEmotion).length > 0 ||
    Object.keys(mouthByViseme).length > 0 ||
    Object.keys(fxByKey).length > 0 ||
    Boolean(blinkSrc) ||
    useProceduralFallback ||
    Boolean(input.mimicryPlacement);

  const rig: CharacterRig = {
    version: 1,
    id: charId,
    nameUk: input.nameUk.trim() || charId,
    fileName: "rig.json",
    format: input.format,
    archetype: input.archetype,
    ttsVoice: input.ttsVoice || "uk-UA-OstapNeural",
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: input.primaryColor || "#3E90FF",
      secondary: input.secondaryColor || "#1E293B",
      skin: input.skinColor || "#F4C9A8",
      accent: input.accentColor || "#64D2FF",
      hair: input.hairColor || "#1F2433",
    },
    layers: Array.from(layersMap.values()).sort((a, b) => a.zIndex - b.zIndex),
    poses: Object.keys(poses).length > 0 ? poses : undefined,
    mimicry: hasMimicryData
      ? {
          eyesByEmotion,
          browsByEmotion,
          blinkSrc,
          mouthByViseme,
          fxByKey,
          proceduralFallback: useProceduralFallback,
          placement,
        }
      : undefined,
    mouthVisemes:
      useProceduralFallback || !hasUploadedFiles
        ? [...REQUIRED_VISEMES]
        : Array.from(detectedVisemes),
    hasEyesBlink: useProceduralFallback || !hasUploadedFiles ? true : detectedBlink,
  };

  await writeRigJsonToDisk(assetsRootDir, rig);
  const validation = validateCharacterRig(rig);
  return { rig, validation, savedFiles };
}

export async function saveBackgroundAssetsOnDisk(
  assetsRootDir: string,
  bgIdRaw: string,
  bgFile: File,
  fgFile: File | null
): Promise<{ filePath: string; previewPath: string; foregroundPath?: string }> {
  const bgId = sanitizeAssetId(bgIdRaw, "background");
  const bgDir = join(assetsRootDir, "backgrounds", bgId);
  mkdirSync(bgDir, { recursive: true });

  const ext = extname(sanitizeFileName(bgFile.name)) || ".png";
  const bgFileName = `bg${ext}`;
  let bgBytes: Uint8Array = new Uint8Array(await bgFile.arrayBuffer());
  const lowerExt = ext.toLowerCase();
  if (lowerExt !== ".svg") {
    try {
      const source = new Bun.Image(bgBytes);
      const meta = await new Bun.Image(bgBytes).metadata();
      const isPortraitRatio =
        Math.abs(meta.width / meta.height - 1080 / 1920) < 0.015;
      if (isPortraitRatio && (meta.width !== 1080 || meta.height !== 1920)) {
        const resized = source.resize(1080, 1920, { fit: "fill" });
        bgBytes =
          lowerExt === ".png"
            ? await resized.png().bytes()
            : lowerExt === ".webp"
              ? await resized.webp({ quality: 88 }).bytes()
              : lowerExt === ".avif"
                ? await resized.avif().bytes()
                : await resized.jpeg({ quality: 88 }).bytes();
      }
    } catch {
      // Невідомий/пошкоджений формат — зберігаємо оригінал як є.
    }
  }
  await Bun.write(join(bgDir, bgFileName), bgBytes);
  const relBg = `backgrounds/${bgId}/${bgFileName}`;

  let foregroundPath: string | undefined;
  if (fgFile && fgFile.size > 0) {
    const fgExt = extname(sanitizeFileName(fgFile.name)) || ".png";
    const fgFileName = `fg${fgExt}`;
    await Bun.write(join(bgDir, fgFileName), new Uint8Array(await fgFile.arrayBuffer()));
    foregroundPath = `/api/media/assets/backgrounds/${bgId}/${fgFileName}`;
  }

  const filePath = `/api/media/assets/${relBg}`;
  return {
    filePath,
    previewPath: existsSync(join(bgDir, bgFileName)) ? filePath : filePath,
    foregroundPath,
  };
}

function removeSafeAssetEntry(
  assetsRootDir: string,
  relPath: string,
  recursive: boolean
): string | null {
  const fullPath = resolveSafeAssetFilePath(assetsRootDir, relPath);
  if (!fullPath || !existsSync(fullPath)) return null;
  const stat = statSync(fullPath);
  if (recursive ? !stat.isDirectory() : !stat.isFile()) return null;
  rmSync(fullPath, { recursive, force: true });
  return relPath;
}

export async function deleteAssetFilesOnDisk(
  assetsRootDir: string,
  asset: {
    id: string;
    kind: string;
    file_path: string;
    meta_json?: string;
  }
): Promise<string[]> {
  const removed: string[] = [];
  const push = (relPath: string | null) => {
    if (relPath) removed.push(relPath);
  };

  if (asset.kind === "character") {
    const rawId = asset.id.replace(/^char_/, "");
    const charId = sanitizeAssetId(rawId, rawId);
    if (charId) {
      push(removeSafeAssetEntry(assetsRootDir, `characters/${charId}`, true));
    }
    return removed;
  }

  if (asset.kind === "background") {
    let filePath = asset.file_path;
    let metaId: string | undefined;
    try {
      const meta = JSON.parse(asset.meta_json || "{}") as {
        id?: string;
        filePath?: string;
      };
      if (typeof meta.id === "string" && meta.id.trim()) metaId = meta.id;
      if (typeof meta.filePath === "string" && meta.filePath.startsWith("/api/media/assets/")) {
        filePath = meta.filePath;
      }
    } catch {
      // ignore malformed meta
    }
    const isUploaded =
      filePath.startsWith("/api/media/assets/backgrounds/") ||
      asset.file_path.startsWith("/api/media/assets/backgrounds/");
    if (isUploaded) {
      const bgId = sanitizeAssetId(
        metaId ?? asset.id.replace(/^bg_/, ""),
        asset.id.replace(/^bg_/, "")
      );
      if (bgId) {
        push(removeSafeAssetEntry(assetsRootDir, `backgrounds/${bgId}`, true));
      }
    }
    return removed;
  }

  if (asset.file_path.startsWith("/api/media/assets/")) {
    const relPath = asset.file_path.slice("/api/media/assets/".length);
    push(removeSafeAssetEntry(assetsRootDir, relPath, false));
  }
  return removed;
}
