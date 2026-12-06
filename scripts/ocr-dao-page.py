"""Bounded pilot OCR of one selected PDF page. Run in an isolated offline worker."""
import argparse
import json
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from pypdf import PdfReader

def ocr(source: Path, page: int):
    if not 0 < source.stat().st_size <= 20 * 1024 * 1024:
        raise ValueError("Invalid input size")
    with source.open("rb") as f:
        if f.read(5) != b"%PDF-":
            raise ValueError("Invalid PDF")
        reader = PdfReader(f, strict=True)
        if reader.is_encrypted or not 1 <= page <= len(reader.pages) <= 300:
            raise ValueError("Invalid page")
    with TemporaryDirectory(prefix="t360-ocr-") as directory:
        prefix = Path(directory) / "page"
        run(["pdftoppm", "-f", str(page), "-l", str(page), "-scale-to", "2500", "-png", "-singlefile", str(source.resolve()), str(prefix)], check=True, timeout=30, stdout=-3, stderr=-3)
        image = prefix.with_suffix(".png")
        if image.stat().st_size > 20 * 1024 * 1024:
            raise ValueError("Raster too large")
        result = run(["tesseract", str(image), "stdout", "-l", "fra+eng", "--psm", "3"], check=True, timeout=45, capture_output=True)
        text = result.stdout.decode("utf-8").strip()
        if len(text) > 20000:
            raise ValueError("OCR text too long")
        return {"page": page, "text": text, "method": "ocr", "requiresHumanReview": True, "inventoryComplete": False}

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path)
    p.add_argument("page", type=int)
    args = p.parse_args()
    print(json.dumps(ocr(args.source, args.page), ensure_ascii=False))
