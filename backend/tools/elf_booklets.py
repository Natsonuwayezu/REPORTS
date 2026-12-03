#!/usr/bin/env python3
"""
ELF booklet maker. Runs ONLY on Nat's PC.

For every student it builds a finished 24-page A5 booklet:
   p1  front cover                      (templates/cover_front.pdf, same for everyone)
   p2  inside front cover = IDENTIFICATION PAGE  (templates/inside_front.pdf + the student's details and photo)
   p3-p22  the 20-page interior master  (templates/interior_master.pdf: blank, 9 report-card spreads, blank)
   p23 inside back cover                (templates/inside_back.pdf)
   p24 back cover with the student's UNIQUE QR code  (templates/cover_back.pdf + QR drawn in the QR box)
and puts the 24 pages in booklet order on 6 A4 landscape sheets (12 sides), ready to print double sided,
fold in half and staple. Every QR is checked against the portal before it is drawn.

Folder layout (next to this script):
  templates/   cover_front.pdf inside_front.pdf interior_master.pdf inside_back.pdf cover_back.pdf  [layout.json]
  photos/      one image per student, named with the student code (ELF-0001.jpg) or "First Last.jpg"
  exports/booklets/<class>/<code>_<LAST>_<First>_PRINT.pdf

Environment variables (never written in this file): ELF_TOKEN_MASTER_SECRET, ELF_QR_BASE, ELF_SYNC_KEY, ELF_MAIN_KEY

Commands:
  python elf_booklets.py selftest
  python elf_booklets.py demo                          sample booklets with FAKE data and fake templates (no keys needed)
  python elf_booklets.py make --student ELF-0001       ONE booklet: print it, fold it, scan the QR with a phone first
  python elf_booklets.py make --class "PRIMARY 4"      one class
  python elf_booklets.py make --all                    whole school
Options: --photos photos  --templates templates  --out exports/booklets  --pages-pdf (also save the 24 pages in reading order)
Printing: A4 landscape, duplex, FLIP ON SHORT EDGE (the Canon G3010 has no automatic duplex: use manual duplex).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import elf_env  # loads backend/tools/.env if it exists (see .env.example)
import argparse, io, json, os, re, sys, tempfile, unicodedata
from pathlib import Path

from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

import elf_qr as Q

A5_MM = (148.5, 210.0)
TEMPLATES = {"cover_front": 1, "inside_front": 1, "interior_master": 20, "inside_back": 1, "cover_back": 1}
IMG = {".jpg", ".jpeg", ".png", ".webp"}

DEFAULT_LAYOUT = {   # millimetres from the top-left corner of the page
    "qr": {"x": 14, "y": 140, "size": 38, "caption_size": 7},
    "photo": {"x": 100, "y": 40, "w": 34, "h": 42},
    "fields": [
        {"key": "full_name", "label": "Student name", "x": 14, "y": 52, "size": 12, "max_w": 82},
        {"key": "student_code", "label": "Student code", "x": 14, "y": 72, "size": 11, "max_w": 82},
        {"key": "gender", "label": "Gender", "x": 14, "y": 90, "size": 11, "max_w": 40},
        {"key": "date_of_birth", "label": "Date of birth", "x": 60, "y": 90, "size": 11, "max_w": 40},
        {"key": "birthplace", "label": "Place of birth", "x": 14, "y": 108, "size": 11, "max_w": 120},
        {"key": "father_name", "label": "Father", "x": 14, "y": 126, "size": 11, "max_w": 120},
        {"key": "mother_name", "label": "Mother", "x": 14, "y": 144, "size": 11, "max_w": 120},
        {"key": "guardian_name", "label": "Guardian", "x": 14, "y": 162, "size": 11, "max_w": 120},
    ],
}


# ───────────────────────── drawing ─────────────────────────
def fit_font(text, font, size, max_w_pt):
    while size > 6 and stringWidth(text, font, size) > max_w_pt:
        size -= 0.5
    return size


def draw_qr(c, url, x_mm, y_mm, size_mm, page_h):
    """Sharp vector QR (white square including the quiet zone), top-left origin in mm."""
    m = Q.qr_matrix(url)
    n, quiet = len(m), 4
    cell = size_mm * mm / (n + 2 * quiet)
    x0, ytop = x_mm * mm, page_h - y_mm * mm
    c.setFillColorRGB(1, 1, 1)
    c.rect(x0, ytop - size_mm * mm, size_mm * mm, size_mm * mm, stroke=0, fill=1)
    c.setFillColorRGB(0, 0, 0)
    for r, row in enumerate(m):
        col = 0
        while col < n:
            if row[col]:
                run = col
                while run < n and row[run]:
                    run += 1
                c.rect(x0 + (col + quiet) * cell, ytop - (r + quiet + 1) * cell, (run - col) * cell, cell * 1.0005, stroke=0, fill=1)
                col = run
            else:
                col += 1


def photo_bytes(path, w_mm, h_mm):
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    ratio = w_mm / h_mm
    iw, ih = im.size
    if iw / ih > ratio:
        nw = int(ih * ratio)
        im = im.crop(((iw - nw) // 2, 0, (iw - nw) // 2 + nw, ih))
    else:
        nh = int(iw / ratio)
        top = max(0, int((ih - nh) * 0.25))      # keep faces: crop a little more from the bottom
        im = im.crop((0, top, iw, top + nh))
    im.thumbnail((int(w_mm * 12), int(h_mm * 12)))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=90, dpi=(300, 300))
    return io.BytesIO(buf.getvalue())


def overlay_identification(size, values, photo, layout):
    w, h = size
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(w, h))
    ph = layout["photo"]
    x, y, pw, phh = ph["x"] * mm, h - (ph["y"] + ph["h"]) * mm, ph["w"] * mm, ph["h"] * mm
    if photo:
        c.drawImage(ImageReader(photo_bytes(photo, ph["w"], ph["h"])), x, y, pw, phh)
    c.setStrokeColorRGB(0.35, 0.35, 0.35)
    c.setLineWidth(0.5)
    c.rect(x, y, pw, phh, stroke=1, fill=0)
    if not photo:
        c.setFillColorRGB(0.6, 0.6, 0.6)
        c.setFont("Helvetica", 7)
        c.drawCentredString(x + pw / 2, y + phh / 2, "PHOTO")
    for f in layout["fields"]:
        fx, fy = f["x"] * mm, h - f["y"] * mm
        c.setFillColorRGB(0.4, 0.4, 0.4)
        c.setFont("Helvetica", 6.5)
        c.drawString(fx, fy + 6, f["label"].upper())
        val = values.get(f["key"])
        if val:
            c.setFillColorRGB(0, 0, 0)
            size_pt = fit_font(val, "Helvetica-Bold", f.get("size", 11), f.get("max_w", 100) * mm)
            c.setFont("Helvetica-Bold", size_pt)
            c.drawString(fx, fy - 4, val)
        c.setStrokeColorRGB(0.7, 0.7, 0.7)
        c.setLineWidth(0.3)
        c.line(fx, fy - 7, fx + f.get("max_w", 100) * mm, fy - 7)
    c.showPage()
    c.save()
    buf.seek(0)
    return PdfReader(buf).pages[0]


def overlay_qr(size, url, code, layout):
    w, h = size
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(w, h))
    q = layout["qr"]
    draw_qr(c, url, q["x"], q["y"], q["size"], h)
    c.setFillColorRGB(0, 0, 0)
    c.setFont("Helvetica-Bold", q.get("caption_size", 7))
    c.drawCentredString((q["x"] + q["size"] / 2) * mm, h - (q["y"] + q["size"] + 3.5) * mm, code)
    c.showPage()
    c.save()
    buf.seek(0)
    return PdfReader(buf).pages[0]


# ───────────────────────── assembling ─────────────────────────
def load_templates(folder: Path):
    T, sizes = {}, []
    for name, count in TEMPLATES.items():
        p = folder / f"{name}.pdf"
        if not p.exists():
            sys.exit(f"Missing template: {p}")
        r = PdfReader(str(p))
        if len(r.pages) != count:
            sys.exit(f"{p.name} must have exactly {count} page(s), it has {len(r.pages)}.")
        T[name] = r
        sizes += [(float(pg.mediabox.width) / mm, float(pg.mediabox.height) / mm, p.name) for pg in r.pages]
    for wmm, hmm, n in sizes:
        if abs(wmm - A5_MM[0]) > 1.0 or abs(hmm - A5_MM[1]) > 1.0:
            sys.exit(f"{n} is {wmm:.1f} x {hmm:.1f} mm; every page must be A5 portrait, 148.5 x 210 mm.")
    layout = dict(DEFAULT_LAYOUT)
    lp = folder / "layout.json"
    if lp.exists():
        layout.update(json.loads(lp.read_text(encoding="utf-8")))
    return T, layout


def build_pages(T, layout, student, photo, url):
    """Returns a PdfWriter holding the 24 pages in reading order."""
    w = PdfWriter()

    def add(reader, i=0):
        w.add_page(reader.pages[i])
        return w.pages[-1]

    add(T["cover_front"])
    p = add(T["inside_front"])
    p.merge_page(overlay_identification((float(p.mediabox.width), float(p.mediabox.height)), student["values"], photo, layout))
    for i in range(20):
        add(T["interior_master"], i)
    add(T["inside_back"])
    p = add(T["cover_back"])
    p.merge_page(overlay_qr((float(p.mediabox.width), float(p.mediabox.height)), url, student["values"]["student_code"], layout))
    return w


def impose(pages_writer):
    """Saddle-stitch imposition: n pages (multiple of 4) -> n/2 sides of A4 landscape, two pages per side."""
    pages = list(pages_writer.pages)
    n = len(pages)
    assert n % 4 == 0, "page count must be a multiple of 4"
    pw, ph = float(pages[0].mediabox.width), float(pages[0].mediabox.height)
    out = PdfWriter()
    for i in range(n // 4):
        for left, right in ((n - 1 - 2 * i, 2 * i), (2 * i + 1, n - 2 - 2 * i)):   # outside of the sheet, then inside
            side = PageObject.create_blank_page(width=2 * pw, height=ph)
            side.merge_transformed_page(pages[left], Transformation().translate(0, 0))
            side.merge_transformed_page(pages[right], Transformation().translate(pw, 0))
            out.add_page(side)
    return out


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def photo_index(folder):
    idx = {}
    if folder and Path(folder).is_dir():
        for p in Path(folder).iterdir():
            if p.suffix.lower() in IMG:
                idx[norm(p.stem)] = p
    return idx


def find_photo(idx, st):
    v = st["values"]
    for k in (v["student_code"], v["full_name"], f"{st['last']} {st['first']}"):
        if norm(k) in idx:
            return idx[norm(k)]
    return None


# ───────────────────────── data from the school system ─────────────────────────
def load_students(a):
    import elf_sync
    pay, rows = elf_sync.build_details()
    classes = {c["id"]: c["name"] for c in pay["classes"]}
    out = []
    for r in rows:
        s = r["student"]
        if s.get("status") != "Active" and not a.include_inactive:
            continue
        g = {x["guardian_type"].lower(): f"{x['first_name']} {x['last_name']}".strip() for x in r["guardians"]}
        dob = s.get("date_of_birth") or ""
        dob = f"{dob[8:10]}/{dob[5:7]}/{dob[0:4]}" if len(dob) >= 10 else dob
        out.append({"first": s["first_name"], "last": s["last_name"], "class": classes.get(s.get("class_id"), "NO CLASS"),
                    "values": {"full_name": f"{s['first_name']} {s['last_name']}".strip(), "student_code": s["student_code"],
                               "gender": {"M": "Male", "F": "Female"}.get(s.get("gender"), s.get("gender") or ""),
                               "date_of_birth": dob, "birthplace": s.get("birthplace") or "",
                               "father_name": next((v for k, v in g.items() if "father" in k or "père" in k or "pere" in k), ""),
                               "mother_name": next((v for k, v in g.items() if "mother" in k or "mère" in k or "mere" in k), ""),
                               "guardian_name": s.get("guardian_name") or ""}})
    if a.student:
        out = [s for s in out if s["values"]["student_code"].lower() == a.student.lower()]
    elif a.cls:
        out = [s for s in out if s["class"].lower() == a.cls.lower()]
    elif not a.all:
        sys.exit("Choose --student CODE, --class NAME or --all.")
    if not out:
        sys.exit("No students matched.")
    return out


def run(students, T, layout, a, base_url, master, verify=True):
    jobs = [(s, Q.derive_token(master, s["values"]["student_code"])) for s in students]
    bad = set()
    if verify:
        print(f"{len(jobs)} students. Checking every QR against the portal ...")
        problems = Q.verify_with_portal([{"student_code": s["values"]["student_code"], "token_hash": Q.token_hash(t)} for s, t in jobs])
        bad = {p["student_code"] for p in problems}
        for p in problems[:30]:
            print("  PROBLEM:", p["student_code"], p["problem"])
    idx = photo_index(a.photos)
    out_dir, made, no_photo = Path(a.out), 0, []
    for s, token in jobs:
        code = s["values"]["student_code"]
        if code in bad:
            continue
        photo = find_photo(idx, s)
        if not photo:
            no_photo.append(code)
        pages = build_pages(T, layout, s, photo, f"{base_url}/?t={token}")
        d = out_dir / Q.safe(s["class"])
        d.mkdir(parents=True, exist_ok=True)
        stem = f"{Q.safe(code)}_{Q.safe(s['last'])}_{Q.safe(s['first'])}"
        with open(d / f"{stem}_PRINT.pdf", "wb") as fh:
            impose(pages).write(fh)
        if a.pages_pdf:
            with open(d / f"{stem}_pages.pdf", "wb") as fh:
                pages.write(fh)
        made += 1
    print(f"Done: {made} booklets in {out_dir.resolve()} (one folder per class).")
    if no_photo:
        print(f"No photo found for {len(no_photo)} students: {', '.join(no_photo[:15])}{' ...' if len(no_photo) > 15 else ''}")
    print("PRINT: A4 landscape, double sided, flip on SHORT edge. Test ONE booklet and scan its QR with a phone first.")
    return made


# ───────────────────────── demo and tests ─────────────────────────
def make_demo_templates(folder: Path):
    folder.mkdir(parents=True, exist_ok=True)
    W, H = A5_MM[0] * mm, A5_MM[1] * mm

    def pdf(name, labels, qr_box=False):
        c = canvas.Canvas(str(folder / f"{name}.pdf"), pagesize=(W, H))
        for t in labels:
            c.setStrokeColorRGB(0.75, 0.1, 0.15)
            c.setLineWidth(2)
            c.rect(5 * mm, 5 * mm, W - 10 * mm, H - 10 * mm, stroke=1, fill=0)
            c.setFillColorRGB(0.1, 0.1, 0.4)
            c.setFont("Helvetica-Bold", 22)
            c.drawCentredString(W / 2, H - 25 * mm, t)
            c.setFont("Helvetica", 8)
            c.drawCentredString(W / 2, 12 * mm, "DEMO TEMPLATE, replace with the real design")
            c.showPage()
        c.save()

    pdf("cover_front", ["P1"]), pdf("inside_front", ["P2"]), pdf("inside_back", ["P23"]), pdf("cover_back", ["P24"])
    pdf("interior_master", [f"P{i + 3}" for i in range(20)])


def demo(a):
    work = Path(a.out).parent / "demo_work"
    make_demo_templates(work / "templates")
    from PIL import Image, ImageDraw
    (work / "photos").mkdir(exist_ok=True)
    fakes = []
    for i, (fn, ln, g) in enumerate([("Alice", "Mukamana", "F"), ("Jean", "Habimana", "M"), ("Grace", "Uwase", "F")], 1):
        code = f"DEMO-{i:04d}"
        im = Image.new("RGB", (600, 800), (200 - i * 30, 170, 120 + i * 40))
        ImageDraw.Draw(im).ellipse((180, 150, 420, 420), fill=(240, 220, 200))
        im.save(work / "photos" / f"{code}.jpg")
        fakes.append({"first": fn, "last": ln, "class": "DEMO PRIMARY 4",
                      "values": {"full_name": f"{fn} {ln}", "student_code": code, "gender": "Female" if g == "F" else "Male",
                                 "date_of_birth": "04/05/2016", "birthplace": "Rubavu", "father_name": "Fake Father",
                                 "mother_name": "Fake Mother", "guardian_name": "Fake Guardian"}})
    T, layout = load_templates(work / "templates")
    a.photos, a.pages_pdf = str(work / "photos"), True
    return run(fakes, T, layout, a, "https://portal.example.rw", "demo-master-secret-demo-master-secret-1234", verify=False)


def selftest():
    tmp = Path(tempfile.mkdtemp())
    a = argparse.Namespace(out=str(tmp / "exports"), photos=None, pages_pdf=True)
    assert demo(a) == 3
    d = tmp / "exports" / "DEMO_PRIMARY_4"
    # 1. page counts: 24 reading pages, 12 landscape sides
    pages = PdfReader(str(d / "DEMO-0001_Mukamana_Alice_pages.pdf"))
    sheets = PdfReader(str(d / "DEMO-0001_Mukamana_Alice_PRINT.pdf"))
    assert len(pages.pages) == 24 and len(sheets.pages) == 12
    # 2. imposition order: sheet 1 outside = P24 | P1, inside = P2 | P23; last sheet inside = P12 | P13 (middle of the booklet)
    def labels(page):
        return re.findall(r"P\d+", page.extract_text().replace("\n", " "))
    def lab(text):
        return [x for x in re.findall(r"P\d+", text) if True]
    assert float(sheets.pages[0].mediabox.width) / mm > 296 and abs(float(sheets.pages[0].mediabox.height) / mm - 210) < 0.5
    order = [[int(x[1:]) for x in labels(p)] for p in sheets.pages]
    # demo template pages are labelled P1, P2, P23, P24 and P3..P22, so labels equal booklet page numbers
    expect = []
    for i in range(6):
        expect += [sorted([24 - 2 * i, 1 + 2 * i]), sorted([2 + 2 * i, 23 - 2 * i])]
    assert [sorted(o) for o in order] == expect, (order, expect)
    # 3. the QR on the back cover decodes to the exact link (render page 24 and read it)
    import subprocess
    png = tmp / "back"
    subprocess.run(["pdftoppm", "-r", "200", "-f", "24", "-l", "24", "-png", str(d / "DEMO-0001_Mukamana_Alice_pages.pdf"), str(png)], check=True)
    try:
        import cv2
        img = cv2.imread(next(tmp.glob("back*.png")).as_posix())
        val, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
        want = "https://portal.example.rw/?t=" + Q.derive_token("demo-master-secret-demo-master-secret-1234", "DEMO-0001")
        assert val == want, val
    except ImportError:
        print("(install opencv-python-headless to also test the QR decoding)")
    # 4. page 2 carries the student's details
    assert "Alice Mukamana" in pages.pages[1].extract_text()
    print("selftest OK: 24 pages, 12 print sides, correct booklet order, identification page filled, QR decodes to the exact link")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("selftest")
    dm = sub.add_parser("demo")
    dm.add_argument("--out", default="exports/demo")
    mk = sub.add_parser("make")
    mk.add_argument("--student")
    mk.add_argument("--class", dest="cls")
    mk.add_argument("--all", action="store_true")
    mk.add_argument("--include-inactive", action="store_true")
    mk.add_argument("--photos", default="photos")
    mk.add_argument("--templates", default="templates")
    mk.add_argument("--out", default="exports/booklets")
    mk.add_argument("--pages-pdf", action="store_true")
    a = ap.parse_args()
    if a.cmd == "selftest":
        selftest()
    elif a.cmd == "demo":
        demo(a)
    else:
        if len(Q.MASTER) < 32:
            sys.exit("Set ELF_TOKEN_MASTER_SECRET first.")
        if not Q.QR_BASE.startswith("https://"):
            sys.exit("Set ELF_QR_BASE to the https address parents will open.")
        T, layout = load_templates(Path(a.templates))
        run(load_students(a), T, layout, a, Q.QR_BASE, Q.MASTER)
