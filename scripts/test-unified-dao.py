import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
from PIL import Image, ImageDraw, ImageFont
with TemporaryDirectory() as d:
    p = Path(d) / "scan.pdf"
    image = Image.new("RGB", (1600, 1000), "white")
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 55)
    ImageDraw.Draw(image).text((90, 130), "APPEL D'OFFRES\nRéférences techniques", fill="black", font=font)
    image.save(p, "PDF", resolution=150)
    def process(budget):
        return json.loads(run([sys.executable, "scripts/process-dao-pdf.py", str(p), "--max-ocr-pages", str(budget)], check=True, capture_output=True, timeout=120).stdout)
    before = process(0)
    assert before["ocrRequiredPages"] == [1]
    after = process(1)
    assert after["ocrProcessedPages"] == [1] and after["ocrRequiredPages"] == []
    assert "OFFRES" in after["pages"][0]["text"].upper()
    assert after["sha256"] == before["sha256"] and not after["inventoryComplete"]
print("Unified DAO pilot PASS")
