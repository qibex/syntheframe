# AGENTS.md — Правила роботи з репозиторієм SyntheFrame

## Контекст і стек
- Монорепозиторій на **Bun workspaces**: `packages/dsl`, `apps/sidecar`, `apps/desktop`.
- **Цільова машина**: Linux (Fedora), обмеження **8 ГБ RAM**, тому черга рендеру й синтезу TTS суворо однопотокові (`concurrency = 1`).
- **Головний інваріант рендеру**: прев’ю в браузері та фінальний MP4 використовують один і той самий рушій — `HyperFramesStage2D` + GSAP через ізольований роут `/render-stage` і Headless Chromium CDP (`360×640 @ 3x DPR → 1080×1920`), із прямим pipe кадрів у `ffmpeg` без запису проміжних картинок на диск.

## Ключові контракти
1. **Багатосценний таймлайн**: використовуйте `resolveEpisodeTimeline()` і `buildScopedLineKey(scene.id, line.id)` із `@syntheframe/dsl`. Не сплющуйте сцени через `scenes.flatMap` у рендері.
2. **Кеш TTS**: SHA-256 ключ у `tts_cache` обов’язково включає `character | emotion | text | provider | voice` (`computeTtsCacheHash`). Голос береться з `assets.meta_json` (`ttsVoice`) через `resolveCharacterTtsVoice()`.
3. **Єдине джерело правди для персонажів**: читайте `nameUk`, `palette.primary`, `ttsVoice` із SQLite `assets` (`kind = 'character'`, де `meta_json` — це `CharacterRig`), використовуючи `STUDIO_CHARACTERS` / `DEFAULT_CHARACTER_RIGS` лише як фолбек.
4. **Відносні URL у `rig.json`**: перед записом на диск або в SQLite нормалізуйте URL через `normalizeRigRelativeUrls()` (`/api/media/assets/...`), без `http://127.0.0.1:PORT`.
5. **Ізоляція Chromium**: при запуску Chromium завжди передавайте ізольовані `HOME` / `XDG_*` у `tmpDir` і `--user-data-dir`, щоб не торкатися системного профілю.

## Обов’язкова перевірка перед завершенням змін
```bash
bun run build
bun run test
```
При зміні `/render-stage` або `HyperFramesStage2D` обов’язково перезбирайте `apps/desktop/dist` перед запуском sidecar-тестів рендеру.
