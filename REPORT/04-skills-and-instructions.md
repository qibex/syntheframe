# Скіли, інструкції, скрипти й домовленості

## 1. Скіли рівня репозиторію (opencode)
- `.skills.json`: встановлено `ponytail` (v1.0.2, платформа opencode, 2026-12-19).
- `.opencode/skills/ponytail/SKILL.md`: скіл «лінивий сеньйор» — мінімальна повна зміна; рівні `lite`, `full` (типово), `ultra`; у відповіді 1–2 рядки про пропущене й ризики. Активується словами «ponytail»/«be lazy»/«simplest solution»/«yagni», вимикається «stop ponytail»/«normal mode».
- Інших скілів, `AGENTS.md`, `CLAUDE.md`, `opencode.json` у репозиторії немає.

## 2. Скіли рівня застосунку (фіча SyntheFrame)
- Таблиця `skills` (`id`, назва, опис, `instructions_md` тощо), CRUD через `/api/skills` (GET/POST/PUT/DELETE), екран `SkillsScreen` у секції «Скіли».
- Засідані 4 скіли: `skill_disney_12` (анімаційні принципи), `skill_lipsync_uk` (український ліпсинг), `skill_comedy_pacing` (комедійний ритм), `skill_cam_9x16` (камера вертикального формату).
- **Статус:** працюють як бібліотека текстових інструкцій; жоден сервіс/конвеєр їх не читає, LLM-викликів у коді немає. Тобто це заготовка під майбутню генерацію.

## 3. Python-скрипти підготовки персонажів (`scripts/`)
- `normalize_layers.py` — приводить PNG/WebP-шари до єдиного полотна (база 200×300, масштаб до 400×600 або 800×1200), генерує `rig.json` за `CharacterRigSchema`: нормалізує шари, емоції (`calm/idle/tired/joy/angry/smug/shock/manic/eye_roll`), віземи (`A–H,X`), пружини волосся/антен, пози.
  Приклад: `python normalize_layers.py ./raw_kai ./workspace/assets/characters/kai --scale 4 --format webp`
- `validate_rig_layers.py` — перевіряє наявність візем/емоцій, розміри, зсув центрів очей/рота (jitter ≤ 12 px), будує композитне прев'ю.
  Приклад: `python validate_rig_layers.py ./workspace/assets/characters/kai`
- Залежність: Pillow (файлу `requirements.txt` немає).

## 4. Документація проєкту
- `ARCHITECTURE.md` — цільова архітектура (DSL, HyperFrames-композиція, TTS/Whisper/Rhubarb, рендер). Важливо: частина розділів (анімація в рендері, мультипроєктність) випереджає реалізацію.
- `DESIGN.md` — дизайн-система й UX.
- `REPORT/` — цей звіт (актуальний стан, E2E, проблеми, план).

## 5. Команди та робочий процес
Корінь (`package.json`, Bun workspaces):
- `bun run dev:sidecar` — sidecar з автоперезапуском (`bun --watch apps/sidecar/src/index.ts`).
- `bun run dev:desktop` — Vite dev-сервер.
- `bun run tauri` — десктоп-шел Tauri.
- `bun run typecheck` — tsc для dsl, sidecar, desktop.
- `bun run test` — `bun test packages/dsl/tests apps/sidecar/tests` (28 тестів, 11 файлів).
- `bun run build` — typecheck dsl+sidecar і `vite build` desktop.

Змінні оточення sidecar: `SYNTHEFRAME_HOST`, `SYNTHEFRAME_PORT` (типово 4317), `SYNTHEFRAME_DB_PATH`, `SYNTHEFRAME_ASSETS_DIR`, `SYNTHEFRAME_RENDERS_DIR`, `SYNTHEFRAME_CACHE_DIR`.
Залежні зовнішні тули (визначаються автоматично, `/api/health` → `renderCapabilities`): `edge-tts`, `piper` (+модель), `espeak-ng`, `whisper-cli` (+модель), `rhubarb`, `ffmpeg`/`ffprobe`, VAAPI-пристрій. Якщо чогось немає — працює фолбек.

## 6. Особливості середовища (враховувати в подальшій роботі)
- Ізольований тестовий sidecar: порт **4399** і теки `/tmp/sf-report/*`, щоб не псувати `apps/sidecar/data`. Сервер лишався запущеним у фоні (PID 151082).
- У цьому інструменті запуск довгограючого сервера у foreground або звичайним `&` призводить до зависання shell-сесії; надійно працює `setsid <cmd> </dev/null >log 2>&1 & disown`.
- Тести не вимагають зовнішніх тулів — перевіряють фолбек-шляхи.

## 7. Домовленості для майбутніх змін
1. Не додавати коментарі в код без прохання; тримати стиль наявних файлів (українські повідомлення/лейбли, Tailwind-класи, `type`-імпорти).
2. Будь-яка зміна контракту DSL/рига — через Zod-схеми в `packages/dsl` + тести в `packages/dsl/tests`.
3. Sidecar-зміни супроводжувати тестами в `apps/sidecar/tests` (ізольована тимчасова БД, як у наявних).
4. Перед завершенням задачі проганяти `bun run typecheck` і `bun run test`.
5. Фінальний рендер і прев'ю мають лишатися узгодженими: змінювати їх разом.
