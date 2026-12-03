#!/usr/bin/env python3
"""Build the glyph atlas for the news-image-20261203 renderer.

Renders every character actually used in content.json + fixed strings in main.ts
with PIL + Liberation Serif (Regular/Bold) at the exact layout sizes, packs the
grayscale bitmaps into atlas.bin, and writes atlas.json with metrics.

Deterministic: same input -> same bytes. Run once at build time; the repo
ships atlas.bin + atlas.json, main.ts reads them at runtime (no network).
"""
import json
import os
import struct
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
CONTENT = os.path.join(HERE, "content.json")
MAIN_TS = os.path.join(HERE, "main.ts")
ATLAS_BIN = os.path.join(HERE, "atlas.bin")
ATLAS_JSON = os.path.join(HERE, "atlas.json")

FONT_DIR = "/usr/share/fonts/truetype/liberation"
FONTS = {
    "R": os.path.join(FONT_DIR, "LiberationSerif-Regular.ttf"),
    "B": os.path.join(FONT_DIR, "LiberationSerif-Bold.ttf"),
}

# Sizes (px) used by the renderer. Must cover every size in main.ts.
SIZES = [58, 46, 26, 18, 17, 14, 13, 12, 11, 10, 9]


def collect_chars():
    """Every character the renderer may draw."""
    chars = set()
    with open(CONTENT, "r", encoding="utf-8") as f:
        data = json.load(f)

    def walk(v):
        if isinstance(v, str):
            chars.update(v)
        elif isinstance(v, list):
            for item in v:
                walk(item)
        elif isinstance(v, dict):
            for item in v.values():
                walk(item)

    walk(data)
    # Fixed strings baked into main.ts (headings, labels, digits, punctuation).
    if os.path.exists(MAIN_TS):
        with open(MAIN_TS, "r", encoding="utf-8") as f:
            chars.update(f.read())
    else:
        # Fallback: full printable ASCII + the punctuation we use.
        chars.update(chr(c) for c in range(32, 127))
        chars.update("—–·")
    return sorted(chars)


def main():
    chars = collect_chars()
    for c in chars:
        if ord(c) < 32 and c not in "\n":
            raise SystemExit(f"control char in data: U+{ord(c):04X}")
    print(f"charset: {len(chars)} chars")

    # Render each glyph.
    glyphs = {}  # (style, size, ch) -> (w, h, adv, bx, by, pixels bytes)
    for style, path in FONTS.items():
        for size in SIZES:
            font = ImageFont.truetype(path, size)
            for ch in chars:
                # Baseline-anchored bbox: (x0, y0, x1, y1) relative to the
                # baseline point, y0 negative above the baseline.
                bbox = font.getbbox(ch, anchor="ls")
                adv = font.getlength(ch)
                w = bbox[2] - bbox[0]
                h = bbox[3] - bbox[1]
                if w <= 0 or h <= 0:
                    # Space and other zero-ink glyphs: no bitmap, keep advance.
                    glyphs[(style, size, ch)] = (0, 0, int(round(adv)), 0, 0, b"")
                    continue
                img = Image.new("L", (w + 2, h + 2), 0)
                d = ImageDraw.Draw(img)
                d.text((1 - bbox[0], 1 - bbox[1]), ch, font=font, fill=255, anchor="ls")
                # Trim the 1px padding back out of the bitmap.
                px = img.tobytes()
                glyphs[(style, size, ch)] = (
                    w,
                    h,
                    int(round(adv)),
                    bbox[0],
                    bbox[1],  # top offset relative to baseline (negative up)
                    px,
                )

    # Shelf packing into one atlas. Max row width 2048.
    MAX_W = 2048
    PAD = 1
    # Order: tallest first for tighter packing (deterministic sort).
    keys = sorted(glyphs.keys(), key=lambda k: (-glyphs[k][1], k[0], k[1], k[2]))
    rects = {}
    x = 0
    y = 0
    row_h = 0
    for k in keys:
        w, h = glyphs[k][0], glyphs[k][1]
        if w == 0 or h == 0:
            rects[k] = (0, 0)
            continue
        if x + w + PAD > MAX_W:
            x = 0
            y += row_h + PAD
            row_h = 0
        rects[k] = (x, y)
        x += w + PAD
        row_h = max(row_h, h)
    atlas_h = y + row_h + PAD
    atlas_w = MAX_W
    print(f"atlas: {atlas_w}x{atlas_h}, {len(keys)} glyphs")

    atlas = Image.new("L", (atlas_w, atlas_h), 0)
    for k in keys:
        w, h = glyphs[k][0], glyphs[k][1]
        if w == 0 or h == 0:
            continue
        gx, gy = rects[k]
        gimg = Image.frombytes("L", (w + 2, h + 2), glyphs[k][5])
        # Paste the inner w x h region (strip the 1px padding).
        atlas.paste(gimg.crop((1, 1, 1 + w, 1 + h)), (gx, gy))

    with open(ATLAS_BIN, "wb") as f:
        f.write(atlas.tobytes())

    meta = {
        "atlas_w": atlas_w,
        "atlas_h": atlas_h,
        "glyphs": {},
    }
    for k in keys:
        style, size, ch = k
        w, h, adv, bx, by, _ = glyphs[k]
        gx, gy = rects[k]
        meta["glyphs"][f"{style}|{size}|{ch}"] = {
            "x": gx,
            "y": gy,
            "w": w,
            "h": h,
            "adv": adv,
            "bx": bx,
            "by": by,
        }
    with open(ATLAS_JSON, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)

    print(f"wrote {ATLAS_BIN} ({os.path.getsize(ATLAS_BIN)} bytes)")
    print(f"wrote {ATLAS_JSON} ({os.path.getsize(ATLAS_JSON)} bytes)")


if __name__ == "__main__":
    main()
