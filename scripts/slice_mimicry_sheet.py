#!/usr/bin/env python3
"""
Автоматична нарізка 3x5 спрайт-листа міміки (Nano Banana / Google AI Studio)
у вирівняні 800x1200 RGBA PNG шари очей (9 емоцій + blink) та рота (9 візем Rhubarb A-H, X).

Використання:
  python3 scripts/slice_mimicry_sheet.py sheet.jpg workspace/assets/characters/ray \
    --eye-cx 400 --eye-cy 205 --eye-w 106 --mouth-cx 400 --mouth-cy 268 --mouth-w 66
"""

import argparse
from collections import deque
from pathlib import Path
from PIL import Image

CANVAS_W, CANVAS_H = 800, 1200


def remove_white_bg_floodfill(img: Image.Image, threshold: int = 230) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q = deque()

    def is_bg(r: int, g: int, b: int) -> bool:
        return r >= threshold and g >= threshold and b >= threshold and max(r, g, b) - min(r, g, b) < 28

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b) and not visited[y * w + x]:
                visited[y * w + x] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_bg(r, g, b) and not visited[y * w + x]:
                visited[y * w + x] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_bg(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            lum = (r + g + b) // 3
            if lum > 210 and max(r, g, b) - min(r, g, b) < 25:
                if (
                    px[x - 1, y][3] == 0
                    or px[x + 1, y][3] == 0
                    or px[x, y - 1][3] == 0
                    or px[x, y + 1][3] == 0
                ):
                    px[x, y] = (r, g, b, max(0, min(255, int((245 - lum) * 6))))

    return rgba


def crop_tight(img: Image.Image) -> Image.Image:
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img


def main() -> None:
    parser = argparse.ArgumentParser(description="Нарізка 3x5 спрайт-листа міміки у 800x1200 RGBA PNG.")
    parser.add_argument("sheet", type=Path, help="Вхідний спрайт-лист 3x5 (.png/.jpg)")
    parser.add_argument("char_dir", type=Path, help="Папка персонажа (workspace/assets/characters/<id>)")
    parser.add_argument("--eye-cx", type=int, default=400)
    parser.add_argument("--eye-cy", type=int, default=205)
    parser.add_argument("--eye-w", type=int, default=106)
    parser.add_argument("--mouth-cx", type=int, default=400)
    parser.add_argument("--mouth-cy", type=int, default=268)
    parser.add_argument("--mouth-w", type=int, default=66)
    parser.add_argument("--threshold", type=int, default=230)
    args = parser.parse_args()

    sheet = Image.open(args.sheet).convert("RGBA")
    sw, sh = sheet.size
    cw, ch = sw / 3.0, sh / 5.0
    grid = []
    for row in range(5):
        r_imgs = []
        for col in range(3):
            cell = sheet.crop((
                int(round(col * cw)),
                int(round(row * ch)),
                int(round((col + 1) * cw)),
                int(round((row + 1) * ch)),
            ))
            r_imgs.append(crop_tight(remove_white_bg_floodfill(cell, args.threshold)))
        grid.append(r_imgs)

    eyes_dir = args.char_dir / "head" / "eyes"
    mouth_dir = args.char_dir / "head" / "mouth"
    eyes_dir.mkdir(parents=True, exist_ok=True)
    mouth_dir.mkdir(parents=True, exist_ok=True)

    eye_cells = {
        "tired": grid[0][0],
        "blink": grid[0][1],
        "angry": grid[0][2],
        "shock": grid[1][0],
        "smug": grid[1][1],
        "manic": grid[1][2],
    }
    emo_map = {
        "calm": "tired",
        "idle": "tired",
        "tired": "tired",
        "joy": "smug",
        "angry": "angry",
        "smug": "smug",
        "shock": "shock",
        "manic": "manic",
        "eye_roll": "smug",
        "blink": "blink",
    }

    ref_eye_w = max(eye_cells["tired"].size[0], eye_cells["angry"].size[0], eye_cells["shock"].size[0])
    eye_scale = args.eye_w / float(ref_eye_w)
    for emo, src_key in emo_map.items():
        cell = eye_cells[src_key]
        nw, nh = max(1, int(round(cell.size[0] * eye_scale))), max(1, int(round(cell.size[1] * eye_scale)))
        resized = cell.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
        canvas.paste(resized, (int(round(args.eye_cx - nw / 2)), int(round(args.eye_cy - nh / 2))), resized)
        canvas.save(eyes_dir / f"eyes_{emo}.png", "PNG")

    viseme_cells = {
        "X": grid[2][0], "A": grid[2][1], "B": grid[2][2],
        "C": grid[3][0], "D": grid[3][1], "E": grid[3][2],
        "F": grid[4][0], "G": grid[4][1], "H": grid[4][2],
    }
    ref_mouth_w = max(c.size[0] for c in viseme_cells.values())
    mouth_scale = args.mouth_w / float(ref_mouth_w)
    for vis, cell in viseme_cells.items():
        nw, nh = max(1, int(round(cell.size[0] * mouth_scale))), max(1, int(round(cell.size[1] * mouth_scale)))
        resized = cell.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
        canvas.paste(resized, (int(round(args.mouth_cx - nw / 2)), int(round(args.mouth_cy - nh / 2))), resized)
        canvas.save(mouth_dir / f"mouth_{vis}.png", "PNG")

    print(f"[OK] Нарізано 10 шарів очей та 9 візем Rhubarb у {args.char_dir}")


if __name__ == "__main__":
    main()
