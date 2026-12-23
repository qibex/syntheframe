import { z } from "zod";
import { ActSchema, type Act } from "./actions";
import { EmotionSchema } from "./emotions";
import {
  CastDepthSchema,
  CastFaceSchema,
  SceneAtmosphereSchema,
  SceneDslSchema,
  SceneForegroundSchema,
  SceneLightingSchema,
  type CastEntryObject,
  type SceneDsl,
  type StageSlot,
} from "./episode";
import {
  CharacterRigSchema,
  REQUIRED_VISEMES,
  type CharacterRig,
  type RigLayer,
} from "./rig";

const COMPACT_POS_TO_SLOT: Record<string, StageSlot> = {
  L: "left",
  C: "center",
  R: "right",
  left: "left",
  center: "center",
  right: "right",
  OFF_L: "OFF_L",
  OFF_R: "OFF_R",
};

export const CompactCastActorSchema = z.object({
  chr: z.string().min(1),
  pos: z
    .enum(["L", "C", "R", "OFF_L", "OFF_R", "left", "center", "right"])
    .default("C"),
  e: EmotionSchema.optional(),
  face: CastFaceSchema.optional(),
  y: z.number().min(-60).max(60).optional(),
  scale: z.number().min(0.4).max(2.2).optional(),
  depth: CastDepthSchema.optional(),
});

export const CompactCameraSchema = z.object({
  z: z.number().positive().default(1.0),
  x: z.number().default(0),
  y: z.number().default(0),
});

export const CompactSceneInputSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  bg: z.string().min(1),
  cam: z.union([
    CompactCameraSchema,
    z.enum(["wide", "mid", "close"]),
    z.object({
      shot: z.enum(["wide", "mid", "close"]).default("wide"),
      zoom: z.number().positive().default(1),
      x: z.number().default(0),
      y: z.number().default(0),
    }),
  ]),
  framing: z.enum(["medium", "wide", "closeup"]).optional(),
  atmosphere: SceneAtmosphereSchema.optional(),
  lighting: SceneLightingSchema.optional(),
  foreground: SceneForegroundSchema.optional(),
  autoDirector: z.boolean().optional(),
  cast: z.union([
    z.record(z.string().min(1), CompactCastActorSchema),
    z.array(z.unknown()),
  ]),
  lines: z
    .array(
      z.object({
        id: z.string().min(1),
        who: z.string().min(1),
        e: EmotionSchema.default("calm"),
        t: z.string().min(1),
      })
    )
    .default([]),
  acts: z.array(ActSchema).default([]),
});

function resolveAlias(id: string, aliasMap: Record<string, string>): string {
  return aliasMap[id] ?? id;
}

function normalizeActAliases(act: Act, aliasMap: Record<string, string>): Act {
  switch (act.do) {
    case "cam": {
      const target = act.target ?? act.to;
      return {
        ...act,
        shot: act.shot ?? act.type ?? "mid",
        zoom: act.zoom ?? act.z,
        target: target ? resolveAlias(target, aliasMap) : undefined,
      };
    }
    case "move":
      return {
        ...act,
        who: resolveAlias(act.who, aliasMap),
        to:
          typeof act.to === "string"
            ? resolveAlias(act.to, aliasMap)
            : act.to,
      };
    case "emote":
    case "react":
      return { ...act, who: resolveAlias(act.who, aliasMap) };
    case "throw":
      return {
        ...act,
        from: resolveAlias(act.from, aliasMap),
        to: resolveAlias(act.to, aliasMap),
      };
    case "prop":
    case "custom":
      return act.who ? { ...act, who: resolveAlias(act.who, aliasMap) } : act;
    case "sfx":
    case "cutaway":
      return act;
  }
}

/**
 * Приймає як канонічний SceneDsl, так і ультра-компактний JSON від LLM із ARCHITECTURE.md
 * (з мапою cast-аліасів `{ k: { chr: "kai", pos: "L" } }` та `cam: { z, x, y }`).
 */
export function normalizeCompactSceneDsl(raw: unknown): SceneDsl {
  const direct = SceneDslSchema.safeParse(raw);
  if (direct.success) return direct.data;

  const parsed = CompactSceneInputSchema.parse(raw);
  const aliasMap: Record<string, string> = {};
  const castEntries: CastEntryObject[] = [];

  if (!Array.isArray(parsed.cast)) {
    for (const [alias, spec] of Object.entries(parsed.cast)) {
      aliasMap[alias] = spec.chr;
      const slot = COMPACT_POS_TO_SLOT[spec.pos] ?? "center";
      const face = spec.face ?? (slot === "right" || slot === "OFF_R" ? "left" : "right");
      castEntries.push({
        id: spec.chr,
        slot,
        flip: face === "left",
        face,
        e: spec.e,
        y: spec.y,
        scale: spec.scale,
        depth: spec.depth,
      });
    }
  }

  const cam =
    typeof parsed.cam === "object" && "z" in parsed.cam
      ? {
          shot: (parsed.cam.z >= 1.35
            ? "close"
            : parsed.cam.z >= 1.12
              ? "mid"
              : "wide") as "wide" | "mid" | "close",
          zoom: parsed.cam.z,
          x: parsed.cam.x,
          y: parsed.cam.y,
        }
      : parsed.cam;

  const candidate = {
    id: parsed.id,
    title: parsed.title ?? parsed.id,
    bg: parsed.bg,
    framing: parsed.framing,
    atmosphere: parsed.atmosphere,
    lighting: parsed.lighting,
    foreground: parsed.foreground,
    autoDirector: parsed.autoDirector,
    cam,
    cast: Array.isArray(parsed.cast) ? parsed.cast : castEntries,
    lines: parsed.lines.map((l) => ({
      ...l,
      who: resolveAlias(l.who, aliasMap),
    })),
    acts: parsed.acts.map((a) => normalizeActAliases(a, aliasMap)),
  };

  return SceneDslSchema.parse(candidate);
}

export const CompactRigPartSchema = z.object({
  src: z.string().min(1).optional(),
  sprites: z.string().min(1).optional(),
  parent: z.string().min(1).nullable().optional(),
  pivot: z.tuple([z.number(), z.number()]).optional(),
  pos: z.tuple([z.number(), z.number()]).optional(),
  spring: z.number().min(0).max(1).optional(),
  z: z.number().int().default(10),
});

export const CompactRigV2Schema = z.object({
  id: z.string().min(1),
  nameUk: z.string().min(1).optional(),
  type: z.enum(["png_rig", "svg_rig", "hybrid"]).default("png_rig"),
  ttsVoice: z.string().min(1).default("uk-UA-OstapNeural"),
  parts: z.record(z.string().min(1), CompactRigPartSchema),
});

export type CompactRigV2 = z.infer<typeof CompactRigV2Schema>;

/** Конвертує компактний rig.json (з `parts`) у канонічний CharacterRig. */
export function normalizeCompactRigV2(raw: unknown): CharacterRig {
  const direct = CharacterRigSchema.safeParse(raw);
  if (direct.success) return direct.data;

  const parsed = CompactRigV2Schema.parse(raw);
  const layers: RigLayer[] = Object.entries(parsed.parts).map(([partId, p]) => ({
    id: partId,
    labelUk: partId,
    kind: p.sprites ? "spritesheet" : parsed.type === "svg_rig" ? "svg" : "png",
    parent: p.parent ?? null,
    src: p.src ?? p.sprites,
    zIndex: p.z,
    pivot: {
      x: Math.round((p.pivot?.[0] ?? 0.5) * 200),
      y: Math.round((p.pivot?.[1] ?? 0.5) * 300),
    },
    offset: { x: p.pos?.[0] ?? 0, y: p.pos?.[1] ?? 0 },
    spring:
      p.spring !== undefined
        ? {
            stiffness: 180,
            damping: 14,
            mass: 1,
            maxAngle: Math.round(p.spring * 120),
            lagSec: Math.min(0.5, p.spring),
          }
        : undefined,
    visible: true,
  }));

  return CharacterRigSchema.parse({
    version: 1,
    id: parsed.id,
    nameUk: parsed.nameUk ?? parsed.id,
    fileName: "rig.json",
    format: parsed.type === "svg_rig" ? "svg" : "png",
    archetype: "human",
    ttsVoice: parsed.ttsVoice,
    viewBox: { width: 200, height: 300 },
    palette: {
      primary: "#3E90FF",
      secondary: "#1C1C22",
      skin: "#F2D3BC",
      accent: "#64D2FF",
      hair: "#1F2433",
    },
    layers,
    mouthVisemes: [...REQUIRED_VISEMES],
    hasEyesBlink: true,
  });
}

export const ARCHITECTURE_SAMPLE_SCENE_JSON = `{
  "id": "ep01_s02",
  "bg": "room_night_3am",
  "cam": { "z": 1.0, "x": 0, "y": 0 },
  "cast": {
    "k": { "chr": "kai", "pos": "L", "e": "tired" },
    "m": { "chr": "mira", "pos": "R", "e": "smug" },
    "s": { "chr": "unit7", "pos": "C", "e": "manic" }
  },
  "lines": [
    { "id": "l1", "who": "k", "e": "shock", "t": "Третя ночі, дедлайн згорів, а ти пропонуєш ще скролити?" },
    { "id": "l2", "who": "s", "e": "manic", "t": "Один відосик ще нікого не вбивав!" }
  ],
  "acts": [
    { "at": "l1", "do": "cam", "type": "whip", "to": "k", "z": 1.35 },
    { "at": "l1", "dt": 0.4, "do": "emote", "who": "m", "e": "eye_roll", "fx": "vape_smoke" },
    { "at": "l2", "do": "move", "who": "s", "to": "k", "style": "fly", "dur": 0.5 },
    {
      "at": "after:l2",
      "do": "custom",
      "preset": "screen_glitch_burn",
      "dur": 1.0,
      "hint": "spark laughs maniacally as the phone screen glitches and catches fire",
      "fallback": { "do": "cam", "type": "shake", "p": 3 }
    }
  ]
}`;
