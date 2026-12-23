#!/usr/bin/env python3
"""
Валідатор шарів персонажа SyntheFrame: перевірка розмірів, наявності візем/емоцій,
зміщення центрів очей/рота (jitter check) та генерація композитного прев'ю.

Використання:
  python validate_rig_layers.py ./workspace/assets/characters/kai
"""

import argparse
from pathlib import Path
from PIL import Image

VISEMES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"]
EMOTIONS = ["calm", "idle", "tired", "joy", "angry", "smug", "shock", "manic", "eye_roll"]
MAX_SHIFT_PX = 12


def find_layer(base_dir: Path, rel_no_ext: str) -> Path | None:
    for ext in (".webp", ".png"):
        p = base_dir / f"{rel_no_ext}{ext}"
        if p.exists():
            return p
    return None


def get_bbox_center(path: Path) -> tuple[float, float] | None:
    with Image.open(path) as img:
        bbox = img.convert("RGBA").getbbox()
        if not bbox:
            return None
        return ((bbox[0] + bbox[2]) / 2.0, (bbox[1] + bbox[3]) / 2.0)


def check_group_alignment(label: str, base_file: Path | None, files: list[Path]) -> None:
    if not base_file:
        print(f"[MISS] Немає базового файлу для перевірки вирівнювання ({label}).")
        return
    base_center = get_bbox_center(base_file)
    if not base_center:
        print(f"[WARN] Базовий файл {base_file.name} повністю прозорий.")
        return

    for f in files:
        c = get_bbox_center(f)
        if not c:
            print(f"[WARN] {f.name}: порожній (повністю прозорий) шар.")
            continue
        dx, dy = abs(c[0] - base_center[0]), abs(c[1] - base_center[1])
        if dx > MAX_SHIFT_PX or dy > MAX_SHIFT_PX:
            print(f"[JITTER] {f.name}: зміщення відносно {base_file.name} -> dx={dx:.1f}px, dy={dy:.1f}px")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("char_dir", type=Path, help="Папка персонажа (де лежить head/)")
    args = parser.parse_args()

    all_imgs = [p for p in args.char_dir.rglob("*") if p.suffix.lower() in {".png", ".webp"} and not p.name.startswith("_")]
    if not all_imgs:
        print("Не знайдено шарів для перевірки.")
        return

    # 1. Перевірка єдиного розміру полотна
    sizes = {}
    for p in all_imgs:
        with Image.open(p) as im:
            sizes.setdefault(im.size, []).append(p.name)
            if im.mode != "RGBA":
                print(f"[WARN] {p.name}: режим {im.mode} замість RGBA (немає альфа-каналу).")

    if len(sizes) > 1:
        print("[ERROR] Знайдено різні розміри полотна! Усі шари мають бути одного розміру:")
        for sz, names in sizes.items():
            print(f"  - {sz[0]}x{sz[1]}: {len(names)} файлів (напр. {names[:3]})")
    else:
        sz = next(iter(sizes))
        print(f"[OK] Усі {len(all_imgs)} шарів мають єдиний розмір {sz[0]}x{sz[1]}.")

    # 2. Перевірка обов'язкових шарів
    required = ["head/head_base", "head/eyes/eyes_blink"] + [f"head/mouth/mouth_{v}" for v in VISEMES]
    missing = [r for r in required if not find_layer(args.char_dir, r)]
    if missing:
        print(f"[MISS] Бракує обов'язкових шарів ({len(missing)}): {', '.join(missing)}")
    else:
        print("[OK] Усі обов'язкові базові шари та 9 візем (A-H, X) на місці.")

    # 3. Перевірка вирівнювання очей і рота
    eye_files = [f for e in EMOTIONS + ["blink"] if (f := find_layer(args.char_dir, f"head/eyes/eyes_{e}"))]
    mouth_files = [f for v in VISEMES if (f := find_layer(args.char_dir, f"head/mouth/mouth_{v}"))]
    check_group_alignment("eyes", find_layer(args.char_dir, "head/eyes/eyes_idle"), eye_files)
    check_group_alignment("mouth", find_layer(args.char_dir, "head/mouth/mouth_X"), mouth_files)

    # 4. Композитне прев'ю для візуальної перевірки
    stack_order = [
        "head/hair_back",
        "head/head_base",
        "head/eyes/eyes_idle",
        "head/mouth/mouth_X",
        "head/brows/brows_idle",
        "head/hair_front",
    ]
    canvas = None
    for rel in stack_order:
        p = find_layer(args.char_dir, rel)
        if not p:
            continue
        with Image.open(p) as layer:
            layer = layer.convert("RGBA")
            canvas = layer.copy() if canvas is None else Image.alpha_composite(canvas, layer)

    if canvas:
        preview_path = args.char_dir / "_preview_check.png"
        canvas.save(preview_path, "PNG")
        print(f"[OK] Збережено тестовий композит: {preview_path}")


if __name__ == "__main__":
    main()
