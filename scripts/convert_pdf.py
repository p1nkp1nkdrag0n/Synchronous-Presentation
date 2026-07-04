import argparse
import json
import math
from pathlib import Path

try:
    import fitz
    from PIL import Image
except ImportError as exc:
    raise SystemExit(
        "Missing Python dependency. Run install.bat or: python -m pip install PyMuPDF Pillow"
    ) from exc


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--quality", type=int, default=90)
    parser.add_argument("--max-pages", type=int, default=300)
    args = parser.parse_args()

    source = Path(args.input)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    doc = fitz.open(source)
    total = len(doc)
    if total > args.max_pages:
        raise SystemExit(f"Page count {total} exceeds max {args.max_pages}")

    emit({"event": "start", "totalPages": total})
    pages = []
    for index in range(total):
        page = doc[index]
        rect = page.rect
        scale = args.width / rect.width
        matrix = fitz.Matrix(scale, scale)
        pix = page.get_pixmap(matrix=matrix, alpha=False)
        image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        out_path = out_dir / f"page-{index + 1:04d}.webp"
        image.save(out_path, "WEBP", quality=args.quality, method=6)
        page_info = {
            "pageNumber": index + 1,
            "path": str(out_path),
            "width": pix.width,
            "height": pix.height,
        }
        pages.append(page_info)
        emit({"event": "page", "completedPages": index + 1, "totalPages": total, **page_info})

    max_width = max((p["width"] for p in pages), default=args.width)
    max_height = max((p["height"] for p in pages), default=math.floor(args.width * 9 / 16))
    emit({"event": "done", "totalPages": total, "width": max_width, "height": max_height, "pages": pages})


if __name__ == "__main__":
    main()
