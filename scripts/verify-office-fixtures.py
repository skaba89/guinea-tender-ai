import sys
from pathlib import Path
from zipfile import ZipFile
from decimal import Decimal, ROUND_HALF_UP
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


def rounded(value, places):
    return value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def check_dqe(name, places, offer_discount, taxes):
    """Recomputes every amount of the sheet from its visible quantities, prices and rates."""
    sheet = load_workbook(root / name)["DQE"]
    rows = [[cell.value for cell in row] for row in sheet.iter_rows()]
    head = next(i for i, row in enumerate(rows) if row[0] == "N°")
    lines = [row for row in rows[head + 1:] if isinstance(row[0], int)]
    values = load_workbook(root / name, data_only=True)["DQE"]
    cached = [[cell.value for cell in row] for row in values.iter_rows()]
    number = lambda value: Decimal(str(value))
    total = Decimal(0)
    for offset, row in enumerate(lines):
        gross = rounded(number(row[4]) * number(row[5]), places)
        net = gross - rounded(gross * number(row[6]), places)
        assert str(row[7]).startswith("=ROUND("), row
        assert number(cached[head + 1 + offset][7]) == net, (row, net)
        total += net
    amounts = [(str(row[0]), number(row[7])) for row in cached[head + 1 + len(lines):] if row[0] and len(row) > 7 and row[7] is not None]
    net = total - rounded(total * offer_discount, places)
    expected = ([total, net - total, net] if offer_discount else [net]) + [rounded(net * rate, places) for rate in taxes]
    if taxes:
        expected.append(net + sum(expected[-len(taxes):]))
    assert [amount for _, amount in amounts] == expected, (amounts, expected)
    return rows


dqe = check_dqe("dqe.xlsx", 0, Decimal("0.025"), [Decimal("0.18"), Decimal("0.0075")])
assert any("BROUILLON" in str(row[0]) for row in dqe) and any(row[1] == "=1+1" for row in dqe)
eur = check_dqe("dqe-eur.xlsx", 2, Decimal(0), [])
assert not any("BROUILLON" in str(row[0]) for row in eur)
bpu = [[cell.value for cell in row] for row in load_workbook(root / "bpu.xlsx")["BPU"].iter_rows()]
assert any(row[5] == "dix-huit mille sept cent cinquante francs guinéens" for row in bpu)
print("Office fixture interoperability PASS")
