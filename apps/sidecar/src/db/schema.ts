export const REQUIRED_TABLES = [
  "projects",
  "episodes",
  "assets",
  "tts_cache",
  "custom_presets",
  "render_jobs",
] as const;

export type RequiredTableName = (typeof REQUIRED_TABLES)[number];

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  fps INTEGER NOT NULL DEFAULT 24,
  width INTEGER NOT NULL DEFAULT 1080,
  height INTEGER NOT NULL DEFAULT 1920,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'voiced', 'rendering', 'ready', 'failed')),
  dsl_json TEXT NOT NULL,
  dirty_lines_json TEXT NOT NULL DEFAULT '[]',
  estimated_tokens INTEGER NOT NULL DEFAULT 0,
  duration_sec REAL NOT NULL DEFAULT 0,
  output_mp4_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_episodes_project ON episodes(project_id);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('character', 'background', 'sfx', 'prop')),
  name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  is_valid INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_assets_kind ON assets(kind);

CREATE TABLE IF NOT EXISTS asset_tombstones (
  kind TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (kind, asset_id)
);

CREATE TABLE IF NOT EXISTS tts_cache (
  hash TEXT PRIMARY KEY,
  character TEXT NOT NULL,
  emotion TEXT NOT NULL,
  text TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'edge-tts',
  wav_path TEXT NOT NULL,
  words_json TEXT NOT NULL DEFAULT '[]',
  visemes_json TEXT NOT NULL DEFAULT '[]',
  waveform_json TEXT NOT NULL DEFAULT '[]',
  duration_sec REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description_uk TEXT NOT NULL DEFAULT '',
  gsap_config_json TEXT NOT NULL DEFAULT '{}',
  fallback_action TEXT NOT NULL DEFAULT 'react:shake',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS render_jobs (
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  step TEXT NOT NULL DEFAULT 'tts' CHECK (step IN ('tts', 'whisper', 'rhubarb', 'hyperframes', 'ffmpeg', 'done')),
  progress INTEGER NOT NULL DEFAULT 0,
  logs_text TEXT NOT NULL DEFAULT '',
  output_path TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_render_jobs_status ON render_jobs(status, created_at);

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
`;
