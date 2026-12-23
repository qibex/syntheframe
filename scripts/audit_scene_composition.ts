#!/usr/bin/env bun
/**
 * Аудитор композиції сцен і серій SyntheFrame 9:16:
 * перевіряє наявність реальних 9:16 фонів на диску та в SQLite, валідність ригів касту,
 * лінії погляду (eyeline match), межі зумів камери, параметри атмосфери/світла та темп реплік.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Database } from "bun:sqlite";
import {
  EpisodeDslSchema,
  normalizeCastEntry,
  validateCharacterRig,
  CharacterRigSchema,
  type EpisodeDsl,
  type SceneDsl,
} from "../packages/dsl/src/index.ts";
import { resolveDefaultDbPath } from "../apps/sidecar/src/db/client.ts";
import {
  resolveSafeAssetFilePath,
  resolveWorkspaceAssetsDir,
} from "../apps/sidecar/src/services/asset-storage.ts";

const BG_ALIASES: Record<string, string[]> = {
  lab_workbench: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night", "cyber_desk", "room_night_3am"],
  room_night_3am: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night"],
  cyber_desk: ["bg_lab_workbench", "lab_workbench", "lab_workbench_night"],
  lab_kitchen_night: ["bg_lab_kitchen_night", "bg_lab_kitchen", "lab_kitchen_night", "lab_kitchen"],
  lab_kitchen: ["bg_lab_kitchen_night", "bg_lab_kitchen", "lab_kitchen_night", "lab_kitchen"],
  rooftop_dawn: ["bg_rooftop_dawn", "bg_rainy_balcony", "rooftop_dawn", "rainy_balcony_night", "rainy_balcony"],
  rainy_balcony: ["bg_rainy_balcony", "bg_rooftop_dawn", "rainy_balcony_night", "rainy_balcony"],
};

const dbPath = resolveDefaultDbPath();
const assetsDir = resolveWorkspaceAssetsDir(dbPath);
const db = new Database(dbPath, { readonly: true });

const bgRows = db
  .query<{ id: string; name: string; file_path: string }, []>(
    "SELECT id, name, file_path FROM assets WHERE kind = 'background'"
  )
  .all();

const charRows = db
  .query<{ id: string; name: string; meta_json: string }, []>(
    "SELECT id, name, meta_json FROM assets WHERE kind = 'character'"
  )
  .all();

const validRigs = new Set<string>();
for (const row of charRows) {
  try {
    const rig = CharacterRigSchema.parse(JSON.parse(row.meta_json));
    if (validateCharacterRig(rig).valid) {
      validRigs.add(rig.id);
    }
  } catch {
    // ignore invalid
  }
}

function resolveBgOnDisk(sceneBg: string): { matchedId?: string; onDisk: boolean; isRaster: boolean } {
  const key = sceneBg.trim().toLowerCase();
  const candidates = new Set<string>([
    key,
    `bg_${key}`,
    key.replace(/^bg_/, ""),
    ...(BG_ALIASES[key] ?? []),
  ]);
  for (const row of bgRows) {
    const bid = row.id.trim().toLowerCase();
    const stem = bid.replace(/^bg_/, "");
    if (candidates.has(bid) || candidates.has(stem)) {
      const rel = row.file_path.replace(/^\/api\/media\/assets\//, "");
      const full = resolveSafeAssetFilePath(assetsDir, rel);
      const onDisk = Boolean(full && existsSync(full));
      const isRaster = /\.(webp|png|jpe?g)$/i.test(row.file_path);
      return { matchedId: row.id, onDisk, isRaster };
    }
  }
  return { onDisk: false, isRaster: false };
}

function auditScene(epId: string, scene: SceneDsl): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  const bgStatus = resolveBgOnDisk(scene.bg);
  if (!bgStatus.matchedId || !bgStatus.onDisk) {
    errors.push(`фон "${scene.bg}" відсутній у SQLite assets або на диску`);
  } else if (!bgStatus.isRaster) {
    warnings.push(`фон "${scene.bg}" (${bgStatus.matchedId}) використовує SVG замість деталізованого 9:16 арт-фону`);
  }

  const castObjs = scene.cast.map(normalizeCastEntry);
  const castIds = new Set(castObjs.map((c) => c.id));
  for (const c of castObjs) {
    if (!validRigs.has(c.id)) {
      warnings.push(`персонаж "${c.id}" не має валідного PNG-ригу у SQLite assets`);
    }
    if (c.slot === "left" && c.face === "left") {
      warnings.push(`персонаж "${c.id}" стоїть ліворуч (left), але дивиться назовні кадру (face: left)`);
    }
    if (c.slot === "right" && c.face === "right") {
      warnings.push(`персонаж "${c.id}" стоїть праворуч (right), але дивиться назовні кадру (face: right)`);
    }
  }

  for (const line of scene.lines) {
    if (!castIds.has(line.who)) {
      errors.push(`репліка "${line.id}" належить "${line.who}", якого немає у scene.cast`);
    }
    const wordCount = line.t.trim().split(/\s+/).length;
    if (wordCount > 24) {
      warnings.push(`репліка "${line.id}" задовга (${wordCount} слів > 24) — розбий на 2 короткі репліки`);
    }
  }

  if (typeof scene.cam === "object" && (scene.cam.zoom < 1.0 || scene.cam.zoom > 1.48)) {
    warnings.push(`стартовий зум камери ${scene.cam.zoom} виходить за безпечні межі 1.0..1.48`);
  }
  for (const act of scene.acts) {
    if (act.do === "cam" && typeof act.zoom === "number" && (act.zoom < 1.0 || act.zoom > 1.48)) {
      warnings.push(`акт камери "${act.id ?? act.at}" має зум ${act.zoom} поза безпечним діапазоном 1.0..1.48`);
    }
  }

  return { errors, warnings };
}

const argPath = process.argv[2];
const episodesToAudit: EpisodeDsl[] = [];

let totalErrors = 0;
let totalWarnings = 0;

if (argPath) {
  const raw = JSON.parse(readFileSync(resolve(argPath), "utf8"));
  episodesToAudit.push(EpisodeDslSchema.parse(raw));
} else {
  const rows = db
    .query<{ id: string; dsl_json: string }, []>("SELECT id, dsl_json FROM episodes ORDER BY created_at ASC")
    .all();
  for (const r of rows) {
    const parsed = EpisodeDslSchema.safeParse(JSON.parse(r.dsl_json));
    if (parsed.success) {
      episodesToAudit.push(parsed.data);
    } else {
      totalErrors += 1;
      const msg = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      console.error(`[FAIL] Епізод ${r.id}: невалідний DSL JSON (${msg})`);
    }
  }
}

for (const ep of episodesToAudit) {
  const scenes = ep.scenes && ep.scenes.length > 0 ? ep.scenes : [ep];
  console.log(`\n=== Епізод: ${ep.id} (${ep.title ?? "без назви"}) · сцен: ${scenes.length} ===`);
  for (const sc of scenes) {
    const { errors, warnings } = auditScene(ep.id, sc);
    totalErrors += errors.length;
    totalWarnings += warnings.length;
    const status = errors.length > 0 ? "[FAIL]" : warnings.length > 0 ? "[WARN]" : "[OK]  ";
    console.log(
      `  ${status} ${sc.id} (bg=${sc.bg}, framing=${sc.framing ?? "medium"}, lighting=${sc.lighting ?? "auto"}, fg=${sc.foreground ?? "auto"}, cast=${sc.cast.map((c) => normalizeCastEntry(c).id).join(",")})`
    );
    for (const e of errors) console.log(`         ❌ ${e}`);
    for (const w of warnings) console.log(`         ⚠️  ${w}`);
  }
}

db.close();
console.log(`\nПідсумок аудиту композиції: ${totalErrors} помилок, ${totalWarnings} попереджень.`);
if (totalErrors > 0) process.exit(1);
