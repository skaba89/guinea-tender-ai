from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import sys
import json
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader
with TemporaryDirectory() as d:
    p = Path(d) / "scan.pdf"
    image = Image.new("RGB", (1600, 1000), "white")
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 55)
    ImageDraw.Draw(image).text((90, 130), "APPEL D'OFFRES\n\nRéférences techniques\n\nTender documents", fill="black", font=font)
    image.save(p, "PDF", resolution=150)
    assert not (PdfReader(p).pages[0].extract_text() or "").strip()
    result = json.loads(run([sys.executable, "scripts/ocr-dao-page.py", str(p), "1"], check=True, capture_output=True, timeout=90).stdout)
    assert "OFFRES" in result["text"].upper()
    assert "TECHNIQUES" in result["text"].upper()
    assert result["requiresHumanReview"] and not result["inventoryComplete"]
print("Scanned DAO OCR PASS")
