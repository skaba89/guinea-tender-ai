import sys
import json
import hashlib
from io import BytesIO
from zipfile import ZipFile
from pypdf import PdfReader
with ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    assert set(z.namelist()) == {"proposal.pdf", "proposal.docx", "financial.xlsx", "proposal.html", "manifest.json"}
    manifest = json.loads(z.read("manifest.json"))
    assert not manifest["submissionAuthorized"]
    for entry in manifest["files"]:
        assert hashlib.sha256(z.read(entry["name"])).hexdigest() == entry["sha256"]
    text = "\n".join(p.extract_text() for p in PdfReader(BytesIO(z.read("proposal.pdf"))).pages)
    assert "Références techniques approuvées" in text
    assert "Soumission non autorisée" in text
print("Complete PDF dossier PASS")
