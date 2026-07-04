import argparse
import json
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError as exc:
    raise SystemExit("Missing Python dependency. Run install.bat or: python -m pip install Pillow") from exc


def hex_to_rgba(value, alpha=255):
    text = value.strip().lstrip("#")
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    return (int(text[0:2], 16), int(text[2:4], 16), int(text[4:6], 16), alpha)


def draw_stroke(base, stroke):
    points = stroke.get("points", [])
    if len(points) < 2:
        return
    width = max(1, int(round(float(stroke.get("width", 3)))))
    alpha = 96 if stroke.get("tool") == "highlighter" else 255
    color = hex_to_rgba(stroke.get("color", "#0f766e"), alpha)
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    coords = [(p["x"] * base.width, p["y"] * base.height) for p in points]
    draw.line(coords, fill=color, width=width, joint="curve")
    radius = width / 2
    for x, y in coords:
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)
    base.alpha_composite(layer)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8-sig"))
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)

    rendered = []
    annotations_by_page = {}
    for stroke in manifest["annotations"]:
        annotations_by_page.setdefault(stroke["pageNumber"], []).append(stroke)

    for page in manifest["pages"]:
        image = Image.open(page["imagePath"]).convert("RGBA")
        for stroke in annotations_by_page.get(page["pageNumber"], []):
            draw_stroke(image, stroke)
        rendered.append(image.convert("RGB"))

    if not rendered:
        raise SystemExit("No pages to export")

    first, rest = rendered[0], rendered[1:]
    first.save(output, "PDF", save_all=True, append_images=rest, resolution=144.0)
    print(json.dumps({"status": "ready", "output": str(output)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
