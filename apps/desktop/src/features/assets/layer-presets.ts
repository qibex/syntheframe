import { slugifyLatinId, type RigPartPlacement } from "@syntheframe/dsl";

export interface LayerPresetDef {
  id: string;
  labelUk: string;
  parent: string | null;
  zIndex: number;
  builtin?: boolean;
}

export interface BodyLayerDef extends LayerPresetDef {
  hintUk?: string;
  /** Явна область зображення шару у координатах viewBox (full_canvas = усе полотно). */
  place?: RigPartPlacement;
}

/** Стандартна бібліотека шарів, з якої можна обирати при додаванні персонажа. */
export const STANDARD_LAYER_PRESETS: readonly LayerPresetDef[] = [
  { id: "pelvis", labelUk: "Таз (корінь ніг)", parent: null, zIndex: 4, builtin: true },
  { id: "spine_lower", labelUk: "Поперек (нижній хребет)", parent: "pelvis", zIndex: 9, builtin: true },
  { id: "leg_left_upper", labelUk: "Ліве стегно", parent: "torso", zIndex: 5, builtin: true },
  { id: "leg_left_lower", labelUk: "Ліва гомілка (коліно)", parent: "leg_left_upper", zIndex: 5, builtin: true },
  { id: "foot_left", labelUk: "Ліва стопа", parent: "leg_left_lower", zIndex: 5, builtin: true },
  { id: "toe_left", labelUk: "Носок лівої стопи", parent: "foot_left", zIndex: 5, builtin: true },
  { id: "leg_right_upper", labelUk: "Праве стегно", parent: "torso", zIndex: 6, builtin: true },
  { id: "leg_right_lower", labelUk: "Права гомілка (коліно)", parent: "leg_right_upper", zIndex: 6, builtin: true },
  { id: "foot_right", labelUk: "Права стопа", parent: "leg_right_lower", zIndex: 6, builtin: true },
  { id: "toe_right", labelUk: "Носок правої стопи", parent: "foot_right", zIndex: 6, builtin: true },
  { id: "legs", labelUk: "Ноги / Стійка (спрощена)", parent: null, zIndex: 5, builtin: true },
  { id: "tail_base", labelUk: "Основа хвоста (Spring)", parent: "torso", zIndex: 6, builtin: true },
  { id: "tail_mid", labelUk: "Середина хвоста (Spring)", parent: "tail_base", zIndex: 6, builtin: true },
  { id: "tail_tip", labelUk: "Кінчик хвоста (Spring)", parent: "tail_mid", zIndex: 6, builtin: true },
  { id: "tail", labelUk: "Хвіст (цільний Spring)", parent: "torso", zIndex: 7, builtin: true },
  { id: "clavicle_left", labelUk: "Ліва ключиця", parent: "torso", zIndex: 8, builtin: true },
  { id: "arm_left_upper", labelUk: "Ліве плече", parent: "torso", zIndex: 8, builtin: true },
  { id: "arm_left_lower", labelUk: "Ліве передпліччя (лікоть)", parent: "arm_left_upper", zIndex: 8, builtin: true },
  { id: "hand_left", labelUk: "Ліва кисть", parent: "arm_left_lower", zIndex: 8, builtin: true },
  { id: "fingers_left", labelUk: "Пальці лівої руки", parent: "hand_left", zIndex: 8, builtin: true },
  { id: "thumb_left", labelUk: "Великий палець лівої руки", parent: "hand_left", zIndex: 8, builtin: true },
  { id: "arm_left", labelUk: "Ліва рука (цільна)", parent: "torso", zIndex: 8, builtin: true },
  { id: "torso", labelUk: "Торс / Куртка", parent: null, zIndex: 10, builtin: true },
  { id: "chest", labelUk: "Грудна клітка", parent: "torso", zIndex: 10, builtin: true },
  { id: "neck", labelUk: "Шия", parent: "torso", zIndex: 11, builtin: true },
  { id: "head_base", labelUk: "Голова (чиста база)", parent: "torso", zIndex: 12, builtin: true },
  { id: "jaw", labelUk: "Нижня щелепа (морфінг)", parent: "head_base", zIndex: 13, builtin: true },
  { id: "head", labelUk: "Голова (без рота/очей)", parent: "torso", zIndex: 20, builtin: true },
  { id: "hair_back", labelUk: "Волосся позаду (Spring)", parent: "head_base", zIndex: 5, builtin: true },
  { id: "hair_front", labelUk: "Чубчик спереду (Spring)", parent: "head_base", zIndex: 20, builtin: true },
  { id: "hair", labelUk: "Волосся / Капюшон", parent: "head", zIndex: 25, builtin: true },
  { id: "eyes", labelUk: "Очі (9 емоцій + blink)", parent: "head_base", zIndex: 14, builtin: true },
  { id: "brows", labelUk: "Брови (окремий шар)", parent: "head_base", zIndex: 16, builtin: true },
  { id: "mouth", labelUk: "Рот (9 візем Rhubarb)", parent: "head_base", zIndex: 15, builtin: true },
  { id: "clavicle_right", labelUk: "Права ключиця", parent: "torso", zIndex: 20, builtin: true },
  { id: "arm_right_upper", labelUk: "Праве плече", parent: "torso", zIndex: 21, builtin: true },
  { id: "arm_right_lower", labelUk: "Праве передпліччя (лікоть)", parent: "arm_right_upper", zIndex: 21, builtin: true },
  { id: "hand_right", labelUk: "Права кисть", parent: "arm_right_lower", zIndex: 22, builtin: true },
  { id: "fingers_right", labelUk: "Пальці правої руки", parent: "hand_right", zIndex: 22, builtin: true },
  { id: "thumb_right", labelUk: "Великий палець правої руки", parent: "hand_right", zIndex: 22, builtin: true },
  { id: "arm_right", labelUk: "Права рука (цільна)", parent: "torso", zIndex: 22, builtin: true },
  { id: "wing_left", labelUk: "Ліве крило", parent: "torso", zIndex: 4, builtin: true },
  { id: "wing_right", labelUk: "Праве крило", parent: "torso", zIndex: 6, builtin: true },
  { id: "cape", labelUk: "Плащ / Накидка", parent: "torso", zIndex: 9, builtin: true },
  { id: "antenna", labelUk: "Антена", parent: "head", zIndex: 26, builtin: true },
  { id: "backpack", labelUk: "Рюкзак", parent: "torso", zIndex: 9, builtin: true },
  { id: "accessory", labelUk: "Аксесуар", parent: "torso", zIndex: 26, builtin: true },
] as const;

/** Розширений суглобовий скелет (руки/лікті/кисті, ноги/коліна, голова+міміка). */
export const ARTICULATED_BODY_LAYERS: readonly BodyLayerDef[] = [
  { id: "torso", labelUk: "Торс / Основа", parent: null, zIndex: 10, hintUk: "Корінь скелету (parent: null)" },
  { id: "leg_left_upper", labelUk: "Ліве стегно", parent: "torso", zIndex: 6, hintUk: "Тазостегновий суглоб" },
  { id: "leg_left_lower", labelUk: "Ліва гомілка", parent: "leg_left_upper", zIndex: 6, hintUk: "Колінний суглоб" },
  { id: "leg_right_upper", labelUk: "Праве стегно", parent: "torso", zIndex: 7, hintUk: "Тазостегновий суглоб" },
  { id: "leg_right_lower", labelUk: "Права гомілка", parent: "leg_right_upper", zIndex: 7, hintUk: "Колінний суглоб" },
  { id: "arm_left_upper", labelUk: "Ліве плече", parent: "torso", zIndex: 8, hintUk: "Плечовий суглоб" },
  { id: "arm_left_lower", labelUk: "Ліве передпліччя", parent: "arm_left_upper", zIndex: 8, hintUk: "Ліктьовий суглоб" },
  { id: "hand_left", labelUk: "Ліва кисть і пальці", parent: "arm_left_lower", zIndex: 8, hintUk: "Зап'ястя та жести пальців" },
  { id: "head_base", labelUk: "Голова (чиста база)", parent: "torso", zIndex: 12, hintUk: "Шийний суглоб + міміка" },
  { id: "arm_right_upper", labelUk: "Праве плече", parent: "torso", zIndex: 20, hintUk: "Плечовий суглоб" },
  { id: "arm_right_lower", labelUk: "Праве передпліччя", parent: "arm_right_upper", zIndex: 21, hintUk: "Ліктьовий суглоб" },
  { id: "hand_right", labelUk: "Права кисть і пальці", parent: "arm_right_lower", zIndex: 22, hintUk: "Зап'ястя та жести пальців" },
] as const;

/** Стартовий набір шарів для нового персонажа. */
export const DEFAULT_BODY_LAYERS: readonly BodyLayerDef[] = [
  { id: "legs", labelUk: "Ноги / Стійка", parent: null, zIndex: 5, hintUk: "Опора на сцені" },
  { id: "torso", labelUk: "Торс / Худі", parent: null, zIndex: 10, hintUk: "Основа тіла (parent: null)" },
  { id: "arm_left", labelUk: "Ліва рука", parent: "torso", zIndex: 8, hintUk: "Обертання від плеча" },
  { id: "head", labelUk: "Голова (без рота/очей)", parent: "torso", zIndex: 20, hintUk: "Кріпиться до торсу" },
  { id: "arm_right", labelUk: "Права рука", parent: "torso", zIndex: 22, hintUk: "Жести та вказування" },
  { id: "hair", labelUk: "Волосся / Капюшон", parent: "head", zIndex: 25, hintUk: "Фізика інерції spring" },
] as const;

const CUSTOM_PRESETS_KEY = "syntheframe.layerPresets.v1";

function isLayerPresetDef(value: unknown): value is LayerPresetDef {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    v.id.trim().length > 0 &&
    typeof v.labelUk === "string" &&
    (v.parent === null || typeof v.parent === "string") &&
    typeof v.zIndex === "number" &&
    Number.isFinite(v.zIndex)
  );
}

/** Користувацькі шари, додані до стандартного списку (зберігаються локально). */
export function loadCustomLayerPresets(): LayerPresetDef[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLayerPresetDef).map((p) => ({ ...p, builtin: false }));
  } catch {
    return [];
  }
}

export function saveCustomLayerPresets(presets: LayerPresetDef[]): void {
  try {
    localStorage.setItem(
      CUSTOM_PRESETS_KEY,
      JSON.stringify(presets.filter((p) => !p.builtin))
    );
  } catch {
    // localStorage може бути недоступним — не блокуємо роботу
  }
}

export function buildLayerPresetLibrary(
  customPresets: LayerPresetDef[]
): LayerPresetDef[] {
  const seen = new Set(STANDARD_LAYER_PRESETS.map((p) => p.id));
  const merged = [...STANDARD_LAYER_PRESETS];
  for (const preset of customPresets) {
    if (seen.has(preset.id)) continue;
    seen.add(preset.id);
    merged.push({ ...preset, builtin: false });
  }
  return merged;
}

export function makeUniqueLayerId(
  rawLabel: string,
  existingIds: Iterable<string>
): string {
  const used = new Set(existingIds);
  const base = slugifyLatinId(rawLabel, "layer");
  if (!used.has(base)) return base;
  let idx = 2;
  while (used.has(`${base}_${idx}`)) idx += 1;
  return `${base}_${idx}`;
}

export function createLayerDefFromPreset(
  preset: LayerPresetDef,
  existingIds: Iterable<string>
): BodyLayerDef {
  return {
    id: makeUniqueLayerId(preset.id, existingIds),
    labelUk: preset.labelUk,
    parent: preset.parent,
    zIndex: preset.zIndex,
    hintUk: `Слой «${preset.labelUk}»`,
  };
}

export function createCustomLayerPreset(
  labelUk: string,
  existingIds: Iterable<string>,
  parent: string | null = "torso",
  zIndex = 15
): LayerPresetDef {
  return {
    id: makeUniqueLayerId(labelUk, existingIds),
    labelUk: labelUk.trim(),
    parent,
    zIndex,
    builtin: false,
  };
}
