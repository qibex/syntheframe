#!/usr/bin/env python3
"""
Автоматична генерація rig.json із суглобовою ієрархією та авто-розрахунком півотів
за alpha bounding-box усіх шарів у workspace/assets/characters/<id>.

Використання:
  python3 scripts/auto_rig_character.py workspace/assets/characters/ray --name "Рей" --voice uk-UA-OstapNeural
  python3 scripts/auto_rig_character.py workspace/assets/characters/spark --name "Спарк" --archetype robot --voice gemini:Puck --register
"""

import argparse
import json
import urllib.request
from pathlib import Path
from PIL import Image

EMOTIONS = ["calm", "idle", "tired", "joy", "angry", "smug", "shock", "manic", "eye_roll"]
VISEMES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"]
FULL_BOX = {"x": 0, "y": 0, "width": 200, "height": 300}

# Опис суглобових шарів: (layer_id, relative_file, label_uk, parent, zIndex, pivot_anchor, spring)
JOINT_SPECS = [
    ("hair_back", "head/hair_back", "Волосся позаду (Spring)", "head_base", 5, "top_center", {"lagSec": 0.1, "damping": 0.72, "maxAngle": 12}),
    ("tail_base", "tail_base", "Основа хвоста (Spring)", "torso", 6, "top_right", {"lagSec": 0.05, "damping": 0.65, "maxAngle": 14}),
    ("tail_mid", "tail_mid", "Середина хвоста (Spring)", "tail_base", 6, "top_right", {"lagSec": 0.09, "damping": 0.62, "maxAngle": 18}),
    ("tail_tip", "tail_tip", "Кінчик хвоста (Spring)", "tail_mid", 6, "top_right", {"lagSec": 0.13, "damping": 0.58, "maxAngle": 24}),
    ("tail", "tail", "Хвіст (Spring)", "torso", 6, "top_right", {"lagSec": 0.06, "damping": 0.65, "maxAngle": 22}),
    ("leg_left_upper", "leg_left_upper", "Ліве стегно", "torso", 6, "top_center", None),
    ("leg_left_lower", "leg_left_lower", "Ліва гомілка (коліно)", "leg_left_upper", 6, "top_center", None),
    ("foot_left", "foot_left", "Ліва стопа", "leg_left_lower", 6, "top_center", None),
    ("leg_right_upper", "leg_right_upper", "Праве стегно", "torso", 7, "top_center", None),
    ("leg_right_lower", "leg_right_lower", "Права гомілка (коліно)", "leg_right_upper", 7, "top_center", None),
    ("foot_right", "foot_right", "Права стопа", "leg_right_lower", 7, "top_center", None),
    ("clavicle_left", "clavicle_left", "Ліва ключиця", "torso", 8, "top_right", None),
    ("arm_left_upper", "arm_left_upper", "Ліве плече", "torso", 8, "arm_left_root", None),
    ("arm_left_lower", "arm_left_lower", "Ліве передпліччя (лікоть)", "arm_left_upper", 8, "arm_left_joint", None),
    ("hand_left", "hand_left", "Ліва кисть", "arm_left_lower", 8, "arm_left_joint", None),
    ("fingers_left", "fingers_left", "Пальці лівої руки", "hand_left", 8, "arm_left_joint", None),
    ("torso", "torso_core", "Торс (основа скелету)", None, 10, "bottom_center", None),
    ("neck", "neck", "Шия", "torso", 11, "bottom_center", None),
    ("head_base", "head/head_base", "Голова (шия + міміка)", "torso", 12, "bottom_center", {"lagSec": 0.07, "damping": 0.7, "maxAngle": 12}),
    ("jaw", "head/jaw", "Нижня щелепа (морфінг)", "head_base", 13, "top_center", None),
    ("hair_front", "head/hair_front", "Чубчик спереду (Spring)", "head_base", 20, "top_center", {"lagSec": 0.08, "damping": 0.68, "maxAngle": 14}),
    ("clavicle_right", "clavicle_right", "Права ключиця", "torso", 20, "top_left", None),
    ("arm_right_upper", "arm_right_upper", "Праве плече", "torso", 21, "arm_right_root", None),
    ("arm_right_lower", "arm_right_lower", "Праве передпліччя (лікоть)", "arm_right_upper", 21, "arm_right_joint", None),
    ("hand_right", "hand_right", "Права кисть", "arm_right_lower", 22, "arm_right_joint", None),
    ("fingers_right", "fingers_right", "Пальці правої руки", "hand_right", 22, "arm_right_joint", None),
]


def find_asset(char_dir: Path, rel_stem: str) -> Path | None:
    for ext in (".png", ".webp", ".svg"):
        p = char_dir / f"{rel_stem}{ext}"
        if p.exists():
            return p
    return None


def compute_pivot_200x300(path: Path, anchor: str) -> dict[str, int]:
    if path.suffix.lower() not in {".png", ".webp"}:
        return {"x": 100, "y": 150}
    with Image.open(path) as img:
        w, h = img.size
        bbox = img.convert("RGBA").getbbox()
        if not bbox or w == 0 or h == 0:
            return {"x": 100, "y": 150}
        x0, y0, x1, y1 = bbox
        bw, bh = (x1 - x0), (y1 - y0)
        cx = (x0 + x1) / 2.0
        cy = (y0 + y1) / 2.0
        is_horizontal = bw > bh * 1.05
        if anchor == "top_center":
            px, py = cx, y0 + bh * 0.10
        elif anchor == "bottom_center":
            px, py = cx, y1 - bh * 0.06
        elif anchor == "arm_left_root":
            px, py = (x1 - bw * 0.12, cy) if is_horizontal else (x1 - bw * 0.22, y0 + bh * 0.12)
        elif anchor == "arm_right_root":
            px, py = (x0 + bw * 0.12, cy) if is_horizontal else (x0 + bw * 0.22, y0 + bh * 0.12)
        elif anchor == "arm_left_joint":
            px, py = (x1 - bw * 0.12, cy) if is_horizontal else (cx, y0 + bh * 0.10)
        elif anchor == "arm_right_joint":
            px, py = (x0 + bw * 0.12, cy) if is_horizontal else (cx, y0 + bh * 0.10)
        elif anchor == "top_right":
            px, py = x1 - bw * 0.16, y0 + bh * 0.16
        elif anchor == "top_left":
            px, py = x0 + bw * 0.16, y0 + bh * 0.16
        else:
            px, py = cx, cy
        return {
            "x": int(round(px * 200.0 / w)),
            "y": int(round(py * 300.0 / h)),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="Авто-генерація суглобового rig.json з півотами.")
    parser.add_argument("char_dir", type=Path, help="Папка персонажа (workspace/assets/characters/<id>)")
    parser.add_argument("--name", type=str, default=None, help="Українське ім'я персонажа")
    parser.add_argument("--archetype", choices=["human", "robot"], default="human")
    parser.add_argument("--voice", type=str, default="uk-UA-OstapNeural")
    parser.add_argument("--primary", type=str, default="#00B8D4")
    parser.add_argument("--accent", type=str, default="#FF3B5C")
    parser.add_argument("--squash", type=float, default=0.14)
    parser.add_argument("--skew", type=float, default=9.0)
    parser.add_argument("--jaw-morph", type=float, default=0.09)
    parser.add_argument("--wave-turbulence", type=float, default=0.0)
    parser.add_argument("--register", action="store_true", help="Одразу зареєструвати в sidecar (127.0.0.1:4317)")
    args = parser.parse_args()

    char_dir = args.char_dir.resolve()
    char_id = char_dir.name
    media_base = f"/api/media/assets/characters/{char_id}"

    layers = []
    present_ids: set[str] = set()
    detected_format = "png"

    for lid, stem, label, parent, z, anchor, spring in JOINT_SPECS:
        # Якщо є 3-сегментний хвіст (tail_base), пропускаємо цільний tail
        if lid == "tail" and "tail_base" in present_ids:
            continue
        p = find_asset(char_dir, stem)
        if not p and lid == "torso":
            p = find_asset(char_dir, "torso")
        if not p:
            continue
        rel = p.relative_to(char_dir).as_posix()
        kind = "svg" if p.suffix.lower() == ".svg" else "png"
        if kind == "svg":
            detected_format = "svg"
        layer_obj = {
            "id": lid,
            "labelUk": label,
            "kind": kind,
            "parent": parent,
            "zIndex": z,
            "pivot": compute_pivot_200x300(p, anchor),
            "offset": {"x": 0, "y": 0},
            "src": f"{media_base}/{rel}",
            "place": FULL_BOX,
            "visible": True,
        }
        if spring:
            layer_obj["spring"] = spring
        layers.append(layer_obj)
        present_ids.add(lid)

    # Fix parent links if intermediate joint wasn't provided
    for l in layers:
        if l["parent"] is not None and l["parent"] not in present_ids:
            l["parent"] = "torso" if "torso" in present_ids else None

    eyes_by_emotion = {}
    for emo in EMOTIONS:
        p = find_asset(char_dir, f"head/eyes/eyes_{emo}")
        if p:
            eyes_by_emotion[emo] = f"{media_base}/{p.relative_to(char_dir).as_posix()}"

    blink_p = find_asset(char_dir, "head/eyes/eyes_blink")
    blink_src = f"{media_base}/{blink_p.relative_to(char_dir).as_posix()}" if blink_p else None

    brows_by_emotion = {}
    for emo in EMOTIONS:
        p = find_asset(char_dir, f"head/brows/brows_{emo}")
        if p:
            brows_by_emotion[emo] = f"{media_base}/{p.relative_to(char_dir).as_posix()}"

    mouth_by_viseme = {}
    for v in VISEMES:
        p = find_asset(char_dir, f"head/mouth/mouth_{v}")
        if p:
            mouth_by_viseme[v] = f"{media_base}/{p.relative_to(char_dir).as_posix()}"

    fx_by_key = {}
    fx_dir = char_dir / "head" / "fx"
    if fx_dir.exists():
        for fp in sorted(fx_dir.iterdir()):
            if fp.suffix.lower() in {".png", ".webp", ".svg"} and fp.name.startswith("fx_"):
                key = fp.stem[3:]
                fx_by_key[key] = f"{media_base}/{fp.relative_to(char_dir).as_posix()}"

    # Add logical mimicry layers for inspector visibility
    head_parent = "head_base" if "head_base" in present_ids else ("torso" if "torso" in present_ids else None)
    if eyes_by_emotion:
        first_eye = find_asset(char_dir, "head/eyes/eyes_idle") or find_asset(char_dir, "head/eyes/eyes_calm")
        layers.append({
            "id": "eyes",
            "labelUk": "Очі (9 емоцій + blink)",
            "kind": detected_format,
            "parent": head_parent,
            "zIndex": 14,
            "pivot": compute_pivot_200x300(first_eye, "center") if first_eye else {"x": 100, "y": 80},
            "offset": {"x": 0, "y": 0},
            "src": eyes_by_emotion.get("idle") or next(iter(eyes_by_emotion.values())),
            "place": FULL_BOX,
            "visible": True,
        })
    if mouth_by_viseme:
        first_mouth = find_asset(char_dir, "head/mouth/mouth_X")
        layers.append({
            "id": "mouth",
            "labelUk": "Рот (9 візем Rhubarb A–X)",
            "kind": detected_format,
            "parent": head_parent,
            "zIndex": 15,
            "pivot": compute_pivot_200x300(first_mouth, "center") if first_mouth else {"x": 100, "y": 110},
            "offset": {"x": 0, "y": 0},
            "src": mouth_by_viseme.get("X") or next(iter(mouth_by_viseme.values())),
            "place": FULL_BOX,
            "visible": True,
        })

    rig = {
        "version": 1,
        "id": char_id,
        "nameUk": args.name or char_id.capitalize(),
        "fileName": "rig.json",
        "format": detected_format,
        "archetype": args.archetype,
        "ttsVoice": args.voice,
        "viewBox": {"width": 200, "height": 300},
        "palette": {
            "primary": args.primary,
            "secondary": "#1E2022",
            "skin": "#D9B9A3",
            "accent": args.accent,
            "hair": "#1E1A18",
        },
        "layers": layers,
        "mouthVisemes": [v for v in VISEMES if v in mouth_by_viseme],
        "hasEyesBlink": bool(blink_src),
        "deform": {
            "enabled": True,
            "squashStrength": args.squash,
            "motionSkewMax": args.skew,
            "jawMorphStrength": args.jaw_morph,
            "waveTurbulence": args.wave_turbulence,
        },
        "mimicry": {
            "proceduralFallback": False,
            "placement": {
                "head": {"mode": "full_canvas"},
                "brows": {"mode": "full_canvas"},
                "eyes": {"mode": "full_canvas"},
                "mouth": {"mode": "full_canvas"},
                "fx": {"mode": "full_canvas"},
            },
            "eyesByEmotion": eyes_by_emotion,
            "browsByEmotion": brows_by_emotion,
            "blinkSrc": blink_src,
            "cheeksByEmotion": {},
            "mouthByViseme": mouth_by_viseme,
            "fxByKey": fx_by_key,
        },
    }

    rig_path = char_dir / "rig.json"
    rig_path.write_text(json.dumps(rig, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Згенеровано {rig_path} ({len(layers)} шарів, {len(eyes_by_emotion)} емоцій очей, {len(mouth_by_viseme)} візем, {len(fx_by_key)} FX)")

    if args.register:
        req = urllib.request.Request(
            f"http://127.0.0.1:4317/api/assets/characters/{char_id}/rig",
            data=json.dumps({"rig": rig}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="PUT",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            print(f"[OK] Зареєстровано в sidecar: HTTP {resp.status}")


if __name__ == "__main__":
    main()
