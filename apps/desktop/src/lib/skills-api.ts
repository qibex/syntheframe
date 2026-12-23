import { getSidecarBaseUrl } from "./sidecar";

export type SkillCategory =
  | "animation"
  | "camera"
  | "voice"
  | "script"
  | "pipeline";

export interface SkillItem {
  id: string;
  name: string;
  slug: string;
  category: SkillCategory;
  description_uk: string;
  instructions_md: string;
  enabled: number;
  created_at?: string;
  updated_at?: string;
}

export interface SkillInput {
  name: string;
  slug?: string;
  category: SkillCategory;
  description_uk: string;
  instructions_md: string;
  enabled?: boolean;
}

export const SKILL_CATEGORIES: ReadonlyArray<{
  id: SkillCategory;
  labelUk: string;
  badgeClass: string;
}> = [
  {
    id: "animation",
    labelUk: "Анімація",
    badgeClass: "bg-custom-bg text-custom-fg ring-1 ring-custom-fg/30",
  },
  {
    id: "camera",
    labelUk: "Камера",
    badgeClass: "bg-primary-container text-on-primary-container",
  },
  {
    id: "voice",
    labelUk: "Озвучка",
    badgeClass: "bg-success-container text-success",
  },
  {
    id: "script",
    labelUk: "Сценарій",
    badgeClass: "bg-warning-container text-warning",
  },
  {
    id: "pipeline",
    labelUk: "Пайплайн",
    badgeClass: "bg-surface-elevated text-on-surface-variant",
  },
];

export const FALLBACK_SKILLS: SkillItem[] = [
  {
    id: "skill_disney_12",
    name: "12 правил анімації Діснея",
    slug: "disney-12-principles",
    category: "animation",
    description_uk:
      "Базовий чекліст живого руху: стиснення/розтягування, антиципація, дуги, інерція та таймінг.",
    instructions_md:
      "# 12 правил анімації Діснея\n\n1. Squash & Stretch\n2. Anticipation\n3. Staging\n4. Follow Through\n5. Slow In / Slow Out\n6. Arcs\n7. Secondary Action",
    enabled: 1,
  },
  {
    id: "skill_cam_9x16",
    name: "Кінематографічна камера 9:16",
    slug: "vertical-camera-9x16",
    category: "camera",
    description_uk:
      "Правила планування кадрів, безпечних зон субтитрів і плавних наїздів для вертикального відео.",
    instructions_md:
      "# Камера 9:16\n\n- Очі персонажа у верхній третині.\n- Нижні 22% під субтитри.",
    enabled: 1,
  },
];

export async function fetchSkillsApi(): Promise<{
  skills: SkillItem[];
  online: boolean;
}> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/skills`);
    if (!res.ok) return { skills: FALLBACK_SKILLS, online: false };
    const body = (await res.json()) as { skills?: SkillItem[] };
    return { skills: body.skills ?? [], online: true };
  } catch {
    return { skills: FALLBACK_SKILLS, online: false };
  }
}

export async function createSkillApi(
  input: SkillInput
): Promise<{ ok: boolean; skill?: SkillItem; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/skills`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as { skill?: SkillItem; error?: string };
    if (!res.ok || !body.skill) return { ok: false, error: body.error };
    return { ok: true, skill: body.skill };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sidecar недоступний",
    };
  }
}

export async function updateSkillApi(
  id: string,
  patch: Partial<SkillInput>
): Promise<{ ok: boolean; skill?: SkillItem; error?: string }> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/skills/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const body = (await res.json()) as { skill?: SkillItem; error?: string };
    if (!res.ok || !body.skill) return { ok: false, error: body.error };
    return { ok: true, skill: body.skill };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sidecar недоступний",
    };
  }
}

export async function deleteSkillApi(id: string): Promise<boolean> {
  try {
    const baseUrl = await getSidecarBaseUrl();
    const res = await fetch(`${baseUrl}/api/skills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    return res.ok;
  } catch {
    return false;
  }
}
