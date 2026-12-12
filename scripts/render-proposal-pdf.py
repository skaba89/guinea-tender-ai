"""Offline pilot renderer for trusted, server-generated proposal HTML only."""
import argparse
from pathlib import Path
from weasyprint import HTML
from weasyprint.urls import URLFetchingError

def deny_external(url, *args, **kwargs):
    raise URLFetchingError("External resources are disabled")

def render(source: Path, target: Path):
    if source.stat().st_size > 5 * 1024 * 1024:
        raise ValueError("HTML too large")
    html = source.read_text(encoding="utf-8")
    # A document is either declared final by the factory or visibly a draft; anything else is refused.
    if not any(mark in html for mark in ("Soumission non autorisée", ">BROUILLON<", 'data-document-status="definitif"')):
        raise ValueError("Missing draft review notice")
    data = HTML(string=html, url_fetcher=deny_external).write_pdf()
    if not data.startswith(b"%PDF-") or len(data) > 20 * 1024 * 1024:
        raise ValueError("Invalid PDF output")
    with target.open("xb") as f:
        f.write(data)

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path)
    p.add_argument("target", type=Path)
    args = p.parse_args()
    render(args.source, args.target)
