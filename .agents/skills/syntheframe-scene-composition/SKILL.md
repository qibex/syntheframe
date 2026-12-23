---
name: syntheframe-scene-composition
description: >-
  Read first when creating, editing, directing, or troubleshooting any 2D cartoon
  scene or multi-scene 9:16 episode in SyntheFrame. Enforces rule-of-thirds framing,
  eye-level camera bounds, atmosphere/lighting/foreground composition, real 9:16
  backgrounds, eyeline matching, and frame-level visual verification.
---

# SyntheFrame 9:16 Scene Composition & Episode Direction

Use this skill whenever generating, importing, editing, or rendering 2D animated episodes in SyntheFrame so the final `1080×1920` MP4 matches the studio's adult **Neon Dark-2D** aesthetic (bold ink outlines, structured cel-shading, `#0A0A0C` / `#1E2022` / `#3A3E3B` with `#00B8D4` & `#FF3B5C` rim lights).

---

## 1. The 5 Non-Negotiable Visual Laws of 9:16 Scenes

1. **Bold Character Framing (`framing: "medium"` default)**:
   - Characters must NEVER appear as tiny dolls drowning at the bottom of an empty frame.
   - Use `"framing": "medium"` for ~80% of dialogue scenes (waist/thigh-up 3/4 shot, eye-line at `35–42%` from top, two characters shoulder-to-shoulder across `left` and `right`).
   - Switch to `"wide"` only for full-body physical action/entrances, and `"closeup"` for high-impact punchlines or quiet emotional turns.
2. **Real High-Detail 9:16 Backgrounds (`bg`)**:
   - Every `scene.bg` MUST resolve to an existing background in SQLite `assets` (`kind = 'background'`) and `workspace/assets/backgrounds/`:
     - `"lab_workbench"` — late-night coder room with dual glowing cyan monitors & rainy window (`lab_workbench_night.jpg`)
     - `"lab_kitchen_night"` — dark-neon hacker kitchen with espresso machine & cyan LEDs (`lab_kitchen_night.webp`)
     - `"rainy_balcony"` / `"rooftop_dawn"` — rainy neon cyberpunk apartment balcony (`rainy_balcony_night.webp`)
   - Never ship an episode whose `bg` is missing from `assets`.
3. **Eyeline Match & Floating Mascots (`cast`)**:
   - `slot: "left"` character MUST have `face: "right"` (`flip: false`); `slot: "right"` character MUST have `face: "left"` (`flip: true`).
   - Compact/floating characters (`spark`) hover in the upper-right quadrant at monitor/shoulder height (`autoLift` or explicit `y: -10..25`, `scale: 0.85..1.15`), never standing flat on the floor below human knees.
4. **Atmospheric Integration (`atmosphere`, `lighting`, `foreground`)**:
   - Pair every scene with matching depth & light layers so characters blend into the painted room:
     - `lab_workbench` → `atmosphere: "screen_glow"`, `lighting: "cyan_rim"`, `foreground: "desk_monitors"`
     - `lab_kitchen_night` → `atmosphere: "neon_dust"`, `lighting: "cyan_rim"` (or `"crimson_alert"` during chaos), `foreground: "kitchen_counter"`
     - `rainy_balcony` / `rooftop_dawn` → `atmosphere: "rain"`, `lighting: "noir_split"`, `foreground: "balcony_railing"`
5. **Clamped Eye-Level Camera & Safe Subtitle Band**:
   - Camera zooms stay within `1.0 .. 1.45` (never `< 1.0`, never `> 1.5`) and pan strictly within `(scale - 1) * stageSize * 0.5` so zero black bars ever appear and faces never sink into the bottom `12%` subtitle band.

---

## 2. Standard 3-Scene Episode Structure (35–65s)

- **Scene 1 — Hook (0–15s, `framing: "medium"`)**: First line <= 8 words establishes immediate 3 AM conflict or absurd invention.
- **Scene 2 — Escalation (15–38s, new location or `wide`/`medium` + `crimson_alert`)**: Physical action (`move`, `throw`, `react`, `sfx`, `custom` or `cutaway`), emotion shifts every 1–2 lines.
- **Scene 3 — Resolution & Button Punchline (38–55s, e.g. `rainy_balcony` with `rain` + `noir_split`)**: Atmospheric breather (`calm`/`smug`) ending on a sharp final 2-second joke.

---

## 3. Mandatory Verification Loop Before Finishing Any Episode

1. **Audit rigs & composition**:
   ```bash
   python3 scripts/audit_rig_assets.py
   bun run scripts/audit_scene_composition.ts
   ```
2. **Rebuild `/render-stage` bundle** whenever stage/rig/animation code changed:
   ```bash
   bun run build
   ```
3. **Sync beat audio & Rhubarb visemes** (`POST /api/beats/:id/sync`) so `words` and `visemes` (`A–H, X`) drive real lip-sync and word-level subtitles.
4. **Visually inspect rendered frames**: extract at least 3 frames from the rendered MP4 (`ffmpeg -i out.mp4 -vf "fps=1/10" ...`) and inspect them to confirm:
   - Real 9:16 painted background is visible (no empty gradient fallback, no black bars).
   - Characters' eyes sit in the upper-middle third (`30–46%` from top), filling the vertical frame naturally.
   - Subtitles sit cleanly in the lower band without touching faces.
