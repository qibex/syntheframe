# E2E-тест створення серії (2026-12-20)

## Середовище
- Bun 1.4.5, Linux; FFmpeg/ffprobe присутні, VAAPI `/dev/dri/renderD128` доступний; `espeak-ng` присутній.
- Відсутні `edge-tts`, `piper`, `whisper-cli`, `rhubarb` → активні фолбеки:
  `TTS=espeak-ng · Whisper=fallback:pcm-word-aligner · Rhubarb=fallback:uk-phonetic-pcm · FFmpeg=ffmpeg+vaapi`.
- Sidecar запущено ізольовано (не чіпаючи `apps/sidecar/data`):
  ```
  SYNTHEFRAME_PORT=4399 \
  SYNTHEFRAME_DB_PATH=/tmp/sf-report/sf.sqlite \
  SYNTHEFRAME_ASSETS_DIR=/tmp/sf-report/assets \
  SYNTHEFRAME_RENDERS_DIR=/tmp/sf-report/renders \
  SYNTHEFRAME_CACHE_DIR=/tmp/sf-report/cache \
  setsid bun apps/sidecar/src/index.ts </dev/null >/tmp/sf-report/sidecar.log 2>&1 &
  ```
  (Запуск у foreground/звичайним `&` у цьому інструменті призводить до зависання shell-сесії.)

## Кроки й результати
| # | Дія | Результат |
|---|---|---|
| 1 | `GET /api/health` | `ok:true`; таблиці: asset_tombstones, assets, custom_presets, episodes, projects, render_jobs, skills, tts_cache; counts: projects 1, episodes 2, assets 10, custom_presets 2, render_jobs 1; RAM 54 MB |
| 2 | `GET /api/assets` | 4 персонажі: `kai`, `mira`, `unit7` (валідні), **`pip` — `validation=false`**; 3 фони; 3 SFX; 2 пресети. Фони/SFX мають `file_path` типу `assets/...` без реального файлу/URL |
| 3 | `GET /api/skills` | 4 засідані скіли: `skill_disney_12`, `skill_lipsync_uk`, `skill_comedy_pacing`, `skill_cam_9x16` |
| 4 | `POST /api/assets/characters` (multipart) + `PUT /api/assets/characters/e2e_char` + `DELETE` | Створення/оновлення/видалення працює; створений персонаж без `eyes`/`mouth` отримав `validation=false` — логіка валідації коректна |
| 5 | Редагування персонажа (оновлений `rig.json` зі збереженням шарів і новою мімікою) | Працює; деталі ризиків — у `03-problems-and-roadmap.md` |
| 6 | `POST /api/episodes` | Створено `ep_15_mxv9nqme` «E2E — Тестова серія» зі сценою `sc_01` (2 репліки `l1`,`l2`, 2 акти) |
| 7 | `POST /api/scenes` (2-га сцена) | Створено `ep_15_mxv9nqme_s02` «Сцена 02 — Тест E2E»: фон `lab_kitchen_night`, камера `wide`, каст `kai`(left), `mira`(right, flip); 2 репліки (`e2e_l1`,`e2e_l2`) і 4 акти: `cam zoom_in→kai`, `move mira→center walk`, `custom toast_volcano` (fallback `react:shake`), `sfx whoosh` |
| 8 | `POST /api/beats/e2e_l1/sync` (холодний) | 1628.57 мс; `provider: espeak-ng (uk)`; `durationSec: 3.965`; 8 `words`, віземи, `waveform[24]`; `audioUrl: /api/media/cache/a420.../audio.wav` |
| 9 | Повторний sync тієї ж репліки | З кешу, ~0.28 мс |
| 10 | Синк решти реплік | Усі 4 репліки мають WAV + таймінги (2 нові файли в кеші + 2 повторно використані/схожі) |
| 11 | `POST /api/render-jobs` | `job_mxv9o6c6_p7a1`, `status=queued`; черга concurrency=1 |
| 12 | Очікування завершення | `completed` за ~23 с; кроки TTS→Whisper→Rhubarb→HyperFrames→FFmpeg; вихід `/tmp/sf-report/renders/ep_15_mxv9nqme_job_mxv9o6c6_p7a1.mp4` |
| 13 | `ffprobe` результату | відео H.264 1080×1920 24/1; аудіо AAC stereo 96 кГц; тривалість 18.083333 с; розмір 1 016 520 байт; бітрейт 449 704 біт/с |
| 14 | Аналіз гучності | інтеграл −14.0 LUFS, true peak −1.3 dBFS (відповідає цілі −14 LUFS / −1.5 dBTP з допуском) |
| 15 | Витяг кадру (`frame1.png`) | Видно лише темний фон, великий статичний прямокутник-плейсхолдер із рамкою, менший прямокутник, HUD-заголовок, картку спікера та караоке-субтитри. **Рига, фонів, анімацій камери/руху/емоцій немає** |
| 16 | CRUD скілів, custom-presets | Створення/оновлення/видалення відповідають `ok:true`; дані зберігаються |
| 17 | `bun run typecheck` | ✅ (dsl, sidecar, desktop) |
| 18 | `bun run test` | ✅ 28 pass, 11 файлів (dsl 4, sidecar 7) |

## Спостереження по даних
- Скрипт озвучки `e2e_l1` «Це тестова серія, і вона вже в лабораторії.» → 8 слів, останнє слово закінчується на 3.581 с при тривалості 3.965 с — вирівнювання правдоподібне.
- Другий епізод у БД (counts episodes=2) — залишок попереднього тесту; видалення епізоду через API відсутнє.
- Загальний таймлайн 18.08 с при 4 репліках (~4 с кожна) + міжрепліковий інтервал 0.2 с — узгоджується з `resolveTimeline`.
- `provider` у `tts_cache` для холодного запису — `espeak-ng`; у таблиці збережено реальний рушій.

## Висновок
Шлях «персонаж → сцена → репліки/акти → синк звуку → черга → MP4» проходить від початку до кінця без помилок і дає валідний файл із коректною озвучкою, субтитрами та гучністю. Зміст відеоряду — заглушка; 2D-анімація існує лише в UI-прев'ю. Функціональність «серії з кількох сцен» формально проходить, але рендерер не враховує сцени як окремі візуальні одиниці.
