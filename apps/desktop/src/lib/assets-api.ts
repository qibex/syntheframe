import {
  DEFAULT_CHARACTER_RIGS,
  validateCharacterRig,
  type BackgroundMeta,
  type CharacterRig,
  type RigValidationReport,
  type SceneDsl,
} from "@syntheframe/dsl";
import { getSidecarBaseUrl } from "./sidecar";

export interface CharacterAssetItem {
  assetId: string;
  rig: CharacterRig;
  validation: RigValidationReport;
}

export interface SimpleAssetItem {
  id: string;
  kind: string;
  name: string;
  file_path: string;
  is_valid: number;
  meta?: BackgroundMeta;
}

export interface CustomPresetItem {
  id: string;
  name: string;
  description_uk: string;
  gsapConfig: Record<string, unknown>;
  fallback_action: string;
}

export interface AssetsLibraryPayload {
  characters: CharacterAssetItem[];
  backgrounds: SimpleAssetItem[];
  sfx: SimpleAssetItem[];
  customPresets: CustomPresetItem[];
}

export function resolveMediaUrl(baseUrl: string, src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("blob:")) {
    return src;
  }
  if (src.startsWith("/api/")) {
    return `${baseUrl.replace(/\/$/, "")}${src}`;
  }
  return src;
}

function resolveMediaRecord(
  baseUrl: string,
  record: Record<string, string>
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      resolveMediaUrl(baseUrl, value) ?? value,
    ])
  );
}

function resolveRigMediaUrls(baseUrl: string, rig: CharacterRig): CharacterRig {
  return {
    ...rig,
    layers: rig.layers.map((l) => ({
      ...l,
      src: resolveMediaUrl(baseUrl, l.src),
    })),
    poses: rig.poses
      ? Object.fromEntries(
          Object.entries(rig.poses).map(([key, pose]) => [
            key,
            {
              ...pose,
              fullSrc: resolveMediaUrl(baseUrl, pose.fullSrc),
              torsoSrc: resolveMediaUrl(baseUrl, pose.torsoSrc),
              armLeftSrc: resolveMediaUrl(baseUrl, pose.armLeftSrc),
              armRightSrc: resolveMediaUrl(baseUrl, pose.armRightSrc),
            },
          ])
        )
      : undefined,
    mimicry: rig.mimicry
      ? {
          ...rig.mimicry,
          eyesByEmotion: resolveMediaRecord(baseUrl, rig.mimicry.eyesByEmotion),
          browsByEmotion: resolveMediaRecord(baseUrl, rig.mimicry.browsByEmotion),
          blinkSrc: resolveMediaUrl(baseUrl, rig.mimicry.blinkSrc),
          mouthByViseme: resolveMediaRecord(baseUrl, rig.mimicry.mouthByViseme),
          fxByKey: resolveMediaRecord(baseUrl, rig.mimicry.fxByKey),
        }
      : undefined,
  };
}

export function buildFallbackAssetsPayload(): AssetsLibraryPayload {
  return {
    characters: DEFAULT_CHARACTER_RIGS.map((rig) => ({
      assetId: `char_${rig.id}`,
      rig,
      validation: validateCharacterRig(rig),
    })),
    backgrounds: [
      { id: "bg_lab_workbench", kind: "background", name: "Стіл винахідника", file_path: "assets/backgrounds/lab_workbench.svg", is_valid: 1 },
      { id: "bg_lab_kitchen", kind: "background", name: "Нічна кухня-лабораторія", file_path: "assets/backgrounds/lab_kitchen_night.svg", is_valid: 1 },
      { id: "bg_rooftop_dawn", kind: "background", name: "Дах на світанку", file_path: "assets/backgrounds/rooftop_dawn.svg", is_valid: 1 },
    ],
    sfx: [
      { id: "sfx_spring_pop", kind: "sfx", name: "Пружинний постріл", file_path: "assets/sfx/spring_pop.wav", is_valid: 1 },
      { id: "sfx_boot_chime", kind: "sfx", name: "Завантаження прошивки", file_path: "assets/sfx/boot_chime.wav", is_valid: 1 },
      { id: "sfx_whoosh", kind: "sfx", name: "Свист повітря (whoosh)", file_path: "assets/sfx/whoosh.wav", is_valid: 1 },
    ],
    customPresets: [
      {
        id: "preset_toast_volcano",
        name: "toast_volcano",
        description_uk: "Іскри та високочастотна вібрація корпусу перед пострілом грінкою",
        gsapConfig: { repeat: 5, yoyo: true, x: 4, rotation: 2.2, duration: 0.08 },
        fallback_action: "react:shake",
      },
      {
        id: "preset_sleep_halo",
        name: "sleep_halo",
        description_uk: "Плавне погойдування і згасання неонового індикатора",
        gsapConfig: { y: 4, rotation: -3, duration: 0.55, yoyo: true, repeat: 1 },
        fallback_action: "emote:calm",
      },
    ],
  };
}

export async function fetchAssetsLibrary(): Promise<AssetsLibraryPayload> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/assets`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as AssetsLibraryPayload;
    return {
      ...data,
      characters: data.characters.map((c) => ({
        ...c,
        rig: resolveRigMediaUrls(baseUrl, c.rig),
      })),
      sfx: (data.sfx ?? []).map((sfx) => ({
        ...sfx,
        file_path: resolveMediaUrl(baseUrl, sfx.file_path) ?? sfx.file_path,
      })),
      backgrounds: data.backgrounds.map((bg) => ({
        ...bg,
        file_path: resolveMediaUrl(baseUrl, bg.file_path) ?? bg.file_path,
        meta: bg.meta
          ? {
              ...bg.meta,
              filePath: resolveMediaUrl(baseUrl, bg.meta.filePath) ?? bg.meta.filePath,
              previewPath: resolveMediaUrl(baseUrl, bg.meta.previewPath),
              foregroundPath: resolveMediaUrl(baseUrl, bg.meta.foregroundPath),
            }
          : undefined,
      })),
    };
  } catch {
    return buildFallbackAssetsPayload();
  }
}

export async function createCharacterApi(
  formData: FormData
): Promise<{ ok: boolean; rig?: CharacterRig; validation?: RigValidationReport; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/assets/characters`, {
      method: "POST",
      body: formData,
    });
    const body = (await res.json()) as {
      ok?: boolean;
      rig?: CharacterRig;
      validation?: RigValidationReport;
      error?: string;
    };
    if (!res.ok || !body.rig) {
      return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    }
    return {
      ok: true,
      validation: body.validation,
      rig: resolveRigMediaUrls(baseUrl, body.rig),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Sidecar недоступний" };
  }
}

export async function saveCharacterRig(
  rig: CharacterRig
): Promise<{ ok: boolean; validation: RigValidationReport }> {
  const localValidation = validateCharacterRig(rig);
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/assets/characters/${encodeURIComponent(rig.id)}/rig`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rig }),
      }
    );
    if (!res.ok) return { ok: false, validation: localValidation };
    const body = (await res.json()) as {
      ok: boolean;
      validation: RigValidationReport;
    };
    return { ok: body.ok, validation: body.validation };
  } catch {
    return { ok: false, validation: localValidation };
  }
}

export async function uploadBackgroundApi(
  formData: FormData
): Promise<{ ok: boolean; id?: string; meta?: BackgroundMeta; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/assets/backgrounds`, {
      method: "POST",
      body: formData,
    });
    const body = (await res.json()) as {
      ok?: boolean;
      id?: string;
      meta?: BackgroundMeta;
      error?: string;
    };
    if (!res.ok || !body.meta) {
      return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    }
    return {
      ok: true,
      id: body.id,
      meta: {
        ...body.meta,
        filePath: resolveMediaUrl(baseUrl, body.meta.filePath) ?? body.meta.filePath,
        previewPath: resolveMediaUrl(baseUrl, body.meta.previewPath),
        foregroundPath: resolveMediaUrl(baseUrl, body.meta.foregroundPath),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Sidecar недоступний" };
  }
}

export async function deleteAssetApi(
  assetId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/assets/${encodeURIComponent(assetId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: body?.error ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sidecar недоступний",
    };
  }
}

export async function deleteCustomPresetApi(
  presetId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/custom-presets/${encodeURIComponent(presetId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: body?.error ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sidecar недоступний",
    };
  }
}

export async function createCustomPresetApi(input: {
  name: string;
  descriptionUk: string;
  fallbackAction: string;
}): Promise<boolean> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/custom-presets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function createSceneApi(
  episodeId: string,
  scene: Partial<SceneDsl>
): Promise<{ ok: boolean; scene?: SceneDsl; sceneIndex?: number; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}/scenes`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scene),
      }
    );
    const body = (await res.json()) as {
      ok?: boolean;
      scene?: SceneDsl;
      sceneIndex?: number;
      error?: string;
    };
    if (!res.ok || !body.scene) return { ok: false, error: body.error };
    return { ok: true, scene: body.scene, sceneIndex: body.sceneIndex };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Offline" };
  }
}

export async function patchSceneApi(
  episodeId: string,
  sceneId: string,
  patch: Partial<SceneDsl>
): Promise<{ ok: boolean; scene?: SceneDsl }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}/scenes/${encodeURIComponent(sceneId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }
    );
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as { ok: boolean; scene: SceneDsl };
    return { ok: body.ok, scene: body.scene };
  } catch {
    return { ok: false };
  }
}

export async function deleteSceneApi(
  episodeId: string,
  sceneId: string
): Promise<{ ok: boolean; dsl?: import("@syntheframe/dsl").EpisodeDsl; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/episodes/${encodeURIComponent(episodeId)}/scenes/${encodeURIComponent(sceneId)}`,
      { method: "DELETE" }
    );
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      dsl?: import("@syntheframe/dsl").EpisodeDsl;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    return { ok: true, dsl: body.dsl };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Offline" };
  }
}
