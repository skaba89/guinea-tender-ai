from pathlib import Path
from tempfile import TemporaryDirectory
from pypdf import PdfReader
from subprocess import run
import sys
with TemporaryDirectory() as d:
    p = Path(d)
    source = p / "draft.html"
    source.write_text('<html lang="fr"><meta charset="utf-8"><h1>Tender360 Africa</h1><p>Expérience technique et références.</p><p>Soumission non autorisée</p></html>', encoding="utf-8")
    target = p / "draft.pdf"
    run([sys.executable, "scripts/render-proposal-pdf.py", str(source), str(target)], check=True, timeout=30)
    text = "\n".join(page.extract_text() for page in PdfReader(target).pages)
    assert "Tender360 Africa" in text
    assert "Expérience technique" in text
    assert "Soumission non autorisée" in text
print("PDF interoperability PASS")
