import sys
from pathlib import Path
from zipfile import ZipFile
from docx import Document
from openpyxl import load_workbook
root = Path(sys.argv[1])
for name in ("proposal.docx", "financial.xlsx"):
    with ZipFile(root / name) as z:
        assert z.testzip() is None
doc = Document(root / "proposal.docx")
text = "\n".join(p.text for p in doc.paragraphs)
assert "Équipe & expérience <validée>" in text
assert "Référence : E1" in text and "E2" in text
assert "Soumission non autorisée" in text
book = load_workbook(root / "financial.xlsx", read_only=True, data_only=False)
try:
    sheet = book["Offre financière"]
    assert sheet["A3"].value == "=1+1" and sheet["A3"].data_type == "s"
    assert sheet["E3"].value == 200 and sheet["E4"].value == 200
    assert 73 not in [c.value for row in sheet.iter_rows() for c in row]
finally:
    book.close()
print("Office fixture interoperability PASS")
