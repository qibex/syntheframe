# SyntheFrame

Локальна десктопна студія для автоматизованого виробництва вертикальних 2D-мультсеріалів **9:16 (1080×1920 @ 24fps)** на базі **Bun + SQLite + React/GSAP + Headless Chromium + FFmpeg**.

## Архітектура монорепозиторію

- `packages/dsl` — Zod-схеми епізодів/сцен (`EpisodeDsl`, `SceneDsl`), компактний LLM-формат, риги (`CharacterRig`), валідатор шарів та сценарний резолвер таймлайну (`resolveEpisodeTimeline`).
- `apps/sidecar` — локальний HTTP/SQLite бекенд на Bun:
  - CRUD проєктів, епізодів, сцен, персонажів/фонів/SFX, кастомних пресетів і скілів.
  - Синхронізація реплік (`TTS → WAV → VTT/Whisper → Rhubarb → SHA-256 tts_cache`).
  - Однопотокова черга рендеру (`concurrency = 1`, оптимізовано під 8 ГБ RAM): Headless Chromium (`/render-stage`) → прямий pipe кадрів у FFmpeg → ASS-субтитри → sidechain-дакінг музики + нормалізація **−14 LUFS**.
- `apps/desktop` — React 19 + Vite + Tailwind v4 + GSAP 3 (+ Tauri 2 shell), включно з ізольованим роутом `/render-stage` для детермінованого покадрового рендеру.
- `workspace/assets` — файли ригів (`rig.json` + шари), засіяні фони 9:16 (`backgrounds/*.svg`) та SFX (`sfx/*.wav`).

## Швидкий старт

```bash
bun install
bun run build          # typecheck + збірка apps/desktop/dist (потрібно для /render-stage)
bun run dev:sidecar    # запуск Bun Sidecar (порт 4317)
bun run dev:desktop    # запуск Vite UI (порт 5173)
```

## Тести та перевірки

```bash
bun run typecheck
bun run test
```

Python-скрипти в `scripts/` (нарізка спрайт-аркушів, нормалізація та аудит шарів) потребують Pillow:

```bash
pip install -r requirements.txt
```

## Зовнішні інструменти та змінні середовища

| Компонент | Рекомендовано (Fedora/Linux) | Авто-фолбек | Змінні середовища |
|---|---|---|---|
| **2D-композитор** | `chromium-browser` / `chromium` / `google-chrome` | `ffmpeg-placeholder` | `SYNTHEFRAME_CHROMIUM_BIN`, `SYNTHEFRAME_DESKTOP_DIST_DIR`, `SYNTHEFRAME_RENDER_STAGE_URL`, `SYNTHEFRAME_COMPOSITOR=placeholder` |
| **TTS** | `pipx install edge-tts` (`uk-UA-OstapNeural`, `uk-UA-PolinaNeural` + VTT word-boundaries) або `piper` | `espeak-ng` → `synthetic-pcm` | `SYNTHEFRAME_EDGE_TTS_BIN`, `SYNTHEFRAME_PIPER_BIN`, `SYNTHEFRAME_PIPER_MODEL`, `SYNTHEFRAME_ESPEAK_BIN` |
| **Word alignment** | `edge-tts` VTT або `whisper-cli` + GGML-модель | `pcm-word-aligner` | `SYNTHEFRAME_WHISPER_BIN`, `SYNTHEFRAME_WHISPER_MODEL` |
| **Lip Sync** | `rhubarb` | `uk-phonetic-pcm` | `SYNTHEFRAME_RHUBARB_BIN` |
| **Відео/Аудіо** | `ffmpeg` + `ffprobe` (`libx264` / `h264_vaapi`) | — | `SYNTHEFRAME_FFMPEG_BIN`, `SYNTHEFRAME_FFPROBE_BIN`, `SYNTHEFRAME_PIPE_VAAPI=1` |
| **Сховище** | SQLite WAL + локальний кеш | — | `SYNTHEFRAME_DB_PATH`, `SYNTHEFRAME_CACHE_DIR`, `SYNTHEFRAME_RENDERS_DIR`, `SYNTHEFRAME_ASSETS_DIR` |

## Робота з LLM без API-ключів

У редакторі відкрийте **«Імпорт DSL» → «Скопіювати промпт для LLM»** — студія автоматично збере активні скіли (`instructions_md`), реальні ID персонажів/фонів/SFX/пресетів із SQLite та компактну схему DSL. Отриманий від LLM JSON вставте назад у модалку імпорту.
