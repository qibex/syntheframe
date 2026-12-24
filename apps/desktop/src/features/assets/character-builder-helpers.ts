import {
  DEFAULT_CHARACTER_RIGS,
  REQUIRED_VISEMES,
  createDefaultMimicryPlacement,
  type CharacterRig,
  type HeadMimicryPlacement,
  type RigLayer,
  type VisemeCode,
} from "@syntheframe/dsl";
import type { BodyLayerDef } from "./layer-presets";

export interface DraftRigBuildInput {
  effectiveId: string;
  nameUk: string;
  rigFormat: "png" | "svg" | "hybrid";
  archetype: "human" | "robot";
  ttsVoice: string;
  primaryColor: string;
  hairColor: string;
  proceduralFallback: boolean;
  mimicryPlacement: HeadMimicryPlacement;
  layerDefs: BodyLayerDef[];
  slotFiles: Record<string, File>;
  blobUrls: Record<string, string>;
  /** Існуючий риг для режиму редагування — зберігає наявні файли, пози та міміку. */
  baseRig?: CharacterRig;
}

function buildSpring(lagSec = 0.08) {
  return { stiffness: 170, damping: 12, mass: 1, maxAngle: 16, lagSec };
}

export function buildDraftPreviewRig(input: DraftRigBuildInput): CharacterRig {
  const base = input.baseRig ?? DEFAULT_CHARACTER_RIGS[0]!;
  const baseMimicry = input.baseRig?.mimicry;
  const eyesByEmotion: Record<string, string> = {
    ...(baseMimicry?.eyesByEmotion ?? {}),
  };
  const browsByEmotion: Record<string, string> = {
    ...(baseMimicry?.browsByEmotion ?? {}),
  };
  const mouthByViseme: Record<string, string> = {
    ...(baseMimicry?.mouthByViseme ?? {}),
  };
  const fxByKey: Record<string, string> = { ...(baseMimicry?.fxByKey ?? {}) };
  const poses: NonNullable<CharacterRig["poses"]> = {
    ...(input.baseRig?.poses ?? {}),
  };
  const detectedVis = new Set<VisemeCode>();

  for (const [slotKey, url] of Object.entries(input.blobUrls)) {
    if (slotKey.startsWith("eyes:") && slotKey !== "eyes:blink") {
      eyesByEmotion[slotKey.slice(5)] = url;
    } else if (slotKey.startsWith("brows:")) {
      browsByEmotion[slotKey.slice(6)] = url;
    } else if (slotKey.startsWith("mouth:")) {
      const v = slotKey.slice(6) as VisemeCode;
      mouthByViseme[v] = url;
      detectedVis.add(v);
    } else if (slotKey.startsWith("fx:")) {
      const key = slotKey.slice(3);
      if (key) fxByKey[key] = url;
    } else if (slotKey.startsWith("pose:")) {
      const [, poseId, part = "full"] = slotKey.split(":");
      if (poseId) {
        const entry = { ...(poses[poseId] ?? {}) };
        if (part === "arm_right") entry.armRightSrc = url;
        else entry.fullSrc = url;
        poses[poseId] = entry;
      }
    }
  }

  const baseById = new Map(base.layers.map((l) => [l.id, l]));
  const layers: RigLayer[] = [];
  const includedIds = new Set<string>();

  for (const def of input.layerDefs) {
    if (!def.id.trim()) continue;
    const baseLayer = baseById.get(def.id);
    const uploadUrl = input.blobUrls[`layer:${def.id}`];
    if (!baseLayer && !uploadUrl) continue;
    const uploadKind = input.rigFormat === "svg" ? "svg" : "png";
    layers.push({
      id: def.id,
      labelUk: def.labelUk.trim() || def.id,
      kind: uploadUrl ? uploadKind : baseLayer?.kind ?? uploadKind,
      parent: def.parent,
      src: uploadUrl ?? baseLayer?.src,
      place: def.place,
      zIndex: Number.isFinite(def.zIndex) ? def.zIndex : baseLayer?.zIndex ?? 15,
      pivot: baseLayer?.pivot ?? { x: 100, y: 150 },
      offset: baseLayer?.offset ?? { x: 0, y: 0 },
      spritesheet: baseLayer?.spritesheet,
      spring:
        baseLayer?.spring ??
        (def.id === "hair" || def.id === "antenna" ? buildSpring() : undefined),
      visible: baseLayer?.visible ?? true,
    });
    includedIds.add(def.id);
  }

  for (const baseLayer of base.layers) {
    if (includedIds.has(baseLayer.id)) continue;
    if (baseLayer.id !== "eyes" && baseLayer.id !== "mouth") continue;
    layers.push(baseLayer);
    includedIds.add(baseLayer.id);
  }

  layers.sort((a, b) => a.zIndex - b.zIndex);

  const hasUploads = Object.keys(input.slotFiles).length > 0;
  const hasNewVisemes = Object.keys(input.blobUrls).some((k) =>
    k.startsWith("mouth:")
  );
  const hasNewBlink = Boolean(input.blobUrls["eyes:blink"]);
  return {
    ...base,
    id: input.effectiveId,
    nameUk: input.nameUk.trim() || "Новий персонаж",
    format: input.rigFormat,
    archetype: input.archetype,
    ttsVoice: input.ttsVoice,
    palette: {
      ...base.palette,
      primary: input.primaryColor,
      hair: input.hairColor,
    },
    layers,
    poses: Object.keys(poses).length > 0 ? poses : undefined,
    mimicry: {
      eyesByEmotion,
      browsByEmotion,
      blinkSrc: input.blobUrls["eyes:blink"] ?? baseMimicry?.blinkSrc,
      mouthByViseme,
      fxByKey,
      proceduralFallback: input.proceduralFallback,
      placement: input.mimicryPlacement,
    },
    mouthVisemes: input.baseRig
      ? input.proceduralFallback || hasNewVisemes
        ? Array.from(detectedVis)
        : input.baseRig.mouthVisemes
      : input.proceduralFallback || !hasUploads
        ? [...REQUIRED_VISEMES]
        : Array.from(detectedVis),
    hasEyesBlink: input.baseRig
      ? input.proceduralFallback || hasNewBlink || input.baseRig.hasEyesBlink
      : input.proceduralFallback || !hasUploads || hasNewBlink,
  };
}

export function buildCharacterUploadFormData(
  input: Omit<DraftRigBuildInput, "blobUrls">
): FormData {
  const form = new FormData();
  form.append("nameUk", input.nameUk.trim());
  form.append("id", input.effectiveId);
  form.append("format", input.rigFormat);
  form.append("archetype", input.archetype);
  form.append("ttsVoice", input.ttsVoice);
  form.append("primaryColor", input.primaryColor);
  form.append("hairColor", input.hairColor);
  form.append("proceduralFallback", String(input.proceduralFallback));
  form.append(
    "mimicryPlacement",
    JSON.stringify(input.mimicryPlacement ?? createDefaultMimicryPlacement())
  );
  form.append(
    "layerDefs",
    JSON.stringify(
      input.layerDefs.map(({ id, labelUk, parent, zIndex }) => ({
        id,
        labelUk,
        parent,
        zIndex,
      }))
    )
  );

  const slotMap: Record<string, string> = {};
  Object.entries(input.slotFiles).forEach(([slotKey, origFile], idx) => {
    const ext = origFile.name.match(/\.[^.]+$/)?.[0] ?? ".png";
    const uniqueName = `${slotKey.replace(/:/g, "_")}_${idx}${ext}`;
    const renamed = new File([origFile], uniqueName, { type: origFile.type });
    slotMap[uniqueName] = slotKey;
    form.append("files", renamed);
  });
  form.append("slotMap", JSON.stringify(slotMap));
  return form;
}
