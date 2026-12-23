# Як влаштований проєкт і як працює процес

## 1. Що є в репозиторії
```
apps/desktop        — UI: React 19 + Vite 6 + Tailwind 4 + GSAP 3 + Tauri 2 (src-tauri)
apps/sidecar        — локальний бекенд: Bun + bun:sqlite + zod; запуск src/index.ts
packages/dsl        — спільна мова опису епізоду/сцен (TypeScript + zod)
scripts/            — Python-утиліти для підготовки й перевірки шарів персонажа
ARCHITECTURE.md     — специфікація архітектури (значно ширша за реалізацію)
DESIGN.md           — дизайн-специфікація
.opencode/          — скіл ponytail (див. 04)
workspace/          — робочі теки assets/renders (не в git-потоці)
```

Пакети:
- **`@syntheframe/dsl`** — Zod-схеми `EpisodeDsl`/`SceneDsl`/ригів, компактний LLM-формат сцен (`compact.ts`, `normalizeCompactSceneDsl`), медіа-типи (`emotions`, `visemes`, `actions`, `audio-types`), `resolveTimeline()` (перетворює репліки+акти у сітку кадрів 24 fps), `rig-presets.ts` (процедурні персонажі), `timeline-drag.ts`, `sample.ts` (3 студійні персонажі `kai`/`mira`/`unit7`).
- **`apps/sidecar`** — HTTP API на Bun (порт 4317 за замовчуванням, `SYNTHEFRAME_PORT`), SQLite у `apps/sidecar/data/syntheframe.sqlite` (перевизначається `SYNTHEFRAME_DB_PATH`), теки assets/cache/renders перевизначаються env-змінними.
- **`apps/desktop`** — SPA у Vite, у проді пакується в Tauri; ходить у sidecar по HTTP; Tauri-шелл існує (`src-tauri/`, команда `bun run tauri`), але бізнес-логіка вся в React+sidecar.

## 2. Модель даних (SQLite, `apps/sidecar/src/db/schema.ts`)
| Таблиця | Призначення |
|---|---|
| `projects` | Проєкти. Засідається один; фактично UI працює з одним хардкодженим проєктом |
| `episodes` | Епізоди: `id`, `project_id`, `title`, `status`, `dsl_json` (DSL зі сценами) |
| `assets` | Персонажі (`kind=character`, `rig_json`, `validation`), фони (`background`), звуки (`sfx`), з `file_path`/`meta` |
| `asset_tombstones` | Позначки видалення вбудованих/засіданих активів, щоб сідер їх не відновлював |
| `tts_cache` | Кеш TTS: `hash` (SHA-256 від `character|emotion|text`), `provider`, `wav_path`, `words_json`, `visemes_json`, `waveform_json`, `duration_sec` |
| `custom_presets` | Користувацькі GSAP-подібні пресети анімацій (`toast_volcano` тощо) для дій `do:"custom"` |
| `render_jobs` | Черга рендеру: `status`, `step`, `progress`, `logs_text`, `output_path`, `error_text` |
| `skills` | Скіли (промпт-інструкції): `id`, `name`, `description`, `instructions_md`, ... — CRUD є, конвеєром не використовується |

## 3. Процес створення серії (задум і фактична реалізація)
1. **Персонаж.** `AssetsScreen` → `CreateCharacterDrawer`:
   - 3 кроки: основне (id, ім'я, архетип, `ttsVoice`, палітра), шари/формат (`png`, `hybrid` тощо), пози/міміка/пружини.
   - Мультипарт-завантаження на `POST /api/assets/characters` (поля + файли шарів) → формування `rig.json` (схема `CharacterRigSchema`: `layers[]` з `src`, `parent`, `place`, `pivot`, `zIndex`; емоції `calm/idle/tired/joy/angry/smug/shock/manic/eye_roll`; віземи `A–H, X`; пози; параметри spring для волосся/антен).
   - Валідація (`validation` у БД): наявність обов'язкових шарів/міміки/візем, розміри, jitter очей/рота. Наявність `eyes`/`mouth` тощо вирішує, чи `validation=true`.
   - Редагування: той самий дровер з `editingRig`; `buildDraftPreviewRig` мержить існуючі шари/пози/міміку з новими даними; кнопка-олівець у `AssetsScreen`.
   - Підготовка офлайн: `scripts/normalize_layers.py` (приводить шари до полотна 400×600 / 800×1200, генерує `rig.json`) і `scripts/validate_rig_layers.py` (перевірки + композитне прев'ю).
2. **Сцена.** `SceneSetupModal`: id (генерується як `ep_s{NN}`), назва, фон, камера (`shot/zoom/x/y`), каст (слоти `left/center/right`, `flip`). `buildNewSceneTemplate` створює першу репліку з id `s{NN}_l1`.
3. **Репліки й акти.** `ScriptEditorColumn` + `BeatCard`: текст, `who`, емоція `e`, прив'язка до сцени. Акти (`acts`): `cam` (наїзд/від'їзд, target), `move` (переміщення персонажа, стиль `walk`), `custom` (пресет + `hint` + `fallback`), `sfx` (звук, gain), прив'язка `at` = id репліки або `after:<id>`, `dt`, `dur`.
4. **Імпорт DSL.** `ImportDslModal` приймає компактний JSON (аліаси `cast`, `cam.z`, custom fallback), валідує через zod і створює сцену.
5. **Синхронізація звуку.** `POST /api/beats/:id/sync` (кнопка/дія в редакторі) → `beat-sync.ts`:
   - `synthesizeBeatWav` → провайдер TTS (за пріоритетом available: `edge-tts` → `piper` → `espeak-ng`; реально тут працював `espeak-ng`).
   - Аудіо-артефакти кешуються в `cache/<sha256>/audio.wav|words.json|visemes.json`; запис у `tts_cache`.
   - «Whisper» визначає межі слів (фолбек `fallback:pcm-word-aligner` — енергетичне вирівнювання по RMS), «Rhubarb» — віземи (фолбек `fallback:uk-phonetic-pcm` — фонетичні кейфрейми з тексту+слів), `wav-analyzer` рахує огинаючу `waveform[24]`.
   - Результат: `durationSec`, `words[]`, `visemes[]`, `waveform[]`, `audioUrl` (`/api/media/cache/<hash>/audio.wav`); оновлює репліку в епізоді (dirty/clean).
6. **Прев'ю.** `usePreviewClock` крутить rAF-годинник; `useEpisodeStudio` + `timeline-mock` рахують таймінги; `HyperFramesPreview`/`HyperFramesStage2D` анімують риг через GSAP (`dsl-to-gsap.ts`, `gsap-primitives.ts`, `zero-token-animations.ts` — процедурні анімації без сторонніх ассетів): шари, емоції, віземи по кейфреймах, пози, камера, фон, дії `acts` (включно з `custom` пресетами через `resolveCustomPresetOrFallback`). Звук — через HTML5 `Audio` на `audioUrl` поточної репліки.
7. **Черга рендера.** `useRenderQueue` → `POST /api/render-jobs` → примітка в `render_jobs`; `useRenderQueue` опитує статус; `RenderQueueScreen` показує кроки (TTS → Whisper → Rhubarb → HyperFrames → FFmpeg), прогрес, логи, шлях до MP4.
8. **Рендер.** `render-worker.ts` (одна задача водночас, concurrency=1):
   - Читає епізод, **сплющує всі сцени**: `allLines = scenes.flatMap(s => s.lines)`, `allActs = scenes.flatMap(s => s.acts)`.
   - Для кожної репліки `syncSingleBeat` (переважно кеш-хіти).
   - `resolveTimeline({lines: allLines, acts: allActs}, {fps:24, lineGapSec:0.2, audioByLineId})` → загальна тривалість і кадри.
   - `generateHyperFramesAss(dsl, timeline)` → `.ass`: HUD-заголовок, картка спікера (ім'я+емоція), караоке-субтитри.
   - `buildMasterAudioTracks` → голос+SFX і музичний бек, далі `composeFinalEpisodeMp4` → FFmpeg: база `color=c=0x0A0A0C:s=1080x1920:r=24`, `drawbox`-плейсхолдери, `ass`-фільтр, аудіо-мікс із нормалізацією до −14 LUFS (true peak −1.5 dBFS), відеокодек H.264 через VAAPI (фолбек на software), AAC.
   - Результат: `<rendersDir>/<episodeId>_<jobId>.mp4`, статус `completed`.
9. **Експорт проєктів (частково).** `render-and-projects.ts`, `ProjectsScreen` — створення/список епізодів, робота з проектами; видалення епізоду немає.

## 4. Механіки й можливості (що реально реалізовано)
- **Риг персонажа:** PNG/WebP-шари з ієрархією (`parent`), z-index, pivot, place; емоції (9), віземи (9 ротів), пози тіла, «hybrid» (частини тіла з різних джерел), пружинні параметри (волосся/антени), процедурні пресети-персонажі.
- **Редактор:** сцени, репліки з емоціями, акти камери/руху/SFX/custom, компактний DSL-імпорт, таймлайн-скрабінг, покадровий таймлайн (`timeline-drag.ts`).
- **Звук:** TTS з фолбеками, детермінований кеш, word-aligner, генератор візем, waveform, prosody за емоцією, SFX-бед (засідані SFX без файлів), нормалізація гучності.
- **Прев'ю:** браузерний 2D-стедж на GSAP, синхронний звук, кастомні пресети, zero-token анімації.
- **Рендер:** черга в БД, прогрес/логи/кроки, детекція можливостей (`/api/health` → `renderCapabilities`: edge-tts/piper/espeak, whisper, rhubarb, ffmpeg, VAAPI), вихід MP4 9:16 24fps з субтитрами й озвучкою.
- **Активи:** CRUD персонажів (створення/редагування/видалення), фонів, SFX; tombstones; `custom_presets` CRUD; `skills` CRUD; редактор півота (`PivotEditorCanvas`), тестер zero-token анімацій, таб кастомних пресетів.
- **API:** `/api/health` (діагностика), `/api/assets*`, `/api/episodes*`, `/api/scenes*`, `/api/beats/:id/sync`, `/api/render-jobs*`, `/api/skills*`, `/api/custom-presets*`, `/api/media/*` (роздача файлів), `/api/projects*`.

## 5. Чому зроблено саме так (і де це розходиться з задумом)
| Рішення в коді | Причина / наслідок |
|---|---|
| Локальний Bun-sidecar + SQLite, без хмарних сервісів | Zero-token/офлайн-орієнтованість, Tauri-десктоп; наслідок — «шовк» можливостей залежить від встановлених тулів |
| Ланцюжок фолбеків TTS/Whisper/Rhubarb | Конвеєр має працювати без важких залежностей; наслідок — якість ліпсинку/голосу нижча, ніж у цільових двигунах |
| Кеш за `character+emotion+text` | Детермінізм і миттєвий повтор; наслідок — зміна провайдера/голосу не інвалідує кеш (provider не в хеші) |
| Специфікація ARCHITECTURE/DESIGN описує HyperFrames-композицію | Реалізація HyperFrames звелася до ASS-генератора, тому в MP4 немає 2D-сцени; прев'ю (GSAP) і рендер (drawbox) — два різні «світи» |
| Компактний DSL з аліасами | Підготовка до LLM-генерації сцен і ручного імпорту; LLM-викликів у коді немає, скіли не підключені |
| `resolveTimeline` на спільному масиві реплік | Спрощення рендера під один таймлайн; наслідок — сцени втрачають власні фон/каст/камеру й можуть конфліктувати за id |
| Хардкод `ep_14_toaster` у `useEpisodeStudio` | Швидкий старт з демо-епізодом; наслідок — студія не відкриває довільний проєкт/епізод без правок коду |
| Студійні персонажі `kai/mira/unit7` у `sample.ts` | Демо-контент; наслідок — уся логіка «хто говорить» (голос, картка спікера, цикл у BeatCard) знає лише їх |
