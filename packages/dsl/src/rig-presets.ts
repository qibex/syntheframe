import { REQUIRED_VISEMES, type CharacterRig, type RigLayer } from "./rig";

function buildStandardMouthFrames() {
  const frames: Record<string, { col: number; row: number }> = {};
  REQUIRED_VISEMES.forEach((v, idx) => {
    frames[`mouth_${v}`] = { col: idx, row: 0 };
  });
  return frames;
}

function buildHumanLayers(id: string, includeBlink = true, includeAllMouth = true): RigLayer[] {
  const mouthFrames = buildStandardMouthFrames();
  if (!includeAllMouth) {
    delete mouthFrames.mouth_F;
    delete mouthFrames.mouth_G;
    delete mouthFrames.mouth_H;
  }

  return [
    {
      id: "torso",
      labelUk: "Торс",
      kind: "svg",
      parent: null,
      zIndex: 10,
      pivot: { x: 100, y: 215 },
      offset: { x: 0, y: 0 },
      visible: true,
    },
    {
      id: "arm_left",
      labelUk: "Ліва рука",
      kind: "png",
      parent: "torso",
      src: `assets/characters/${id}/arm_left.png`,
      zIndex: 8,
      pivot: { x: 64, y: 162 },
      offset: { x: 0, y: 0 },
      visible: true,
    },
    {
      id: "arm_right",
      labelUk: "Права рука",
      kind: "png",
      parent: "torso",
      src: `assets/characters/${id}/arm_right.png`,
      zIndex: 22,
      pivot: { x: 136, y: 162 },
      offset: { x: 0, y: 0 },
      visible: true,
    },
    {
      id: "head",
      labelUk: "Голова",
      kind: "svg",
      parent: "torso",
      zIndex: 20,
      pivot: { x: 100, y: 146 },
      offset: { x: 0, y: 0 },
      visible: true,
    },
    {
      id: "hair",
      labelUk: "Волосся (Spring)",
      kind: "svg",
      parent: "head",
      zIndex: 25,
      pivot: { x: 100, y: 66 },
      offset: { x: 0, y: 0 },
      spring: { stiffness: 170, damping: 12, mass: 1, maxAngle: 16, lagSec: 0.09 },
      visible: true,
    },
    {
      id: "eyes",
      labelUk: "Очі (Спрайт-лист)",
      kind: "spritesheet",
      parent: "head",
      zIndex: 23,
      pivot: { x: 100, y: 102 },
      offset: { x: 0, y: 0 },
      spritesheet: {
        src: `assets/characters/${id}/eyes_sheet.png`,
        frameWidth: 64,
        frameHeight: 32,
        frames: includeBlink
          ? { eyes_open: { col: 0, row: 0 }, eyes_blink: { col: 1, row: 0 } }
          : { eyes_open: { col: 0, row: 0 } },
      },
      visible: true,
    },
    {
      id: "mouth",
      labelUk: "Рот (Віземи A–X)",
      kind: "spritesheet",
      parent: "head",
      zIndex: 24,
      pivot: { x: 100, y: 126 },
      offset: { x: 0, y: 0 },
      spritesheet: {
        src: `assets/characters/${id}/mouth_sheet.png`,
        frameWidth: 48,
        frameHeight: 32,
        frames: mouthFrames,
      },
      visible: true,
    },
  ];
}

export const DEFAULT_CHARACTER_RIGS: readonly CharacterRig[] = [
  {
    version: 1,
    id: "kai",
    nameUk: "Кай",
    fileName: "kai_rig_v3.json",
    format: "hybrid",
    archetype: "human",
    ttsVoice: "uk-UA-OstapNeural",
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: "#3E90FF",
      secondary: "#1E293B",
      skin: "#F4C9A8",
      accent: "#64D2FF",
      hair: "#1F2433",
    },
    layers: buildHumanLayers("kai", true, true),
    mouthVisemes: [...REQUIRED_VISEMES],
    hasEyesBlink: true,
  },
  {
    version: 1,
    id: "mira",
    nameUk: "Міра",
    fileName: "mira_rig_v2.json",
    format: "hybrid",
    archetype: "human",
    ttsVoice: "uk-UA-PolinaNeural",
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: "#FFB340",
      secondary: "#2B1E0E",
      skin: "#F6D1B8",
      accent: "#FACC15",
      hair: "#4A235A",
    },
    layers: buildHumanLayers("mira", true, true),
    mouthVisemes: [...REQUIRED_VISEMES],
    hasEyesBlink: true,
  },
  {
    version: 1,
    id: "unit7",
    nameUk: "Юніт-7",
    fileName: "unit7_toaster.json",
    format: "svg",
    archetype: "robot",
    ttsVoice: "espeak-uk-robot",
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: "#C084FC",
      secondary: "#241833",
      skin: "#2A2B36",
      accent: "#30D158",
      hair: "#C084FC",
    },
    layers: [
      {
        id: "torso",
        labelUk: "Корпус тостера",
        kind: "svg",
        parent: null,
        zIndex: 10,
        pivot: { x: 100, y: 215 },
        offset: { x: 0, y: 0 },
        visible: true,
      },
      {
        id: "head",
        labelUk: "Дисплей-голова",
        kind: "svg",
        parent: "torso",
        zIndex: 20,
        pivot: { x: 100, y: 148 },
        offset: { x: 0, y: 0 },
        visible: true,
      },
      {
        id: "hair",
        labelUk: "Антена (Spring)",
        kind: "svg",
        parent: "head",
        zIndex: 25,
        pivot: { x: 100, y: 74 },
        offset: { x: 0, y: 0 },
        spring: { stiffness: 210, damping: 10, mass: 0.8, maxAngle: 24, lagSec: 0.06 },
        visible: true,
      },
      {
        id: "arm_left",
        labelUk: "Лівий маніпулятор",
        kind: "svg",
        parent: "torso",
        zIndex: 8,
        pivot: { x: 56, y: 174 },
        offset: { x: 0, y: 0 },
        visible: true,
      },
      {
        id: "arm_right",
        labelUk: "Правий маніпулятор",
        kind: "svg",
        parent: "torso",
        zIndex: 22,
        pivot: { x: 144, y: 174 },
        offset: { x: 0, y: 0 },
        visible: true,
      },
      {
        id: "eyes",
        labelUk: "LED-очі (eyes_blink)",
        kind: "spritesheet",
        parent: "head",
        zIndex: 23,
        pivot: { x: 100, y: 108 },
        offset: { x: 0, y: 0 },
        spritesheet: {
          src: "assets/characters/unit7/eyes_sheet.png",
          frameWidth: 64,
          frameHeight: 28,
          frames: { eyes_open: { col: 0, row: 0 }, eyes_blink: { col: 1, row: 0 } },
        },
        visible: true,
      },
      {
        id: "mouth",
        labelUk: "LED-еквалайзер (A–X)",
        kind: "spritesheet",
        parent: "head",
        zIndex: 24,
        pivot: { x: 100, y: 132 },
        offset: { x: 0, y: 0 },
        spritesheet: {
          src: "assets/characters/unit7/mouth_sheet.png",
          frameWidth: 48,
          frameHeight: 24,
          frames: buildStandardMouthFrames(),
        },
        visible: true,
      },
    ],
    mouthVisemes: [...REQUIRED_VISEMES],
    hasEyesBlink: true,
  },
  {
    version: 1,
    id: "pip",
    nameUk: "Піп",
    fileName: "pip_draft.json",
    format: "png",
    archetype: "human",
    ttsVoice: "espeak-uk-male",
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: "#FF6961",
      secondary: "#2D1416",
      skin: "#F5CBA7",
      accent: "#FFB340",
      hair: "#2D3436",
    },
    layers: buildHumanLayers("pip", true, true),
    mouthVisemes: [...REQUIRED_VISEMES],
    hasEyesBlink: true,
  },
];

export function getDefaultRigById(id: string): CharacterRig {
  const norm = id.trim().toLowerCase();
  return (
    DEFAULT_CHARACTER_RIGS.find((r) => r.id === norm) ??
    DEFAULT_CHARACTER_RIGS[0]!
  );
}
