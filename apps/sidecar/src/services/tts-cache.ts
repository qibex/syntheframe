import type { Database } from "bun:sqlite";
import { buildTtsCacheInput, type Emotion } from "@syntheframe/dsl";

export interface TtsCacheRecord {
  hash: string;
  character: string;
  emotion: string;
  text: string;
  provider: string;
  wav_path: string;
  words_json: string;
  visemes_json: string;
  waveform_json: string;
  duration_sec: number;
  created_at: string;
}

export interface UpsertTtsCacheInput {
  hash?: string;
  character: string;
  emotion: Emotion | string;
  text: string;
  provider?: string;
  voice?: string;
  wavPath: string;
  words?: unknown[];
  visemes?: unknown[];
  waveform?: number[];
  durationSec: number;
}

/**
 * Генерує детермінований SHA-256 хеш від `character + emotion + text + provider + voice`
 * для первинного ключа таблиці `tts_cache`.
 */
export function computeTtsCacheHash(
  character: string,
  emotion: Emotion | string,
  text: string,
  provider?: string,
  voice?: string
): string {
  const canonical = buildTtsCacheInput(character, emotion, text, provider, voice);
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(canonical);
  return hasher.digest("hex");
}

export function getTtsCacheByHash(
  db: Database,
  hash: string
): TtsCacheRecord | null {
  return (
    db
      .query<TtsCacheRecord, [string]>(
        "SELECT * FROM tts_cache WHERE hash = ?1 LIMIT 1"
      )
      .get(hash) ?? null
  );
}

export function findTtsCacheEntry(
  db: Database,
  character: string,
  emotion: Emotion | string,
  text: string,
  provider?: string,
  voice?: string
): TtsCacheRecord | null {
  const hash = computeTtsCacheHash(character, emotion, text, provider, voice);
  return getTtsCacheByHash(db, hash);
}

export function upsertTtsCacheEntry(
  db: Database,
  input: UpsertTtsCacheInput
): TtsCacheRecord {
  const hash =
    input.hash ??
    computeTtsCacheHash(
      input.character,
      input.emotion,
      input.text,
      input.voice !== undefined ? input.provider : undefined,
      input.voice
    );
  db.query(
    `INSERT INTO tts_cache (
      hash, character, emotion, text, provider, wav_path,
      words_json, visemes_json, waveform_json, duration_sec
    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
    ON CONFLICT(hash) DO UPDATE SET
      provider = excluded.provider,
      wav_path = excluded.wav_path,
      words_json = excluded.words_json,
      visemes_json = excluded.visemes_json,
      waveform_json = excluded.waveform_json,
      duration_sec = excluded.duration_sec`
  ).run(
    hash,
    input.character.trim().toLowerCase(),
    input.emotion.trim().toLowerCase(),
    input.text.trim(),
    input.provider ?? "edge-tts",
    input.wavPath,
    JSON.stringify(input.words ?? []),
    JSON.stringify(input.visemes ?? []),
    JSON.stringify(input.waveform ?? []),
    input.durationSec
  );

  const saved = getTtsCacheByHash(db, hash);
  if (!saved) {
    throw new Error(`Не вдалося зберегти запис у tts_cache (hash=${hash})`);
  }
  return saved;
}
