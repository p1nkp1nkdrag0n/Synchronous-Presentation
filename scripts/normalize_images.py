import argparse
import json
import re
from pathlib import Path

try:
    from PIL import Image
except ImportError as exc:
    raise SystemExit("Missing Python dependency. Run install.bat or: python -m pip install Pillow") from exc


def natural_key(path):
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", path.name)]


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--quality", type=int, default=90)
    parser.add_argument("--max-pages", type=int, default=300)
    args = parser.parse_args()

    input_dir = Path(args.input_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    images = sorted(
        [p for p in input_dir.iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".bmp"}],
        key=natural_key,
    )
    if len(images) > args.max_pages:
        raise SystemExit(f"Page count {len(images)} exceeds max {args.max_pages}")

    emit({"event": "start", "totalPages": len(images)})
    pages = []
    for index, source in enumerate(images, start=1):
        image = Image.open(source).convert("RGB")
        if image.width != args.width:
            height = round(image.height * (args.width / image.width))
            image = image.resize((args.width, height), Image.Resampling.LANCZOS)
        out_path = out_dir / f"page-{index:04d}.webp"
        image.save(out_path, "WEBP", quality=args.quality, method=6)
        page_info = {
            "pageNumber": index,
            "path": str(out_path),
            "width": image.width,
            "height": image.height,
        }
        pages.append(page_info)
        emit({"event": "page", "completedPages": index, "totalPages": len(images), **page_info})

    max_width = max((p["width"] for p in pages), default=args.width)
    max_height = max((p["height"] for p in pages), default=1080)
    emit({"event": "done", "totalPages": len(images), "width": max_width, "height": max_height, "pages": pages})


if __name__ == "__main__":
    main()
