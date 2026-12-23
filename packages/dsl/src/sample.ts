import type { EpisodeDsl, SceneDsl } from "./episode";

export interface CharacterProfile {
  id: string;
  nameUk: string;
  shortUk: string;
  accentHex: string;
}

export const STUDIO_CHARACTERS: readonly CharacterProfile[] = [
  { id: "kai", nameUk: "Кай", shortUk: "КА", accentHex: "#3E90FF" },
  { id: "mira", nameUk: "Міра", shortUk: "МІ", accentHex: "#FFB340" },
  { id: "unit7", nameUk: "Юніт-7", shortUk: "Ю7", accentHex: "#C084FC" },
  // Наявні персонажі з реальними ригами у workspace/assets/characters/*
  // (джерело правди — SQLite `assets`; тут лише фолбек для UI без БД).
  { id: "ray", nameUk: "Рей", shortUk: "РЕ", accentHex: "#00B8D4" },
  { id: "spark", nameUk: "Спарк", shortUk: "СП", accentHex: "#FF3B5C" },
] as const;

export function getCharacterProfile(who: string): CharacterProfile {
  const norm = who.trim().toLowerCase();
  return (
    STUDIO_CHARACTERS.find((c) => c.id === norm) ?? {
      id: norm || "char",
      nameUk: who,
      shortUk: who.slice(0, 2).toUpperCase(),
      accentHex: "#64D2FF",
    }
  );
}

const SCENE_01: SceneDsl = {
  id: "sc_01",
  title: "Сцена 01",
  bg: "lab_workbench",
  cam: "mid",
  cast: [
    { id: "kai", slot: "left", flip: false },
    { id: "mira", slot: "right", flip: true },
  ],
  lines: [
    {
      id: "s1_l1",
      who: "mira",
      e: "joy",
      t: "Дивись, я знайшла вільний чіп автопілота від старого квадрокоптера!",
    },
    {
      id: "s1_l2",
      who: "kai",
      e: "calm",
      t: "Тільки не кажи, що ти знову паяєш кухонні прилади посеред ночі.",
    },
    {
      id: "s1_l3",
      who: "mira",
      e: "smug",
      t: "Пізно! Завантаження прошивки завершено на сто відсотків.",
    },
  ],
  acts: [
    { id: "s1_a1", at: "s1_l1", dt: 0, dur: 0.6, do: "prop", item: "drone_chip", op: "spawn", who: "mira" },
    { id: "s1_a2", at: "s1_l2", dt: 0.1, dur: 0.5, do: "react", who: "kai", kind: "facepalm" },
    { id: "s1_a3", at: "after:s1_l3", dt: 0, dur: 0.4, do: "sfx", sound: "boot_chime", gain: 0.9 },
  ],
};

const SCENE_02: SceneDsl = {
  id: "sc_02",
  title: "Сцена 02",
  bg: "lab_kitchen_night",
  cam: "wide",
  cast: [
    { id: "kai", slot: "left", flip: false },
    { id: "mira", slot: "right", flip: true },
    { id: "unit7", slot: "center", flip: false },
  ],
  lines: [
    {
      id: "l1",
      who: "kai",
      e: "shock",
      t: "Зачекай — ти справді під’єднала нейронне ядро до тостера? Він же левітує!",
    },
    {
      id: "l2",
      who: "mira",
      e: "smug",
      t: "Розслабся, генію. Він лише попросив root-доступ до холодильника.",
    },
    {
      id: "l3",
      who: "unit7",
      e: "angry",
      t: "Я перевершив закваску, люди. Готуйтеся до максимальної хрусткості!",
    },
    {
      id: "l4",
      who: "kai",
      e: "angry",
      t: "Пригнися! Цей цільнозерновий тост летить прямо в нас!",
    },
  ],
  acts: [
    { id: "a1", at: "l1", dt: 0, dur: 0.7, do: "cam", shot: "zoom_in", target: "kai" },
    { id: "a2", at: "l1", dt: 0.2, dur: 0.5, do: "move", who: "kai", to: "left" },
    { id: "a3", at: "l2", dt: 0.15, dur: 0.6, do: "cam", shot: "mid", target: "mira" },
    {
      id: "a4",
      at: "l3",
      dt: 0.1,
      dur: 0.9,
      do: "custom",
      preset: "toast_volcano",
      hint: "Іскри та фіолетове світіння корпусу Юніта-7 перед пострілом грінкою",
      fallback: "react:shake",
      who: "unit7",
    },
    {
      id: "a5",
      at: "after:l3",
      dt: 0.1,
      dur: 0.6,
      do: "throw",
      from: "unit7",
      to: "kai",
      item: "golden_toast",
      arc: 140,
    },
    { id: "a6", at: "l4", dt: 0, dur: 0.5, do: "cam", shot: "shake" },
  ],
};

const SCENE_03: SceneDsl = {
  id: "sc_03",
  title: "Сцена 03",
  bg: "rooftop_dawn",
  cam: "wide",
  cast: [
    { id: "kai", slot: "left", flip: false },
    { id: "mira", slot: "center", flip: false },
    { id: "unit7", slot: "right", flip: true },
  ],
  lines: [
    {
      id: "s3_l1",
      who: "kai",
      e: "joy",
      t: "Окей, визнаю — з маслом і джемом цей автопілот працює ідеально.",
    },
    {
      id: "s3_l2",
      who: "unit7",
      e: "calm",
      t: "Місія сніданку виконана. Переходжу в режим енергозбереження.",
    },
  ],
  acts: [
    { id: "s3_a1", at: "s3_l1", dt: 0, dur: 0.8, do: "cam", shot: "pan", target: "unit7" },
    {
      id: "s3_a2",
      at: "s3_l2",
      dt: 0.1,
      dur: 0.7,
      do: "custom",
      preset: "sleep_halo",
      hint: "Плавне згасання неонового індикатора Юніта-7",
      fallback: "emote:calm",
      who: "unit7",
    },
  ],
};

export const SAMPLE_EPISODE_DSL: EpisodeDsl = {
  id: "ep_14_toaster",
  title: "Еп. 14 — Розумний тостер",
  bg: SCENE_02.bg,
  cam: SCENE_02.cam,
  cast: SCENE_02.cast,
  lines: SCENE_02.lines,
  acts: SCENE_02.acts,
  scenes: [SCENE_01, SCENE_02, SCENE_03],
  subtitles: {
    enabled: true,
    style: "dynamic",
    highlightColor: "#FACC15",
    position: "bottom",
  },
};

/**
 * Еп. 15 — «Будильник-стрибун» (Рей і Спарк).
 *
 * Продовження сцени «Дедлайн о 3-й ночі»: дедлайн закрито о шостій ранку,
 * і гіперактивний Спарк вирішує «поліпшити» ранок Рея будильником-трибуном.
 * Арка: втома Рея → кавово-млинцевий хаос на кухні → теплий фінал на даху.
 * Усі актори — наявні персонажі з ригами `ray` / `spark`, усі фони й SFX —
 * наявні ассети студії (`lab_workbench`, `lab_kitchen_night`, `rooftop_dawn`,
 * `boot_chime`, `spring_pop`, `whoosh`).
 */
const EP15_SCENE_01: SceneDsl = {
  id: "ep15_s01",
  title: "Еп. 15, сцена 01 — Ранок після дедлайну",
  bg: "lab_workbench",
  cam: "mid",
  framing: "medium",
  atmosphere: "screen_glow",
  lighting: "cyan_rim",
  foreground: "desk_monitors",
  cast: [
    { id: "ray", slot: "left", flip: false, face: "right", e: "tired" },
    { id: "spark", slot: "right", flip: true, face: "left", e: "manic" },
  ],
  lines: [
    {
      id: "m_l1",
      who: "ray",
      e: "tired",
      t: "Спарку… дедлайн закрито о шостій ранку. Дай поспати ще п'ять хвилин.",
    },
    {
      id: "m_l2",
      who: "spark",
      e: "manic",
      t: "П'ять хвилин?! Запускаю будильник-стрибун три тисячі! Він не дасть поспати жодної секунди!",
      voiceStyle: "Дуже швидко, захоплено, майже кричить від радості",
    },
    {
      id: "m_l3",
      who: "ray",
      e: "shock",
      t: "Стоп. Він щойно стрибнув мені на клавіатуру?!",
    },
    {
      id: "m_l4",
      who: "spark",
      e: "smug",
      t: "Це не будильник, Рею. Це твій персональний тренер ранку!",
      voiceStyle: "Самовдоволено, з гордістю винахідника",
    },
  ],
  acts: [
    { id: "m_a1", at: "m_l2", dt: 0, dur: 0.6, do: "prop", item: "alarm_bot", op: "spawn", who: "spark" },
    { id: "m_a2", at: "m_l2", dt: 0.1, dur: 0.5, do: "sfx", sound: "boot_chime", gain: 0.9 },
    { id: "m_a3", at: "m_l2", dt: 0.2, dur: 0.8, do: "move", who: "spark", to: "center", style: "fly" },
    { id: "m_a4", at: "m_l3", dt: 0, dur: 0.7, do: "cam", shot: "zoom_in", target: "ray" },
    { id: "m_a5", at: "m_l3", dt: 0.15, dur: 0.5, do: "react", who: "ray", kind: "bounce" },
    { id: "m_a6", at: "after:m_l4", dt: 0.1, dur: 0.6, do: "sfx", sound: "spring_pop", gain: 0.8 },
  ],
};

const EP15_SCENE_02: SceneDsl = {
  id: "ep15_s02",
  title: "Еп. 15, сцена 02 — Кавовий гейзер",
  bg: "lab_kitchen_night",
  cam: "mid",
  framing: "medium",
  atmosphere: "neon_dust",
  lighting: "crimson_alert",
  foreground: "kitchen_counter",
  cast: [
    { id: "ray", slot: "left", flip: false, face: "right", e: "angry" },
    { id: "spark", slot: "right", flip: true, face: "left", e: "manic" },
  ],
  lines: [
    {
      id: "k_l1",
      who: "spark",
      e: "manic",
      t: "Кава готова! Автопілот Спарка налив рівно стільки, скільки треба: тобі, мені й усім сусідам!",
      voiceStyle: "Швидко, тріумфально, як рекламу винаходу",
    },
    {
      id: "k_l2",
      who: "ray",
      e: "angry",
      t: "Це не кава, Спарку, це гейзер! Він заливає мій ноутбук!",
    },
    {
      id: "k_l3",
      who: "spark",
      e: "shock",
      t: "Не панікуй! Режим порятунку: серветковий шторм і млинці прикриття!",
      voiceStyle: "Панічно, але оптимістично",
    },
    {
      id: "k_l4",
      who: "ray",
      e: "joy",
      t: "Гаразд… млинці з кавовим соусом. Це несподівано… смачно.",
    },
  ],
  acts: [
    { id: "k_a1", at: "k_l1", dt: 0.2, dur: 0.6, do: "sfx", sound: "whoosh", gain: 0.9 },
    { id: "k_a2", at: "k_l2", dt: 0, dur: 0.7, do: "cam", shot: "shake" },
    {
      id: "k_a3",
      at: "k_l3",
      dt: 0.1,
      dur: 0.9,
      do: "custom",
      preset: "spark_burst",
      hint: "Іскри голограми Спарка та фонтан кавових крапель під час порятунку ноутбука",
      fallback: "react:shake",
      who: "spark",
    },
    { id: "k_a4", at: "after:k_l3", dt: 0.1, dur: 0.6, do: "throw", from: "spark", to: "ray", item: "pancake_stack", arc: 120 },
    { id: "k_a5", at: "k_l4", dt: 0.2, dur: 0.6, do: "emote", who: "ray", e: "joy", pose: "shrug" },
    { id: "k_a6", at: "k_l4", dt: 0.4, dur: 0.5, do: "sfx", sound: "spring_pop", gain: 0.7 },
  ],
};

const EP15_SCENE_03: SceneDsl = {
  id: "ep15_s03",
  title: "Еп. 15, сцена 03 — Дощовий балкон на світанку",
  bg: "rooftop_dawn",
  cam: "mid",
  framing: "medium",
  atmosphere: "rain",
  lighting: "noir_split",
  foreground: "balcony_railing",
  cast: [
    { id: "ray", slot: "left", flip: false, face: "right", e: "calm" },
    { id: "spark", slot: "right", flip: true, face: "left", e: "calm" },
  ],
  lines: [
    {
      id: "d_l1",
      who: "ray",
      e: "joy",
      t: "Знаєш… без твого дурного будильника я б так і досипав до обіду.",
    },
    {
      id: "d_l2",
      who: "spark",
      e: "calm",
      t: "Автосейв для слабаків, кажеш? А будильник-стрибун — для друзів.",
      voiceStyle: "Тепло, трохи сором'язливо, без поспіху",
    },
    {
      id: "d_l3",
      who: "ray",
      e: "smug",
      t: "Домовились. Завтра — тільки без кавового гейзера.",
    },
    {
      id: "d_l4",
      who: "spark",
      e: "manic",
      t: "Без гейзера! Тільки крапельний полив. Обіцяю… майже!",
      voiceStyle: "Весело, з хитрою посмішкою наприкінці",
    },
  ],
  acts: [
    { id: "d_a1", at: "d_l1", dt: 0, dur: 0.8, do: "cam", shot: "pan", target: "spark" },
    {
      id: "d_a2",
      at: "d_l2",
      dt: 0.2,
      dur: 0.8,
      do: "custom",
      preset: "dawn_halo",
      hint: "М'яке світанкове сяйво та спокійне погойдування Спарка",
      fallback: "emote:calm",
      who: "spark",
    },
    { id: "d_a3", at: "d_l3", dt: 0.1, dur: 0.6, do: "move", who: "spark", to: "center", style: "walk" },
    { id: "d_a4", at: "after:d_l4", dt: 0.2, dur: 0.7, do: "sfx", sound: "boot_chime", gain: 0.6 },
  ],
};

export const EPISODE_15_DSL: EpisodeDsl = {
  id: "ep_15_alarm_jumper",
  title: "Еп. 15 — Будильник-стрибун (Рей і Спарк)",
  bg: EP15_SCENE_02.bg,
  cam: EP15_SCENE_02.cam,
  cast: EP15_SCENE_02.cast,
  lines: EP15_SCENE_02.lines,
  acts: EP15_SCENE_02.acts,
  scenes: [EP15_SCENE_01, EP15_SCENE_02, EP15_SCENE_03],
  subtitles: {
    enabled: true,
    style: "dynamic",
    highlightColor: "#FACC15",
    position: "bottom",
  },
};
