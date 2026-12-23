import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  EPISODE_15_DSL,
  SAMPLE_EPISODE_DSL,
  buildScopedLineKey,
  estimateEpisodeTokens,
  resolveEpisodeTimeline,
  type EpisodeDsl,
} from "@syntheframe/dsl";
import { REQUIRED_TABLES, SCHEMA_SQL, type RequiredTableName } from "./schema";
import { ensureSeededRigsInDb } from "../routes/assets";
import {
  ensureSeededMediaAssetsOnDisk,
  resolveWorkspaceAssetsDir,
} from "../services/asset-storage";

export interface TableCounts {
  projects: number;
  episodes: number;
  assets: number;
  tts_cache: number;
  custom_presets: number;
  render_jobs: number;
}

export function resolveDefaultDbPath(): string {
  if (process.env.SYNTHEFRAME_DB_PATH) {
    return process.env.SYNTHEFRAME_DB_PATH;
  }
  return resolve(import.meta.dir, "../../data/syntheframe.sqlite");
}

export function createDatabase(dbPath: string = resolveDefaultDbPath()): Database {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath, { create: true });

  // Оптимізація під 8 ГБ RAM: WAL + обмежений кеш сторінок (16 МБ)
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA cache_size = -16384;");
  db.exec("PRAGMA temp_store = MEMORY;");
  db.exec(SCHEMA_SQL);

  return db;
}

/** Ідемпотентний сід нового епізоду: свіжа серія без озвучки — draft, усі репліки dirty. */
function insertEpisodeIfMissing(
  db: Database,
  projectId: string,
  episode: EpisodeDsl,
  status: "draft" | "voiced",
  durationSec: number
): void {
  const exists = db
    .query<{ id: string }, [string]>("SELECT id FROM episodes WHERE id = ?1 LIMIT 1")
    .get(episode.id);
  if (exists) return;

  const timeline = resolveEpisodeTimeline(episode);
  const dirtyLines = timeline.scenes.flatMap((segment) =>
    segment.scene.lines.map((line) => buildScopedLineKey(segment.sceneId, line.id))
  );
  db.query(
    `INSERT INTO episodes (id, project_id, title, status, dsl_json, dirty_lines_json, estimated_tokens, duration_sec)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  ).run(
    episode.id,
    projectId,
    episode.title ?? episode.id,
    status,
    JSON.stringify(episode),
    JSON.stringify(dirtyLines),
    estimateEpisodeTokens(episode),
    durationSec
  );
}

export function seedDefaultStudioData(
  db: Database,
  dbPath: string = resolveDefaultDbPath()
): void {
  ensureSeededMediaAssetsOnDisk(resolveWorkspaceAssetsDir(dbPath));

  // Міграція старих шляхів `assets/backgrounds/...` -> `/api/media/assets/...`
  db.query(
    `UPDATE assets
     SET file_path = '/api/media/' || file_path
     WHERE file_path LIKE 'assets/backgrounds/%' OR file_path LIKE 'assets/sfx/%'`
  ).run();

  const existing = db
    .query<{ count: number }, []>("SELECT COUNT(*) as count FROM projects")
    .get();

  if ((existing?.count ?? 0) > 0) {
    const sampleRow = db
      .query<{ dsl_json: string }, [string]>(
        "SELECT dsl_json FROM episodes WHERE id = ?1 LIMIT 1"
      )
      .get(SAMPLE_EPISODE_DSL.id);
    if (sampleRow) {
      try {
        const parsed = JSON.parse(sampleRow.dsl_json) as { scenes?: unknown[] };
        if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
          db.query(
            "UPDATE episodes SET dsl_json = ?1, dirty_lines_json = ?2 WHERE id = ?3"
          ).run(
            JSON.stringify(SAMPLE_EPISODE_DSL),
            JSON.stringify(["l2"]),
            SAMPLE_EPISODE_DSL.id
          );
        }
      } catch {
        // Ігноруємо пошкоджений JSON у старому сіді
      }
    }
    // Нові серії докладаємо в існуючу БД (напр. Еп. 15 з Реєм і Спарком).
    const firstProject = db
      .query<{ id: string }, []>("SELECT id FROM projects ORDER BY created_at, id LIMIT 1")
      .get();
    if (firstProject) {
      insertEpisodeIfMissing(
        db,
        firstProject.id,
        EPISODE_15_DSL,
        "draft",
        resolveEpisodeTimeline(EPISODE_15_DSL).totalDurationSec
      );
    }
    return;
  }

  const projectId = "proj_neon_kitchen";
  db.query(
    `INSERT INTO projects (id, title, description, fps, width, height)
     VALUES (?1, ?2, ?3, 24, 1080, 1920)`
  ).run(
    projectId,
    "Хроніки Лабораторії Кая",
    "Вертикальний 2D-мультсеріал 9:16 про винахідників та побутових роботів"
  );

  const sample: EpisodeDsl = SAMPLE_EPISODE_DSL;
  db.query(
    `INSERT INTO episodes (id, project_id, title, status, dsl_json, dirty_lines_json, estimated_tokens, duration_sec)
     VALUES (?1, ?2, ?3, 'voiced', ?4, ?5, ?6, 24.8)`
  ).run(
    sample.id,
    projectId,
    sample.title ?? "Еп. 14 — Розумний тостер",
    JSON.stringify(sample),
    JSON.stringify(["l2"]),
    estimateEpisodeTokens(sample)
  );

  insertEpisodeIfMissing(
    db,
    projectId,
    EPISODE_15_DSL,
    "draft",
    resolveEpisodeTimeline(EPISODE_15_DSL).totalDurationSec
  );

  const assetsDir = resolveWorkspaceAssetsDir(dbPath);
  const pickBgFile = (rasterRel: string, svgRel: string) =>
    existsSync(join(assetsDir, rasterRel))
      ? `/api/media/assets/${rasterRel}`
      : `/api/media/assets/${svgRel}`;

  const workbenchUrl = pickBgFile("backgrounds/lab_workbench_night.jpg", "backgrounds/lab_workbench.svg");
  const kitchenUrl = pickBgFile("backgrounds/lab_kitchen_night.webp", "backgrounds/lab_kitchen_night.svg");
  const balconyUrl = pickBgFile("backgrounds/rainy_balcony_night.webp", "backgrounds/rooftop_dawn.svg");

  const seedAssets = [
    [
      "bg_lab_workbench",
      "background",
      "Нічний воркстейшн з моніторами",
      workbenchUrl,
      JSON.stringify({ id: "lab_workbench", nameUk: "Нічний воркстейшн з моніторами", filePath: workbenchUrl, ambientTint: "#00B8D4", tintOpacity: 0.1 }),
      1,
    ],
    [
      "bg_lab_kitchen",
      "background",
      "Нічна хакерська кухня",
      kitchenUrl,
      JSON.stringify({ id: "lab_kitchen_night", nameUk: "Нічна хакерська кухня", filePath: kitchenUrl, ambientTint: "#00B8D4", tintOpacity: 0.1 }),
      1,
    ],
    [
      "bg_rooftop_dawn",
      "background",
      "Дощовий неоновий балкон",
      balconyUrl,
      JSON.stringify({ id: "rooftop_dawn", nameUk: "Дощовий неоновий балкон", filePath: balconyUrl, ambientTint: "#0E2433", tintOpacity: 0.12 }),
      1,
    ],
    ["sfx_spring_pop", "sfx", "Пружинний постріл", "/api/media/assets/sfx/spring_pop.wav", "{}", 1],
    ["sfx_boot_chime", "sfx", "Завантаження прошивки", "/api/media/assets/sfx/boot_chime.wav", "{}", 1],
    ["sfx_whoosh", "sfx", "Свист повітря (whoosh)", "/api/media/assets/sfx/whoosh.wav", "{}", 1],
  ] as const;

  const insertAsset = db.query(
    `INSERT OR IGNORE INTO assets (id, kind, name, file_path, meta_json, is_valid) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
  );
  for (const [id, kind, name, path, metaJson, valid] of seedAssets) {
    insertAsset.run(id, kind, name, path, metaJson, valid);
  }

  const insertPreset = db.query(
    `INSERT OR IGNORE INTO custom_presets (id, name, description_uk, gsap_config_json, fallback_action)
     VALUES (?1, ?2, ?3, ?4, ?5)`
  );
  insertPreset.run(
    "preset_toast_volcano",
    "toast_volcano",
    "Іскри та високочастотна вібрація корпусу перед пострілом грінкою",
    JSON.stringify({ repeat: 5, yoyo: true, x: 4, rotation: 2.2, duration: 0.08 }),
    "react:shake"
  );
  insertPreset.run(
    "preset_sleep_halo",
    "sleep_halo",
    "Плавне погойдування і згасання неонового індикатора",
    JSON.stringify({ y: 4, rotation: -3, duration: 0.55, yoyo: true, repeat: 1 }),
    "emote:calm"
  );

  ensureSeededRigsInDb(db);
}

export function listExistingTables(db: Database): string[] {
  const rows = db
    .query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all();
  return rows.map((r) => r.name);
}

export function getTableCounts(db: Database): TableCounts {
  const counts = {} as Record<RequiredTableName, number>;
  for (const table of REQUIRED_TABLES) {
    const row = db
      .query<{ count: number }, []>(`SELECT COUNT(*) as count FROM ${table}`)
      .get();
    counts[table] = row?.count ?? 0;
  }
  return counts;
}
