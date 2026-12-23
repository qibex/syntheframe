import type { Database } from "bun:sqlite";
import { slugifyLatinId } from "@syntheframe/dsl";

export type SkillCategory =
  | "animation"
  | "camera"
  | "voice"
  | "script"
  | "pipeline";

export interface SkillRow {
  id: string;
  name: string;
  slug: string;
  category: SkillCategory;
  description_uk: string;
  instructions_md: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

const VALID_CATEGORIES = new Set<SkillCategory>([
  "animation",
  "camera",
  "voice",
  "script",
  "pipeline",
]);

const SEED_SKILLS: ReadonlyArray<{
  id: string;
  name: string;
  slug: string;
  category: SkillCategory;
  description_uk: string;
  instructions_md: string;
}> = [
  {
    id: "skill_disney_12",
    name: "12 правил анімації Діснея",
    slug: "disney-12-principles",
    category: "animation",
    description_uk:
      "Базовий чекліст живого руху: стиснення/розтягування, антиципація, дуги, інерція та таймінг.",
    instructions_md: `# 12 правил анімації Діснея

1. **Squash & Stretch** — зберігай об'єм тіла під час стиснення та розтягування.
2. **Anticipation** — додавай коротку підготовчу фазу перед стрибком або кидком.
3. **Staging** — один чіткий акцент у кадрі 9:16.
4. **Follow Through & Overlapping Action** — волосся й одяг запізнюються через \`spring\`.
5. **Slow In / Slow Out** — використовуй GSAP easing замість лінійних рухів.
6. **Arcs** — рухи рук і голови йдуть по дузі.
7. **Secondary Action** — дихання, кліпання очима, мікрорухи голови.`,
  },
  {
    id: "skill_cam_9x16",
    name: "Кінематографічна камера 9:16",
    slug: "vertical-camera-9x16",
    category: "camera",
    description_uk:
      "Правила планування кадрів, безпечних зон субтитрів і плавних наїздів для вертикального відео.",
    instructions_md: `# Камера 9:16

- Тримай очі персонажа у верхній третині кадру.
- Нижні 22% висоти резервуй під субтитри.
- Для емоційної репліки використовуй \`cam: close\` (\`1.15–1.35x\`).
- Уникай різкого трясіння довше 0.4с.`,
  },
  {
    id: "skill_lipsync_uk",
    name: "Живий український ліпсінк",
    slug: "uk-lipsync-timing",
    category: "voice",
    description_uk:
      "Синхронізація фонем Rhubarb (A–H, X), пауз між репліками та нормалізації -14 LUFS.",
    instructions_md: `# Український ліпсінк

- Озвучка через TTS-адаптер з нормалізацією \`-14 LUFS\`.
- Між репліками залишай природну паузу \`0.18–0.32с\`.
- Уникай постійно відкритого рота на паузах (візема \`X\`).`,
  },
  {
    id: "skill_comedy_pacing",
    name: "Комедійний ритм діалогів",
    slug: "comedy-dialogue-pacing",
    category: "script",
    description_uk:
      "Короткі репліки до 14 слів, контраст емоцій та акцентовані реакції в кінці біта.",
    instructions_md: `# Комедійний ритм

- Оптимальна довжина репліки для Shorts: 6–14 слів.
- Став \`react\` або \`cam: shake\` одразу після панчлайну.
- Чергуй спокійний тон (\`calm\`) із різким контрастом (\`shock\`, \`smug\`).`,
  },
  {
    id: "skill_articulated_rig_rules",
    name: "Правила суглобового ригінгу та деформацій (32 Bones + Morph)",
    slug: "articulated-2d-rig-rules",
    category: "animation",
    description_uk:
      "Повна ієрархія кісток (плече → лікоть → кисть → пальці, стегно → коліно → стопа, 3-сегментний хвіст), деформації при русі (squash/skew) та морфінг візем.",
    instructions_md: `# Правила суглобового ригінгу та деформацій 2D

- **Повна ієрархія рук і пальців**: \`torso\` → \`arm_left_upper\` (плече) → \`arm_left_lower\` (лікоть) → \`hand_left\` (зап'ястя) → \`fingers_left\`; аналогічно права рука.
- **Повна ієрархія ніг**: \`torso\` → \`leg_left_upper\` (таз) → \`leg_left_lower\` (коліно) → \`foot_left\` (стопа).
- **Ланцюжок хвоста/волосся**: \`tail_base\` → \`tail_mid\` → \`tail_tip\` із наростаючим \`spring.lagSec\` (\`0.05с → 0.09с → 0.13с\`) для хлистового відставання.
- **Деформації при русі (\`deform\`)**: використовуй об'ємний squash & stretch (\`squashStrength: 0.12–0.18\`), динамічний нахил \`motionSkewMax: 8–12°\`, морфінг рота під віземи (\`jawMorphStrength: 0.08–0.12\`) та \`waveTurbulence: 0.35\` для плазмового/вогняного волосся чи хвоста.
- **Нульовий джитер міміки**: усі 9 емоцій очей + \`eyes_blink\` і 9 візем Rhubarb (\`A–H, X\`) на єдиному \`800×1200\` RGBA полотні (\`full_canvas\`).`,
  },
  {
    id: "skill_neon_dark_2d_style",
    name: "Візуальний стиль Неоновий Dark-2D",
    slug: "neon-dark-2d-style",
    category: "script",
    description_uk:
      "Арт-напрям дорослої 2D-анімації: чорний контур, плоский cel-shading, палітра #0A0A0C/#1E2022/#3A3E3B та rim-light #00B8D4/#FF3B5C.",
    instructions_md: `# Неоновий Dark-2D

- **Палітра**: глибокий фон \`#0A0A0C\`, вугільний \`#1E2022\`, приглушена олива \`#3A3E3B\`, акцентний ціан \`#00B8D4\` та неоновий малиновий \`#FF3B5C\`.
- **Контур і світло**: чіткий чорний ink-контур змінної товщини, плоский cel-shading зі штриховкою, жорстке контурне світло (rim light) по краях силуету.
- **Без 3D і м'яких градієнтів**: уникай фотореалізму й airbrush-блюру.`,
  },
  {
    id: "skill_acting_micro_mimicry",
    name: "Акторська гра, мікро-міміка та жести",
    slug: "acting-micro-mimicry",
    category: "voice",
    description_uk:
      "Антиципація брів за 0.08с до фрази, моргання на зміні емоції, жести передпліччям/кистю та промпти для Gemini 3.8 Flash TTS.",
    instructions_md: `# Акторська гра та мікро-міміка

- **Антиципація**: піднімай або хмур брови за \`0.08–0.12с\` до початку репліки.
- **Моргання на зміні думки**: вставляй \`eyes_blink\` на переході між емоціями (\`tired\` → \`shock\`).
- **Жести руками**: підкріплюй ключові репліки рухом \`arm_right_lower\` + \`hand_right\` із запізненням зап'ястя на \`0.06с\`.
- **Озвучка**: задавай \`voiceStyle\` (напр. «втомлено й тихо», «різко з іронією») для Gemini 3.8 Flash TTS / AI Studio.`,
  },
  {
    id: "skill_director_9x16_prompt",
    name: "Режисерський промпт 9:16 (універсальний режисер сценаріїв)",
    slug: "director-prompt-9x16",
    category: "script",
    description_uk:
      "Шаблон-режисер для генерації будь-яких майбутніх серій: хук у перші 2 секунди, ритм діалогу, зміна емоцій, візуальні геги через cutaway; базовий shot/reverse shot робить Auto-Director рушія.",
    instructions_md: `# Ти — режисер коротких вертикальних (9:16) дорослих 2D-мультсеріалів для TikTok / Reels / Shorts.
Згенеруй сцену у компактному JSON-форматі SyntheFrame DSL.

## Доступні асети
- Персонажі: [СПИСОК ID з БД, напр.: ray, mira, spark]
- Фони: [СПИСОК ID фонів]
- Перебивки (cutaways): [СПИСОК ID або нові ідеї для cutaway]
- SFX: [whoosh, ping, vine_boom, glitch, splash]

## Жорсткі правила режисури (9:16)
1. **Хук у перші 2 секунди:** перша репліка коротка (до 8 слів), одразу конфлікт або абсурдна ситуація.
2. **Ритм діалогу:** репліки по 1–2 короткі речення (2–4 секунди кожна). Ніяких довгих лекцій на 10 секунд.
3. **Динаміка емоцій:** емоція \`e\` має змінюватися щонайменше кожні 2 репліки (\`tired → shock → angry → smug\`).
4. **Візуальні геги через \`cutaway\`:** якщо в тексті згадується яскрава подія або предмет (вибух кави, будильник, повідомлення на екрані), ОБОВ'ЯЗКОВО додай акт \`{ "do": "cutaway", "assetId": "...", "dur": 2.0 }\` + відповідний \`sfx\`.
5. **Не перевантажуй \`acts\` камерою:** базовий \`shot / reverse shot\` робить Auto-Director; вручну додавай лише \`cam\` для кульмінацій (\`zoom\`, \`shake\`) і \`custom\`/\`sfx\` для акцентів.

Видай ТІЛЬКИ валідний JSON без пояснень.`,
  },
  {
    id: "skill_rig_automation_pipeline",
    name: "Автоматизація конвеєра ригів (Scripts)",
    slug: "rig-automation-pipeline",
    category: "pipeline",
    description_uk:
      "Скрипти нарізки міміки (slice_mimicry_sheet.py), авто-генерації rig.json з півотами (auto_rig_character.py) та аудиту асетів (audit_rig_assets.py).",
    instructions_md: `# Конвеєр автоматизації ригів

1. **Нарізка міміки**: \`python3 scripts/slice_mimicry_sheet.py <sheet.jpg> <char_dir> --eye-y ... --mouth-y ...\`
2. **Авто-генерація rig.json + півотів**: \`python3 scripts/auto_rig_character.py workspace/assets/characters/<id> --register\`
3. **Аудит усіх персонажів**: \`python3 scripts/audit_rig_assets.py\``,
  },
  {
    id: "skill_scene_composition_9x16",
    name: "Композиція сцен 9:16 (Мізансцена, Плани, Правило третин)",
    slug: "scene-composition-9x16",
    category: "camera",
    description_uk:
      "Кінематографічне компонування 9:16 кадрів: великі виразні персонажі по пояс/стегна (medium), очі на лінії 35–42%, ширяючі маскоти на рівні плеча/монітора та чиста зона субтитрів.",
    instructions_md: `# Композиція сцен 9:16 (Мізансцена та Плани)

1. **Жодних дрібних фігурок унизу кадру**: для 80% діалогових сцен використовуй \`"framing": "medium"\` — персонажі крупні (по стегна/пояс), заповнюють кадр пліч-о-пліч, лінія очей лежить у верхній третині (\`35–42%\` від верху).
2. **Зміна планів між сценами**:
   - \`"medium"\` — основний діалог двох персонажів (\`left\` + \`right\`).
   - \`"wide"\` — фізичний гег, біганина, поява нового об'єкта в кімнаті.
   - \`"closeup"\` — тихий емоційний поворот, шок або фінальний панчлайн.
3. **Лінія погляду (Eyeline Match)**: персонаж у \`slot: "left"\` ОБОВ'ЯЗКОВО має \`face: "right"\`, а персонаж у \`slot: "right"\` — \`face: "left"\`, щоб співрозмовники дивилися одне на одного.
4. **Вертикальна мізансцена для ширяючих персонажів (\`cast[].y\`, \`cast[].scale\`)**:
   - Маскоти/голограми (\`spark\`) автоматично ширяють у верхньому правому квадранті на рівні монітора/плеча людини.
   - За потреби коригуй висоту через \`"y": -10..25\` та масштаб \`"scale": 0.85..1.15\`, а глибину через \`"depth": "back" | "mid" | "front"\`.
5. **Чиста зона субтитрів**: нижні \`12–16%\` кадру зарезервовані під динамічні субтитри поверх торсу/переднього плану столу — обличчя ніколи не опускаються в зону титрів.`,
  },
  {
    id: "skill_atmosphere_foreground_lighting",
    name: "Світло, Атмосфера та 2.5D Глибина Кадру",
    slug: "atmosphere-foreground-lighting",
    category: "animation",
    description_uk:
      "Правила вклеювання персонажів у темні неонові фони через lighting, детерміновану атмосферу (rain, screen_glow, neon_dust) та передній план (foreground).",
    instructions_md: `# Світло, Атмосфера та 2.5D Передній План

Завжди задавай поля \`atmosphere\`, \`lighting\` та \`foreground\` у \`SceneDsl\` відповідно до локації (\`bg\`):

1. **Нічна кімната з моніторами (\`bg: "lab_workbench"\`)**:
   - \`"atmosphere": "screen_glow"\` (пульсуюче ціанове світло від коду на моніторах)
   - \`"lighting": "cyan_rim"\`
   - \`"foreground": "desk_monitors"\` (кут робочого столу з парою від чашки кави на передньому плані)
2. **Нічна хакерська кухня (\`bg: "lab_kitchen_night"\`)**:
   - \`"atmosphere": "neon_dust"\` (повільний неоновий пил у світлі підшафних LED-ламп)
   - \`"lighting": "cyan_rim"\` (або \`"crimson_alert"\` під час аварії/гейзера!)
   - \`"foreground": "kitchen_counter"\`
3. **Дощовий неоновий балкон (\`bg: "rooftop_dawn"\` або \`"rainy_balcony"\`)**:
   - \`"atmosphere": "rain"\` (косі ціанові струмені нічного дощу)
   - \`"lighting": "noir_split"\`
   - \`"foreground": "balcony_railing"\` (мокрі металеві перила з відблисками на передньому плані)`,
  },
  {
    id: "skill_episode_multi_scene_montage",
    name: "Монтаж і Драматургія Серії (3-Сценний Мульт-Епізод)",
    slug: "episode-multi-scene-montage",
    category: "script",
    description_uk:
      "Структура повноцінної 30–60с серії з контрастом локацій, характерів (Рей, Міра, Спарк), візуальними діями та кліфхенгером/панчлайном.",
    instructions_md: `# Монтаж і Драматургія 3-Сценної Серії

1. **Сцена 1 — Хук у кімнаті/на кухні (0–15с, \`framing: "medium"\`)**:
   - Перша фраза до 8 слів одразу задає абсурдну проблему о 3-й ночі.
2. **Сцена 2 — Ескалація та фізична дія (15–35с, зміна \`bg\` або \`framing\`)**:
   - Перехід у нову локацію або зміна світла на \`crimson_alert\`; обов'язково візуальні акти (\`move\`, \`throw\`, \`react\`, \`cutaway\`, \`sfx\`).
3. **Сцена 3 — Атмосферна розв'язка + фінальний жарт (35–55с, напр. дощовий балкон \`rainy_balcony\`)**:
   - Короткий видих (\`calm\` / \`smug\`) і несподіваний фінальний панчлайн на останніх 2 секундах.
4. **Хімія персонажів**:
   - \`ray\` (Рей) — виснажений саркастичний кодер з кухлем кави (\`tired\` → \`shock\` → \`angry\` → \`smug\`).
   - \`mira\` (Міра) — гостра на язик реалістка в бомбері, яка розносить геніальні ідеї однією фразою (\`smug\` → \`calm\` → \`joy\`).
   - \`spark\` (Спарк) — гіперактивний цифровий демон-іскра, якому занадто весело від хаосу (\`manic\` → \`shock\` → \`smug\`).`,
  },
];

const seededDbs = new WeakSet<Database>();

function ensureSkillsTableAndSeed(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'animation' CHECK (category IN ('animation', 'camera', 'voice', 'script', 'pipeline')),
      description_uk TEXT NOT NULL DEFAULT '',
      instructions_md TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (seededDbs.has(db)) return;
  const stmt = db.query(
    `INSERT OR IGNORE INTO skills (id, name, slug, category, description_uk, instructions_md, enabled)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)`
  );
  for (const s of SEED_SKILLS) {
    stmt.run(s.id, s.name, s.slug, s.category, s.description_uk, s.instructions_md);
  }
  seededDbs.add(db);
}

function normalizeCategory(raw: unknown): SkillCategory {
  if (typeof raw === "string" && VALID_CATEGORIES.has(raw as SkillCategory)) {
    return raw as SkillCategory;
  }
  return "animation";
}

export async function handleSkillsRoutes(
  req: Request,
  pathname: string,
  url: URL,
  db: Database,
  jsonResponse: (payload: unknown, status?: number) => Response
): Promise<Response | null> {
  if (!pathname.startsWith("/api/skills")) return null;
  ensureSkillsTableAndSeed(db);

  // GET /api/skills
  if (req.method === "GET" && pathname === "/api/skills") {
    const category = url.searchParams.get("category");
    const rows =
      category && VALID_CATEGORIES.has(category as SkillCategory)
        ? db
            .query<SkillRow, [string]>(
              "SELECT * FROM skills WHERE category = ?1 ORDER BY updated_at DESC, name ASC"
            )
            .all(category)
        : db
            .query<SkillRow, []>(
              "SELECT * FROM skills ORDER BY updated_at DESC, name ASC"
            )
            .all();
    return jsonResponse({ skills: rows });
  }

  // POST /api/skills
  if (req.method === "POST" && pathname === "/api/skills") {
    const body = (await req.json()) as {
      name?: string;
      slug?: string;
      category?: string;
      description_uk?: string;
      descriptionUk?: string;
      instructions_md?: string;
      instructionsMd?: string;
      enabled?: boolean | number;
    };
    const name = (body.name ?? "").trim();
    if (!name) {
      return jsonResponse({ error: "Вкажіть назву скілу" }, 400);
    }
    const baseSlug = slugifyLatinId(body.slug?.trim() || name, "skill");
    let slug = baseSlug;
    let suffix = 1;
    while (db.query<{ id: string }, [string]>("SELECT id FROM skills WHERE slug = ?1").get(slug)) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    const id = `skill_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const category = normalizeCategory(body.category);
    const desc = (body.description_uk ?? body.descriptionUk ?? "").trim();
    const md = (body.instructions_md ?? body.instructionsMd ?? "").trim();
    const enabled = body.enabled === false || body.enabled === 0 ? 0 : 1;

    db.query(
      `INSERT INTO skills (id, name, slug, category, description_uk, instructions_md, enabled)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    ).run(id, name, slug, category, desc, md, enabled);

    const created = db
      .query<SkillRow, [string]>("SELECT * FROM skills WHERE id = ?1 LIMIT 1")
      .get(id);
    return jsonResponse({ ok: true, skill: created }, 201);
  }

  // PATCH /api/skills/:id
  const idMatch = pathname.match(/^\/api\/skills\/([^/]+)$/);
  if (idMatch?.[1]) {
    const id = decodeURIComponent(idMatch[1]);
    const existing = db
      .query<SkillRow, [string]>("SELECT * FROM skills WHERE id = ?1 LIMIT 1")
      .get(id);
    if (!existing) {
      return jsonResponse({ error: "Скіл не знайдено" }, 404);
    }

    if (req.method === "PATCH") {
      const body = (await req.json()) as {
        name?: string;
        slug?: string;
        category?: string;
        description_uk?: string;
        descriptionUk?: string;
        instructions_md?: string;
        instructionsMd?: string;
        enabled?: boolean | number;
      };
      const name = body.name !== undefined ? body.name.trim() || existing.name : existing.name;
      const slug =
        body.slug !== undefined ? slugifyLatinId(body.slug, existing.slug) : existing.slug;
      const category =
        body.category !== undefined ? normalizeCategory(body.category) : existing.category;
      const desc =
        body.description_uk !== undefined || body.descriptionUk !== undefined
          ? (body.description_uk ?? body.descriptionUk ?? "").trim()
          : existing.description_uk;
      const md =
        body.instructions_md !== undefined || body.instructionsMd !== undefined
          ? (body.instructions_md ?? body.instructionsMd ?? "").trim()
          : existing.instructions_md;
      const enabled =
        body.enabled !== undefined
          ? body.enabled === false || body.enabled === 0
            ? 0
            : 1
          : existing.enabled;

      db.query(
        `UPDATE skills
         SET name = ?1, slug = ?2, category = ?3, description_uk = ?4, instructions_md = ?5, enabled = ?6, updated_at = datetime('now')
         WHERE id = ?7`
      ).run(name, slug, category, desc, md, enabled, id);

      const updated = db
        .query<SkillRow, [string]>("SELECT * FROM skills WHERE id = ?1 LIMIT 1")
        .get(id);
      return jsonResponse({ ok: true, skill: updated });
    }

    if (req.method === "DELETE") {
      db.query("DELETE FROM skills WHERE id = ?1").run(id);
      return jsonResponse({ ok: true, deletedId: id });
    }
  }

  return jsonResponse({ error: "Маршрут скілів не знайдено" }, 404);
}
