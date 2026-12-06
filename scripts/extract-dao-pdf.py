"""Pilot PDF extraction. Run only inside a resource-limited offline worker."""
import argparse
import hashlib
import json
from pathlib import Path
from pypdf import PdfReader

def extract(source: Path):
    if source.stat().st_size > 20 * 1024 * 1024:
        raise ValueError("PDF too large")
    raw = source.read_bytes()
    if not raw.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF header")
    from io import BytesIO
    reader = PdfReader(BytesIO(raw), strict=True)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= 300:
        raise ValueError("Encrypted or unsupported PDF")
    pages, missing, total = [], [], 0
    for i, page in enumerate(reader.pages, 1):
        content = page.extract_text() or ""
        content = content.strip()
        if len(content) > 20000:
            raise ValueError("Oversized page")
        total += len(content)
        if total > 2_000_000:
            raise ValueError("Text limit")
        if not content:
            missing.append(i)
        pages.append({"page": i, "text": content})
    return {"sha256": hashlib.sha256(raw).hexdigest(), "pages": pages,
            "ocrRequiredPages": missing, "inventoryComplete": False,
            "requiresHumanReview": True}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    print(json.dumps(extract(args.source), ensure_ascii=False))
