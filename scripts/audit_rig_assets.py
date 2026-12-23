#!/usr/bin/env python3
"""
Комплексний аудит усіх персонажів у workspace/assets/characters/*:
- Перевіряє rig.json (відносні URL, відсутність localhost, наявність усіх 9 візем і eyes_blink)
- Перевіряє існування кожного файлу шару на диску
- Перевіряє єдиний розмір RGBA-полотна та jitter очей/рота (<= 12 px)

Використання:
  python3 scripts/audit_rig_assets.py
"""

import json
import sys
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
CHARS_DIR = REPO_ROOT / "workspace" / "assets" / "characters"
VISEMES = ["A", "B", "C", "D", "E", "F", "G", "H", "X"]
MAX_JITTER = 12.0


def bbox_center(p: Path) -> tuple[float, float] | None:
    with Image.open(p) as im:
        bb = im.convert("RGBA").getbbox()
        if not bb:
            return None
        return ((bb[0] + bb[2]) / 2.0, (bb[1] + bb[3]) / 2.0)


def audit_character(char_dir: Path) -> list[str]:
    issues: list[str] = []
    rig_path = char_dir / "rig.json"
    if not rig_path.exists():
        return ["відсутній rig.json"]

    rig = json.loads(rig_path.read_text(encoding="utf-8"))
    urls: list[str] = []
    for l in rig.get("layers", []):
        if l.get("src"):
            urls.append(l["src"])
        piv = l.get("pivot") or {}
        px, py = piv.get("x", -1), piv.get("y", -1)
        if not (0 < px < 200 and 0 < py < 300):
            issues.append(f"некоректний півот {l.get('id')}: ({px}, {py})")
    mim = rig.get("mimicry") or {}
    if mim.get("blinkSrc"):
        urls.append(mim["blinkSrc"])
    for key in ("eyesByEmotion", "browsByEmotion", "mouthByViseme", "fxByKey"):
        for u in (mim.get(key) or {}).values():
            urls.append(u)

    prefix = f"/api/media/assets/characters/{char_dir.name}/"
    raster_sizes: set[tuple[int, int]] = set()
    for u in set(urls):
        if u.startswith("http://") or u.startswith("https://"):
            issues.append(f"абсолютний URL: {u}")
            continue
        if not u.startswith(prefix):
            issues.append(f"некоректний префікс URL: {u}")
            continue
        rel = u[len(prefix):]
        fp = char_dir / rel
        if not fp.exists():
            issues.append(f"файл не знайдено: {rel}")
        elif fp.suffix.lower() in {".png", ".webp"}:
            with Image.open(fp) as im:
                raster_sizes.add(im.size)

    if len(raster_sizes) > 1:
        issues.append(f"різні розміри полотна: {sorted(raster_sizes)}")

    missing_v = [v for v in VISEMES if v not in (mim.get("mouthByViseme") or {})]
    if missing_v:
        issues.append(f"бракує візем: {','.join(missing_v)}")
    if not mim.get("blinkSrc"):
        issues.append("бракує blinkSrc")

    # Jitter check for eyes & mouth
    for group_name, base_rel, map_key in [
        ("eyes", "head/eyes/eyes_idle.png", "eyesByEmotion"),
        ("mouth", "head/mouth/mouth_X.png", "mouthByViseme"),
    ]:
        base_p = char_dir / base_rel
        if not base_p.exists():
            continue
        bc = bbox_center(base_p)
        if not bc:
            continue
        for k, u in (mim.get(map_key) or {}).items():
            if not u.startswith(prefix):
                continue
            p = char_dir / u[len(prefix):]
            if not p.exists() or p.suffix.lower() not in {".png", ".webp"}:
                continue
            c = bbox_center(p)
            if c and (abs(c[0] - bc[0]) > MAX_JITTER or abs(c[1] - bc[1]) > MAX_JITTER):
                issues.append(f"jitter {group_name}[{k}]: dx={abs(c[0]-bc[0]):.1f}, dy={abs(c[1]-bc[1]):.1f}")

    return issues


def main() -> None:
    if not CHARS_DIR.exists():
        print("Немає папки workspace/assets/characters")
        sys.exit(1)

    failed = 0
    for d in sorted(p for p in CHARS_DIR.iterdir() if p.is_dir()):
        issues = audit_character(d)
        if issues:
            failed += 1
            print(f"[FAIL] {d.name}: " + "; ".join(issues))
        else:
            rig = json.loads((d / "rig.json").read_text(encoding="utf-8"))
            print(f"[OK]   {d.name} ({rig.get('nameUk')}): {len(rig.get('layers', []))} шарів, 0 помилок")

    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
