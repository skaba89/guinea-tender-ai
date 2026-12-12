from importlib.util import module_from_spec, spec_from_file_location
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


# The service around the engine: a document that needs too much memory is stopped by its own
# limit, leaves no file behind but a reason, and the next document is produced as usual.
spec = spec_from_file_location("render_service", "scripts/render-service.py")
service = module_from_spec(spec)
spec.loader.exec_module(service)
service.MEMORY = 512 * 1024 * 1024
mark = '<html data-document-status="definitif">'
with TemporaryDirectory() as d:
    out = Path(d)
    for name, body, expected in (
        ("heavy", "<table><tr><td>x</td></tr></table>" * 100_000, "render_too_large"),
        ("oversized", "x" * (5 * 1024 * 1024), "render_too_large"),
        ("normal", "<p>Document suivant</p>", "ok"),
    ):
        source = out / f"{name}.html"
        source.write_text(mark + body, encoding="utf-8")
        service.render(source, out)
        left = {path.name for path in out.iterdir()} - {"alive"}
        if expected == "ok":
            assert left == {"normal.pdf"}, left
            assert "Document suivant" in PdfReader(out / "normal.pdf").pages[0].extract_text()
        else:
            assert left == {f"{name}.err"} and (out / f"{name}.err").read_text() == expected, (left, (out / f"{name}.err").read_text())
            (out / f"{name}.err").unlink()
print("PDF memory limit PASS")
