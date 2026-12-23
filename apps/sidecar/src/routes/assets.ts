import type { Database } from "bun:sqlite";
import {
  BackgroundMetaSchema,
  CharacterRigSchema,
  DEFAULT_CHARACTER_RIGS,
  HeadMimicryPlacementSchema,
  validateCharacterRig,
  type BackgroundMeta,
  type CharacterRig,
  type HeadMimicryPlacement,
} from "@syntheframe/dsl";
import {
  createCharacterAssetsOnDisk,
  deleteAssetFilesOnDisk,
  normalizeRigRelativeUrls,
  saveBackgroundAssetsOnDisk,
  sanitizeAssetId,
  writeRigJsonToDisk,
} from "../services/asset-storage";

interface AssetRow {
  id: string;
  kind: string;
  name: string;
  file_path: string;
  meta_json: string;
  is_valid: number;
  created_at: string;
}

interface CustomPresetRow {
  id: string;
  name: string;
  description_uk: string;
  gsap_config_json: string;
  fallback_action: string;
  created_at: string;
}

function recordAssetTombstone(db: Database, kind: string, assetId: string): void {
  db.query(
    `INSERT INTO asset_tombstones (kind, asset_id) VALUES (?1, ?2)
     ON CONFLICT(kind, asset_id) DO UPDATE SET deleted_at = datetime('now')`
  ).run(kind, assetId);
}

function clearAssetTombstone(db: Database, kind: string, assetId: string): void {
  db.query("DELETE FROM asset_tombstones WHERE kind = ?1 AND asset_id = ?2").run(
    kind,
    assetId
  );
}

export function ensureSeededRigsInDb(db: Database): void {
  const tombstoned = new Set(
    db
      .query<{ asset_id: string }, []>(
        "SELECT asset_id FROM asset_tombstones WHERE kind = 'character'"
      )
      .all()
      .map((row) => row.asset_id)
  );
  const upsertRig = db.query(
    `INSERT INTO assets (id, kind, name, file_path, meta_json, is_valid)
     VALUES (?1, 'character', ?2, ?3, ?4, ?5)
     ON CONFLICT(id) DO UPDATE SET
       meta_json = CASE WHEN meta_json = '{}' OR meta_json = '' THEN excluded.meta_json ELSE meta_json END,
       is_valid = CASE WHEN meta_json = '{}' OR meta_json = '' THEN excluded.is_valid ELSE is_valid END`
  );

  for (const rig of DEFAULT_CHARACTER_RIGS) {
    const assetId = `char_${rig.id}`;
    if (tombstoned.has(assetId)) continue;
    const report = validateCharacterRig(rig);
    upsertRig.run(
      assetId,
      rig.nameUk,
      `workspace/assets/characters/${rig.id}/rig.json`,
      JSON.stringify(rig),
      report.valid ? 1 : 0
    );
  }
}

export async function handleAssetsRoutes(
  req: Request,
  pathname: string,
  db: Database,
  assetsRootDir: string,
  jsonResponse: (payload: unknown, status?: number) => Response
): Promise<Response | null> {
  if (req.method === "GET" && pathname === "/api/assets") {
    ensureSeededRigsInDb(db);
    const assetRows = db
      .query<AssetRow, []>("SELECT * FROM assets ORDER BY kind, name")
      .all();
    const presetRows = db
      .query<CustomPresetRow, []>("SELECT * FROM custom_presets ORDER BY created_at DESC")
      .all();

    const characters: Array<{
      assetId: string;
      rig: CharacterRig;
      validation: ReturnType<typeof validateCharacterRig>;
    }> = [];
    const backgrounds: Array<AssetRow & { meta?: BackgroundMeta }> = [];
    const sfx: AssetRow[] = [];

    for (const row of assetRows) {
      if (row.kind === "character") {
        try {
          const parsed = CharacterRigSchema.parse(JSON.parse(row.meta_json));
          characters.push({
            assetId: row.id,
            rig: parsed,
            validation: validateCharacterRig(parsed),
          });
        } catch {
          // Пропускаємо пошкоджений запис
        }
      } else if (row.kind === "background") {
        let meta: BackgroundMeta | undefined;
        try {
          const rawMeta = JSON.parse(row.meta_json || "{}") as Record<string, unknown>;
          const merged = {
            ...rawMeta,
            filePath:
              typeof rawMeta.filePath === "string" && rawMeta.filePath.length > 0
                ? rawMeta.filePath
                : row.file_path,
          };
          const check = BackgroundMetaSchema.safeParse(merged);
          if (check.success) meta = check.data;
        } catch {
          // ignore
        }
        backgrounds.push({ ...row, meta });
      } else if (row.kind === "sfx") {
        sfx.push(row);
      }
    }

    const customPresets = presetRows.map((p) => ({
      ...p,
      gsapConfig: JSON.parse(p.gsap_config_json) as Record<string, unknown>,
    }));

    return jsonResponse({ characters, backgrounds, sfx, customPresets });
  }

  // POST /api/assets/characters — створення персонажа та завантаження файлів шарів (multipart/form-data)
  if (req.method === "POST" && pathname === "/api/assets/characters") {
    const contentType = req.headers.get("content-type") ?? "";
    let nameUk = "";
    let id = "";
    let format: "hybrid" | "svg" | "png" = "png";
    let archetype: "human" | "robot" = "human";
    let ttsVoice = "uk-UA-OstapNeural";
    let primaryColor = "#3E90FF";
    let secondaryColor = "#1E293B";
    let skinColor = "#F4C9A8";
    let accentColor = "#64D2FF";
    let hairColor = "#1F2433";
    let springLagSec = 0.08;
    let proceduralFallback = false;
    let layerDefs: Array<{ id: string; labelUk?: string; parent?: string | null; zIndex?: number }> | undefined;
    let mimicryPlacement: HeadMimicryPlacement | undefined;
    let slotMap: Record<string, string> | undefined;
    const files: File[] = [];

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      nameUk = String(form.get("nameUk") ?? "").trim();
      id = String(form.get("id") ?? "").trim();
      const rawFormat = String(form.get("format") ?? "png");
      format = rawFormat === "svg" || rawFormat === "hybrid" ? rawFormat : "png";
      archetype = String(form.get("archetype") ?? "human") === "robot" ? "robot" : "human";
      ttsVoice = String(form.get("ttsVoice") ?? ttsVoice);
      primaryColor = String(form.get("primaryColor") ?? primaryColor);
      secondaryColor = String(form.get("secondaryColor") ?? secondaryColor);
      skinColor = String(form.get("skinColor") ?? skinColor);
      accentColor = String(form.get("accentColor") ?? accentColor);
      hairColor = String(form.get("hairColor") ?? hairColor);
      proceduralFallback = form.get("proceduralFallback") === "true";
      const rawLayerDefs = form.get("layerDefs");
      if (typeof rawLayerDefs === "string" && rawLayerDefs.trim()) {
        try {
          const parsed = JSON.parse(rawLayerDefs) as unknown;
          if (Array.isArray(parsed)) {
            layerDefs = parsed.filter(
              (d): d is { id: string } =>
                Boolean(d) &&
                typeof d === "object" &&
                typeof (d as Record<string, unknown>).id === "string" &&
                ((d as Record<string, unknown>).id as string).trim().length > 0
            );
          }
        } catch {
          // ignore malformed layerDefs
        }
      }
      const rawMimicryPlacement = form.get("mimicryPlacement");
      if (typeof rawMimicryPlacement === "string" && rawMimicryPlacement.trim()) {
        try {
          const parsedPlacement = HeadMimicryPlacementSchema.safeParse(
            JSON.parse(rawMimicryPlacement)
          );
          if (parsedPlacement.success) mimicryPlacement = parsedPlacement.data;
        } catch {
          // ignore malformed mimicryPlacement
        }
      }
      const rawSlotMap = form.get("slotMap");
      if (typeof rawSlotMap === "string" && rawSlotMap.trim()) {
        try {
          slotMap = JSON.parse(rawSlotMap) as Record<string, string>;
        } catch {
          // ignore malformed slotMap
        }
      }
      const springNum = Number(form.get("springLagSec") ?? 0.08);
      if (Number.isFinite(springNum)) springLagSec = Math.max(0, Math.min(0.3, springNum));

      for (const entry of form.getAll("files")) {
        if (entry instanceof File && entry.size > 0) files.push(entry);
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      nameUk = String(body.nameUk ?? "").trim();
      id = String(body.id ?? "").trim();
      const rawFormat = String(body.format ?? "svg");
      format = rawFormat === "png" || rawFormat === "hybrid" ? rawFormat : "svg";
      archetype = body.archetype === "robot" ? "robot" : "human";
      ttsVoice = String(body.ttsVoice ?? ttsVoice);
      if (typeof body.primaryColor === "string") primaryColor = body.primaryColor;
      if (typeof body.accentColor === "string") accentColor = body.accentColor;
      if (typeof body.hairColor === "string") hairColor = body.hairColor;
      if (typeof body.springLagSec === "number") springLagSec = body.springLagSec;
      if (Array.isArray(body.layerDefs)) {
        layerDefs = body.layerDefs.filter(
          (d): d is { id: string } =>
            Boolean(d) &&
            typeof d === "object" &&
            typeof (d as Record<string, unknown>).id === "string" &&
            ((d as Record<string, unknown>).id as string).trim().length > 0
        );
      }
      if (body.mimicryPlacement) {
        const parsedPlacement = HeadMimicryPlacementSchema.safeParse(
          body.mimicryPlacement
        );
        if (parsedPlacement.success) mimicryPlacement = parsedPlacement.data;
      }
    }

    if (!nameUk) {
      return jsonResponse({ error: "Вкажіть ім'я персонажа" }, 400);
    }

    const { rig, validation, savedFiles } = await createCharacterAssetsOnDisk(
      assetsRootDir,
      {
        id: id || nameUk,
        nameUk,
        format,
        archetype,
        ttsVoice,
        primaryColor,
        secondaryColor,
        skinColor,
        accentColor,
        hairColor,
        springLagSec,
        proceduralFallback,
        layerDefs,
        mimicryPlacement,
        slotMap,
        files,
      }
    );

    const assetId = `char_${rig.id}`;
    clearAssetTombstone(db, "character", assetId);
    db.query(
      `INSERT INTO assets (id, kind, name, file_path, meta_json, is_valid)
       VALUES (?1, 'character', ?2, ?3, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         file_path = excluded.file_path,
         meta_json = excluded.meta_json,
         is_valid = excluded.is_valid`
    ).run(
      assetId,
      rig.nameUk,
      `workspace/assets/characters/${rig.id}/rig.json`,
      JSON.stringify(rig),
      validation.valid ? 1 : 0
    );

    return jsonResponse({ ok: true, assetId, rig, validation, savedFiles }, 201);
  }

  // PUT /api/assets/characters/:id/rig або PUT /api/assets/:id/rig
  const rigMatch = pathname.match(/^\/api\/assets\/(?:characters\/)?([^/]+)\/rig$/);
  if (req.method === "PUT" && rigMatch?.[1]) {
    const rawId = decodeURIComponent(rigMatch[1]);
    const body = (await req.json()) as { rig?: unknown };
    const parsed = CharacterRigSchema.safeParse(body.rig);
    if (!parsed.success) {
      return jsonResponse(
        { error: "Некоректний формат rig.json", issues: parsed.error.issues },
        400
      );
    }

    const rig = normalizeRigRelativeUrls(parsed.data);
    const assetId = `char_${sanitizeAssetId(rawId.replace(/^char_/, "") || rig.id, rig.id)}`;
    clearAssetTombstone(db, "character", assetId);
    await writeRigJsonToDisk(assetsRootDir, rig);
    const validation = validateCharacterRig(rig);

    db.query(
      `INSERT INTO assets (id, kind, name, file_path, meta_json, is_valid)
       VALUES (?1, 'character', ?2, ?3, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         meta_json = excluded.meta_json,
         is_valid = excluded.is_valid`
    ).run(
      assetId,
      rig.nameUk,
      `workspace/assets/characters/${rig.id}/rig.json`,
      JSON.stringify(rig),
      validation.valid ? 1 : 0
    );

    return jsonResponse({ ok: true, assetId, rig, validation });
  }

  // POST /api/assets/backgrounds — завантаження фону 9:16 + ambientTint
  if (req.method === "POST" && pathname === "/api/assets/backgrounds") {
    const form = await req.formData();
    const nameUk = String(form.get("nameUk") ?? "").trim();
    const rawId = String(form.get("id") ?? nameUk).trim();
    const bgId = sanitizeAssetId(rawId, `bg_${Date.now().toString(36)}`);
    const ambientTint = String(form.get("ambientTint") ?? "#0A0A0C").trim() || "#0A0A0C";
    const tintOpacityRaw = Number(form.get("tintOpacity") ?? 0.18);
    const tintOpacity = Number.isFinite(tintOpacityRaw)
      ? Math.max(0, Math.min(0.65, tintOpacityRaw))
      : 0.18;
    const file = form.get("file");
    const fgEntry = form.get("foreground");

    if (!nameUk || !(file instanceof File) || file.size === 0) {
      return jsonResponse(
        { error: "Вкажіть назву та виберіть файл фону (PNG/WebP/SVG)" },
        400
      );
    }

    const saved = await saveBackgroundAssetsOnDisk(
      assetsRootDir,
      bgId,
      file,
      fgEntry instanceof File && fgEntry.size > 0 ? fgEntry : null
    );

    const meta: BackgroundMeta = {
      id: bgId,
      nameUk,
      filePath: saved.filePath,
      previewPath: saved.previewPath,
      foregroundPath: saved.foregroundPath,
      ambientTint,
      tintOpacity,
    };

    const assetId = `bg_${bgId}`;
    clearAssetTombstone(db, "background", assetId);
    db.query(
      `INSERT INTO assets (id, kind, name, file_path, meta_json, is_valid)
       VALUES (?1, 'background', ?2, ?3, ?4, 1)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         file_path = excluded.file_path,
         meta_json = excluded.meta_json,
         is_valid = 1`
    ).run(assetId, nameUk, saved.filePath, JSON.stringify(meta));

    return jsonResponse({ ok: true, assetId, id: bgId, name: nameUk, meta }, 201);
  }

  // POST /api/custom-presets
  if (req.method === "POST" && pathname === "/api/custom-presets") {
    const body = (await req.json()) as {
      name?: string;
      descriptionUk?: string;
      fallbackAction?: string;
      gsapConfig?: Record<string, unknown>;
    };
    const name = (body.name ?? "").trim();
    if (!name) return jsonResponse({ error: "Вкажіть назву пресету" }, 400);
    const id = `preset_${Date.now().toString(36)}`;
    const fallback = (body.fallbackAction ?? "react:shake").trim() || "react:shake";
    const desc = (body.descriptionUk ?? "Кастомний GSAP-пресет").trim();
    const configJson = JSON.stringify(
      body.gsapConfig ?? { y: -14, rotation: 6, duration: 0.25, yoyo: true, repeat: 1 }
    );

    db.query(
      "INSERT INTO custom_presets (id, name, description_uk, gsap_config_json, fallback_action) VALUES (?1, ?2, ?3, ?4, ?5)"
    ).run(id, name, desc, configJson, fallback);

    return jsonResponse({ ok: true, id, name }, 201);
  }

  // DELETE /api/custom-presets/:id
  const presetDeleteMatch = pathname.match(/^\/api\/custom-presets\/([^/]+)$/);
  if (req.method === "DELETE" && presetDeleteMatch?.[1]) {
    const id = decodeURIComponent(presetDeleteMatch[1]);
    const result = db.query("DELETE FROM custom_presets WHERE id = ?1").run(id);
    if (result.changes === 0) {
      return jsonResponse({ error: "Пресет не знайдено" }, 404);
    }
    return jsonResponse({ ok: true, id });
  }

  // DELETE /api/assets/:id, /api/assets/characters/:id, /api/assets/backgrounds/:id, /api/assets/sfx/:id
  const genericAssetDeleteMatch = pathname.match(/^\/api\/assets\/([^/]+)$/);
  const kindAssetDeleteMatch = pathname.match(
    /^\/api\/assets\/(characters|backgrounds|sfx)\/([^/]+)$/
  );
  if (
    req.method === "DELETE" &&
    (genericAssetDeleteMatch?.[1] || kindAssetDeleteMatch?.[2])
  ) {
    let row: AssetRow | null | undefined;
    if (kindAssetDeleteMatch?.[1] && kindAssetDeleteMatch[2]) {
      const kindSlug = kindAssetDeleteMatch[1];
      const expectedKind =
        kindSlug === "characters"
          ? "character"
          : kindSlug === "backgrounds"
            ? "background"
            : "sfx";
      const prefix =
        kindSlug === "characters" ? "char_" : kindSlug === "backgrounds" ? "bg_" : "sfx_";
      const rawId = decodeURIComponent(kindAssetDeleteMatch[2]);
      const candidates = rawId.startsWith(prefix)
        ? [rawId]
        : [`${prefix}${sanitizeAssetId(rawId, rawId)}`, rawId];
      for (const candidate of candidates) {
        row = db
          .query<AssetRow, [string, string]>(
            "SELECT * FROM assets WHERE id = ?1 AND kind = ?2 LIMIT 1"
          )
          .get(candidate, expectedKind);
        if (row) break;
      }
    } else if (genericAssetDeleteMatch?.[1]) {
      const assetId = decodeURIComponent(genericAssetDeleteMatch[1]);
      row = db
        .query<AssetRow, [string]>("SELECT * FROM assets WHERE id = ?1 LIMIT 1")
        .get(assetId);
    }

    if (!row) {
      return jsonResponse({ error: "Ассет не знайдено" }, 404);
    }

    const removedFiles = await deleteAssetFilesOnDisk(assetsRootDir, row);
    db.query("DELETE FROM assets WHERE id = ?1").run(row.id);
    recordAssetTombstone(db, row.kind, row.id);
    return jsonResponse({ ok: true, id: row.id, removedFiles });
  }

  return null;
}
