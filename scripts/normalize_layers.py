#!/usr/bin/env python3
"""
Приводить усі PNG/WebP шари персонажа до єдиного полотна (400x600 або 800x1200)
і генерує rig.json у форматі CharacterRigSchema для SyntheFrame.

Використання:
  python normalize_layers.py ./raw_kai ./workspace/assets/characters/kai --scale 4 --format webp
"""

import argparse
import json
from pathlib import Path
from PIL import Image

BASE_W, BASE_H = 200, 300
SUPPORTED_EXTS = {".png", ".webp"}

EMOTIONS = [
    "calm",
    "idle",
    "tired",
    "joy",
    "angry",
    "smug",
    "shock",
    "manic",
    "eye_roll",
]
VISEMES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"]

SPRING_HAIR_BACK = {
    "stiffness": 170,
    "damping": 12,
    "mass": 1,
    "maxAngle": 16,
    "lagSec": 0.14,
}
SPRING_HAIR_FRONT = {
    "stiffness": 170,
    "damping": 12,
    "mass": 1,
    "maxAngle": 16,
    "lagSec": 0.10,
}

FULL_CANVAS_PLACE = {"x": 0, "y": 0, "width": BASE_W, "height": BASE_H}

BASE_LAYER_SPECS = [
    {
        "id": "legs",
        "candidates": ["legs", "body/legs"],
        "label_uk": "Ноги / Стійка",
        "parent": None,
        "z": 4,
        "pivot": (100, 250),
    },
    {
        "id": "hair_back",
        "candidates": ["head/hair_back", "hair_back"],
        "label_uk": "Волосся позаду",
        "parent": "head_base",
        "z": 5,
        "pivot": (100, 90),
        "spring": SPRING_HAIR_BACK,
    },
    {
        "id": "torso",
        "candidates": ["torso", "body/torso"],
        "label_uk": "Торс",
        "parent": None,
        "z": 10,
        "pivot": (100, 215),
    },
    {
        "id": "arm_left",
        "candidates": ["arm_left", "arm_l", "body/arm_left"],
        "label_uk": "Ліва рука",
        "parent": "torso",
        "z": 8,
        "pivot": (64, 162),
    },
    {
        "id": "arm_right",
        "candidates": ["arm_right", "arm_r", "body/arm_right"],
        "label_uk": "Права рука",
        "parent": "torso",
        "z": 22,
        "pivot": (136, 162),
    },
    {
        "id": "head_base",
        "candidates": ["head/head_base", "head_base"],
        "label_uk": "Голова (база)",
        "parent": "torso",
        "z": 12,
        "pivot": (100, 264),
    },
    {
        "id": "hair_front",
        "candidates": ["head/hair_front", "hair_front"],
        "label_uk": "Волосся спереду",
        "parent": "head_base",
        "z": 20,
        "pivot": (100, 90),
        "spring": SPRING_HAIR_FRONT,
    },
]


def normalize_image(src: Path, dst: Path, target_w: int, target_h: int, fmt: str) -> None:
    with Image.open(src) as img:
        img = img.convert("RGBA")
        w, h = img.size

        if (w, h) == (target_w, target_h):
            out = img
        elif abs((w / h) - (BASE_W / BASE_H)) < 0.01:
            out = img.resize((target_w, target_h), Image.Resampling.LANCZOS)
        else:
            # Якщо співвідношення не 2:3 — вписуємо по центру без спотворення пропорцій
            out = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
            img.thumbnail((target_w, target_h), Image.Resampling.LANCZOS)
            offset = ((target_w - img.width) // 2, (target_h - img.height) // 2)
            out.paste(img, offset, img)
            print(f"[WARN] {src.name}: розмір {w}x{h} не 2:3 — вписано по центру.")

        dst.parent.mkdir(parents=True, exist_ok=True)
        if fmt == "webp":
            out.save(dst.with_suffix(".webp"), "WEBP", lossless=True, quality=100)
        else:
            out.save(dst.with_suffix(".png"), "PNG", optimize=True)


def find_existing(out_dir: Path, rel_no_ext: str, fmt: str) -> str | None:
    exts = []
    preferred = f".{fmt}"
    for ext in (preferred, ".png", ".webp"):
        if ext not in exts:
            exts.append(ext)
    for ext in exts:
        candidate = out_dir / f"{rel_no_ext}{ext}"
        if candidate.is_file():
            return candidate.relative_to(out_dir).as_posix()
    return None


def build_rig_json(char_id: str, out_dir: Path, fmt: str, name_uk: str | None = None) -> dict:
    def media_src(rel_path: str) -> str:
        return f"/api/media/assets/characters/{char_id}/{rel_path}"

    layers = []
    found_layer_ids = set()

    for spec in BASE_LAYER_SPECS:
        src = None
        for rel in spec["candidates"]:
            src = find_existing(out_dir, rel, fmt)
            if src:
                break
        if not src:
            continue

        parent = spec.get("parent")
        if parent and parent not in found_layer_ids and parent != "torso":
            parent = None
        if parent == "torso" and "torso" not in found_layer_ids:
            parent = None

        layer = {
            "id": spec["id"],
            "labelUk": spec["label_uk"],
            "kind": "png",
            "parent": parent,
            "src": media_src(src),
            "place": dict(FULL_CANVAS_PLACE),
            "zIndex": spec["z"],
            "pivot": {"x": spec["pivot"][0], "y": spec["pivot"][1]},
            "offset": {"x": 0, "y": 0},
            "visible": True,
        }
        if spec.get("spring"):
            layer["spring"] = dict(spec["spring"])
        layers.append(layer)
        found_layer_ids.add(spec["id"])

    # Другий прохід: якщо torso з'явився пізніше за дочірні шари, відновлюємо parent
    for layer in layers:
        if layer["id"] in ("arm_left", "arm_right") and layer["parent"] is None and "torso" in found_layer_ids:
            layer["parent"] = "torso"
        if layer["id"] == "head_base" and layer["parent"] is None and "torso" in found_layer_ids:
            layer["parent"] = "torso"
        if layer["id"] in ("hair_back", "hair_front"):
            if "head_base" in found_layer_ids:
                layer["parent"] = "head_base"
            elif "torso" in found_layer_ids:
                layer["parent"] = "torso"
            else:
                layer["parent"] = None

    eyes_by_emotion = {}
    brows_by_emotion = {}
    mouth_by_viseme = {}

    for emotion in EMOTIONS:
        eye_src = find_existing(out_dir, f"head/eyes/eyes_{emotion}", fmt)
        if eye_src:
            eyes_by_emotion[emotion] = media_src(eye_src)
        brow_src = find_existing(out_dir, f"head/brows/brows_{emotion}", fmt)
        if brow_src:
            brows_by_emotion[emotion] = media_src(brow_src)

    for viseme in VISEMES:
        mouth_src = find_existing(out_dir, f"head/mouth/mouth_{viseme}", fmt)
        if mouth_src:
            mouth_by_viseme[viseme] = media_src(mouth_src)

    blink_rel = find_existing(out_dir, "head/eyes/eyes_blink", fmt)
    blink_src = media_src(blink_rel) if blink_rel else None

    fx_by_key = {}
    fx_dir = out_dir / "head" / "fx"
    if fx_dir.is_dir():
        by_key = {}
        for ext in (f".{fmt}", ".png", ".webp"):
            for path in sorted(fx_dir.glob(f"*{ext}")):
                if path.name.startswith("_") or not path.is_file():
                    continue
                key = path.stem
                by_key.setdefault(key, media_src(path.relative_to(out_dir).as_posix()))
        fx_by_key = by_key

    rig = {
        "version": 1,
        "id": char_id,
        "nameUk": (name_uk or char_id).strip() or char_id,
        "fileName": "rig.json",
        "format": "png",
        "archetype": "human",
        "ttsVoice": "uk-UA-OstapNeural",
        "viewBox": {"width": BASE_W, "height": BASE_H},
        "palette": {
            "primary": "#3E90FF",
            "secondary": "#1E293B",
            "skin": "#F4C9A8",
            "accent": "#64D2FF",
            "hair": "#1F2433",
        },
        "layers": layers,
        "mouthVisemes": [v for v in VISEMES if v in mouth_by_viseme],
        "hasEyesBlink": bool(blink_src),
        "mimicry": {
            "eyesByEmotion": eyes_by_emotion,
            "browsByEmotion": brows_by_emotion,
            "mouthByViseme": mouth_by_viseme,
            "fxByKey": fx_by_key,
            "proceduralFallback": True,
            "placement": {
                "head": {"mode": "full_canvas"},
                "brows": {"mode": "full_canvas"},
                "eyes": {"mode": "full_canvas"},
                "mouth": {"mode": "full_canvas"},
                "fx": {"mode": "full_canvas"},
            },
        },
    }
    if blink_src:
        rig["mimicry"]["blinkSrc"] = blink_src
    return rig


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input_dir", type=Path, help="Папка з сирими шарами")
    parser.add_argument("output_dir", type=Path, help="Папка призначення персонажа")
    parser.add_argument("--scale", type=int, choices=[2, 3, 4], default=4, help="Масштаб від 200x300 (4 = 800x1200)")
    parser.add_argument("--format", choices=["png", "webp"], default="webp", help="Вихідний формат")
    parser.add_argument("--id", dest="char_id", help="ID персонажа (дефолт: назва вихідної папки)")
    parser.add_argument("--name", dest="name_uk", help="Ім'я персонажа для nameUk (дефолт: ID)")
    args = parser.parse_args()

    target_w, target_h = BASE_W * args.scale, BASE_H * args.scale
    files = [p for p in args.input_dir.rglob("*") if p.suffix.lower() in SUPPORTED_EXTS]

    if not files:
        print("Не знайдено жодного PNG/WebP файлу.")
        return

    for f in files:
        rel = f.relative_to(args.input_dir)
        normalize_image(f, args.output_dir / rel, target_w, target_h, args.format)

    char_id = args.char_id or args.output_dir.name
    rig_path = args.output_dir / "rig.json"
    rig = build_rig_json(char_id, args.output_dir, args.format, args.name_uk)
    rig_path.write_text(json.dumps(rig, indent=2, ensure_ascii=False))
    print(
        f"[OK] Оброблено {len(files)} файлів ({target_w}x{target_h}, {args.format}). "
        f"Створено {rig_path} (шарів: {len(rig['layers'])}, "
        f"емоцій очей: {len(rig.get('mimicry', {}).get('eyesByEmotion', {}))}, "
        f"візем: {len(rig.get('mimicry', {}).get('mouthByViseme', {}))})"
    )


if __name__ == "__main__":
    main()
