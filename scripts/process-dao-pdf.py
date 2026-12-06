"""Offline pilot: use only in a resource-limited worker with a hard outer timeout."""
import argparse
import importlib.util
import json
from pathlib import Path
from subprocess import run
import sys
ROOT = Path(__file__).resolve().parent

def process(source: Path, max_ocr_pages: int):
    if not 0 <= max_ocr_pages <= 5:
        raise ValueError("Invalid OCR budget")
    result = json.loads(run([sys.executable, str(ROOT / "extract-dao-pdf.py"), str(source)], check=True, capture_output=True, timeout=30).stdout)
    selected = result["ocrRequiredPages"][:max_ocr_pages]
    remaining = set(result["ocrRequiredPages"])
    for page in selected:
        try:
            ocr = json.loads(run([sys.executable, str(ROOT / "ocr-dao-page.py"), str(source), str(page)], check=True, capture_output=True, timeout=85).stdout)
            if ocr["page"] == page and ocr["text"].strip() and len(ocr["text"]) <= 20000:
                result["pages"][page - 1]["text"] = ocr["text"]
                remaining.remove(page)
        except Exception:
            pass
    if sum(len(p["text"]) for p in result["pages"]) > 2_000_000:
        raise ValueError("Text limit")
    result["ocrRequiredPages"] = sorted(remaining)
    result["ocrProcessedPages"] = [p for p in selected if p not in remaining]
    result["inventoryComplete"] = False
    result["requiresHumanReview"] = True
    return result

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--max-ocr-pages", type=int, default=2)
    args = parser.parse_args()
    print(json.dumps(process(args.source, args.max_ocr_pages), ensure_ascii=False))
