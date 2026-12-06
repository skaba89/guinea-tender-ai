from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import json
import sys
from pypdf import PdfWriter
from reportlab.pdfgen import canvas
with TemporaryDirectory() as d:
    p = Path(d)
    text = p / "text.pdf"
    c = canvas.Canvas(str(text))
    c.drawString(72, 700, "Tender requirements: provide references")
    c.save()
    result = json.loads(run([sys.executable, "scripts/extract-dao-pdf.py", str(text)], check=True, capture_output=True, timeout=30).stdout)
    assert "provide references" in result["pages"][0]["text"]
    assert result["ocrRequiredPages"] == [] and result["inventoryComplete"] is False
    blank = p / "blank.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    writer.write(blank)
    result = json.loads(run([sys.executable, "scripts/extract-dao-pdf.py", str(blank)], check=True, capture_output=True, timeout=30).stdout)
    assert result["ocrRequiredPages"] == [1]
    bad = p / "bad.pdf"
    bad.write_text("not pdf")
    assert run([sys.executable, "scripts/extract-dao-pdf.py", str(bad)], capture_output=True, timeout=30).returncode != 0
print("DAO PDF extraction PASS")
