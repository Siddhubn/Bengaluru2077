#!/usr/bin/env python3
"""Typeset the two transcribed Kannada east-front plaques as mesh rectangles.

Offline authoring only; Pillow with libraqm and Noto Sans Kannada Bold (OFL)
are required. Does not download fonts/images or alter any game source data.
"""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, features

ROOT = Path(__file__).resolve().parents[1]
PLAQUES = (
    ("ಇಂದಿರಾಪ್ರಿಯದರ್ಶಿನಿ ರಾಜ್ಯ ಮಕ್ಕಳ ಗ್ರಂಥಾಲಯ", 228, 22),
    ("ಜ್ಞಾನ ದೇಗುಲವಿದು ಕೈಮುಗಿದು ಒಳಗೆ ಬಾ", 188, 19),
)


def mask(font, text, width, height):
    x0, y0, x1, y1 = font.getbbox(text)
    image = Image.new("L", (x1 - x0 + 2, y1 - y0 + 2))
    ImageDraw.Draw(image).text((1 - x0, 1 - y0), text, 255, font=font)
    image = image.resize((width, height), Image.Resampling.LANCZOS)
    active, rectangles = {}, []
    for y in range(height):
        runs = []
        for x in range(width):
            if image.getpixel((x, y)) < 100:
                continue
            if runs and runs[-1][1] == x:
                runs[-1] = (runs[-1][0], x + 1)
            else:
                runs.append((x, x + 1))
        next_active = {run: active.pop(run, y) for run in runs}
        rectangles.extend([l, r, top, y] for (l, r), top in active.items())
        active = next_active
    rectangles.extend([l, r, top, height] for (l, r), top in active.items())
    return {"text": text, "width": width, "height": height, "rects": rectangles}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, required=True, help="Noto Sans Kannada Bold TTF")
    parser.add_argument("--output", type=Path, default=ROOT / "src/ride/childrens-library-signs.json")
    args = parser.parse_args()
    if not features.check_feature("raqm"):
        parser.error("Pillow with libraqm is required for correctly shaped Kannada")
    font = ImageFont.truetype(str(args.font), 42, layout_engine=ImageFont.Layout.RAQM)
    result = [mask(font, *plaque) for plaque in PLAQUES]
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
