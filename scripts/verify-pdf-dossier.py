import hashlib
import json
import sys
from io import BytesIO
from zipfile import ZipFile

from pypdf import PdfReader

# The approved fixture is checked by default; "draft" as second argument checks the other one.
draft = sys.argv[2:] == ["draft"]
internal_folder = "99_Interne_a_retirer/"


def text_of(data: bytes) -> str:
    return " ".join(" ".join(page.extract_text() for page in PdfReader(BytesIO(data)).pages).split())


with ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    names = set(z.namelist())
    manifest = json.loads(z.read(internal_folder + "manifest.json"))
    assert {entry["path"] for entry in manifest["files"]} == names - {internal_folder + "manifest.json", internal_folder + "SHA256SUMS", "SHA256SUMS"}
    for entry in manifest["files"]:
        assert hashlib.sha256(z.read(entry["path"])).hexdigest() == entry["sha256"], entry
    # One list per place: the one at the root stays complete once the internal folder is deleted.
    for folder in ("", internal_folder):
        sums = dict(reversed(line.split("  ", 1)) for line in z.read(folder + "SHA256SUMS").decode().splitlines())
        here = {name for name in names if name.startswith(internal_folder) == bool(folder)}
        assert {folder + path for path in sums} == here - {folder + "SHA256SUMS"}
        assert all(hashlib.sha256(z.read(folder + path)).hexdigest() == digest for path, digest in sums.items())

    states = {entry["path"]: entry["status"] for entry in manifest["files"]}
    produced = [state for state in states.values() if state in ("brouillon", "validé")]
    assert manifest["status"] == ("brouillon" if draft else "approuvé")
    assert manifest["bid"]["approvedVersion"] == (None if draft else 7)
    assert manifest["financialOffer"]["status"] == ("brouillon" if draft else "validée")
    assert bool(manifest["memoir"]["unvalidatedSections"]) == draft and bool(manifest["memoir"]["missingSections"]) == draft
    assert len(produced) == 9 and set(produced) == {"brouillon" if draft else "validé"}, states

    for path in names:
        if path.endswith(".pdf") and not path.startswith("05_"):
            text = text_of(z.read(path))
            internal = path.startswith("99_")
            assert ("BROUILLON" in text) == (draft and not internal), path
    memoir = text_of(z.read("02_Memoire_technique.pdf"))
    assert "Compréhension du besoin" in memoir and "Procès-verbal de recette" in memoir
    assert ("non validée" in memoir) == draft
    # 23 446 875 + 47 500 000 + 24 166 664, less 2.5 %, plus 18 %
    offer = text_of(z.read("04_Offre_financiere/Offre_financiere.pdf"))
    assert "109 428 127 GNF" in offer.replace(" ", " ").replace(" ", " "), offer[-600:]
    everything = b"".join(z.read(path) for path in names).lower()
    assert b"unitcost" not in everything and b"marginminor" not in everything
print("Complete PDF dossier PASS")
