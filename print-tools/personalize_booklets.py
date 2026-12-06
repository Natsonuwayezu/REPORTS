#!/usr/bin/env python3
"""
ECOLE LA FONTAINE - personalize_booklets.py
Takes the templates made by build_master.py and, for every student in ONE json file, adds
   - the student's photo (in the box of the student's class: N1 N2 N3 P1 ... P6) on the identification page
   - the student's information on the identification page
   - the student's QR code on the back cover (your ready-made QR image, never regenerated)
then puts the 24 pages in booklet order on 6 A4-landscape sheets (12 sides).
Needs only: pypdf, reportlab, pillow   (opencv is optional: it is used to check that each QR can be read)

Folders next to this script (change with the options):
  templates/   made by build_master.py
  photos/      one image per student, named with the student code (ELF-0001.jpg) or "First Last.jpg"
  qr_exports/  your QR images, e.g. PRIMARY_4/ELF-0001_Mukamana_Alice.png  (any sub-folders, file name starts with the code)
  students.json

Commands
  python personalize_booklets.py --check                         only report what is missing, makes nothing
  python personalize_booklets.py --student ELF-0001              ONE booklet: print it and scan the QR with a phone first
  python personalize_booklets.py --class "PRIMARY 4"             one class
  python personalize_booklets.py --all                           the whole school
Options: --merge (one big print file per class)  --pages-pdf (also the 24 pages in reading order)
         --photos DIR --qr DIR --templates DIR --out DIR --students FILE.json
PRINT: A4 landscape, double sided, flip on SHORT edge (Canon G3010: manual duplex).

students.json  (a list, or {"students": [...]}).  Only student_code is compulsory.
  student_code  full_name (or first_name + last_name)  class  date_of_birth  gender  year_of_admission
  father_name  father_phone  mother_name  mother_phone  remarks
  optional: photo (file path)  qr (file path)  photo_slot ("P4", overrides the class)
            photos: {"P3": "path", "P4": "path"}   one photo per class slot (several years on one page)
"""
import argparse, csv, io, json, re, sys, unicodedata
from pathlib import Path

from PIL import Image, ImageOps
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
MM = 72 / 25.4
W, H = 148.5 * MM, 210.0 * MM
IMG = {'.jpg', '.jpeg', '.png', '.webp'}
TEMPLATES = {'cover_front': 1, 'inside_front': 1, 'interior_master': 20, 'inside_back': 1, 'cover_back': 1}

# ------------------------------------------------------------------ layout (pixels of the artwork you supplied)
ID_PX = (1410, 2000)                      # identification page image
SLOTS = {                                 # photo frames: left, top, right, bottom
    'N1': (326, 133, 510, 332), 'N2': (669, 133, 870, 332), 'N3': (1029, 133, 1230, 332),
    'P1': (326, 354, 510, 553), 'P2': (670, 354, 870, 553), 'P3': (1029, 354, 1230, 553),
    'P4': (326, 575, 510, 774), 'P5': (670, 575, 870, 774), 'P6': (1029, 575, 1230, 774)}
FIELD_X, FIELD_X2 = 485, 1300             # text starts here, must stay left of here
FIELDS = [                                # key, y of the writing line, number of lines
    ('full_name', 916.5, 1), ('sdms_code', 970, 1), ('date_of_birth', 1023, 1), ('gender', 1076, 1),
    ('year_of_admission', 1129, 1), ('father_name', 1299, 1), ('father_phone', 1352, 1),
    ('mother_name', 1405.5, 1), ('mother_phone', 1459, 1), ('remarks', 1512, 2)]
REMARK_LINE2 = 1565
FONT_SIZE = 11.5
COMPLETE_KEYS = [('full_name', 'name'), ('gender', 'gender'), ('sdms_code', 'SDMS code'), ('date_of_birth', 'date of birth'), ('year_of_admission', 'year of admission'),
                 ('father_name', "father's name"), ('father_phone', "father's phone"), ('mother_name', "mother's name"), ('mother_phone', "mother's phone")]
QR_WINDOW_PX = (107, 948, 282, 1121)      # white window of the QR frame on the back cover (1000 x 1414 px per page)
BACK_PX = (1000, 1414)
QR_MARGIN_PX = 4

ALIASES = {
    'student_code': ('student_code', 'code', 'student_id'),
    'sdms_code': ('sdms_code', 'sdms'),
    'full_name': ('full_name', 'name', 'student_name', 'fullname'),
    'first_name': ('first_name', 'firstname', 'given_name'),
    'last_name': ('last_name', 'lastname', 'surname', 'family_name'),
    'class': ('class', 'class_name', 'classe', 'grade', 'level'),
    'date_of_birth': ('date_of_birth', 'dob', 'birth_date', 'birthdate'),
    'gender': ('gender', 'sex'),
    'year_of_admission': ('year_of_admission', 'admission_year', 'admission', 'year_admitted'),
    'father_name': ('father_name', 'father'),
    'father_phone': ('father_phone', 'father_phone_number', 'father_tel'),
    'mother_name': ('mother_name', 'mother'),
    'mother_phone': ('mother_phone', 'mother_phone_number', 'mother_tel'),
    'remarks': ('remarks', 'remark', 'notes'),
    'photo': ('photo', 'photo_path', 'image'),
    'qr': ('qr', 'qr_path', 'qr_file'),
    'photo_slot': ('photo_slot', 'slot'),
    'photos': ('photos',),
}


# ------------------------------------------------------------------ helpers
def norm(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '', s)


def safe(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode()
    return re.sub(r'[^A-Za-z0-9._-]+', '_', s).strip('_') or 'x'


WORDS = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'un': 1, 'deux': 2, 'trois': 3, 'quatre': 4, 'cinq': 5, 'six_': 6}


def class_slot(name):
    """'PRIMARY 4' -> 'P4', 'Nursery 2' / 'MATERNELLE 2' -> 'N2', 'P5' -> 'P5'. None if not understood."""
    t = norm(name)
    m = re.fullmatch(r'([np])([1-6])', t)
    if m:
        return (m.group(1) + m.group(2)).upper()
    num = re.search(r'([1-6])', t)
    n = int(num.group(1)) if num else next((v for k, v in WORDS.items() if k.strip('_') in t), None)
    if not n:
        return None
    if re.search(r'nurs|mat|ece|baby|pre', t):
        return f'N{n}' if n <= 3 else None
    if re.search(r'prim|p\d|class|year', t):
        return f'P{n}'
    return None


def pretty_date(v):
    v = str(v or '').strip()
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})', v)
    return f'{m.group(3)}/{m.group(2)}/{m.group(1)}' if m else v


def pretty_gender(v):
    v = str(v or '').strip()
    return {'m': 'Male', 'male': 'Male', 'f': 'Female', 'female': 'Female'}.get(v.lower(), v)


def load_students(path):
    data = json.loads(Path(path).read_text(encoding='utf-8-sig'))
    rows = data.get('students', data) if isinstance(data, dict) else data
    if isinstance(rows, dict):                                  # {"ELF-0001": {...}, ...}
        rows = [dict(v, student_code=v.get('student_code', k)) for k, v in rows.items()]
    out = []
    for r in rows:
        low = {k.lower().strip(): v for k, v in r.items()}
        s = {}
        for key, names in ALIASES.items():
            for n in names:
                if low.get(n) not in (None, ''):
                    s[key] = low[n]
                    break
        if not s.get('student_code'):
            print('  WARNING: a record without student_code was skipped:', str(r)[:80])
            continue
        s['student_code'] = str(s['student_code']).strip()
        if not s.get('full_name'):
            s['full_name'] = f"{s.get('first_name', '')} {s.get('last_name', '')}".strip()
        if not s.get('last_name') or not s.get('first_name'):
            parts = s['full_name'].split()
            s.setdefault('last_name', parts[-1] if parts else '')
            s.setdefault('first_name', ' '.join(parts[:-1]))
        s['class'] = str(s.get('class') or 'NO CLASS')
        s['date_of_birth'] = pretty_date(s.get('date_of_birth'))
        s['gender'] = pretty_gender(s.get('gender'))
        out.append(s)
    return out


def file_index(folder, exts, recursive=True):
    idx = {}
    if folder and Path(folder).is_dir():
        it = Path(folder).rglob('*') if recursive else Path(folder).iterdir()
        for p in it:
            if p.is_file() and p.suffix.lower() in exts:
                idx.setdefault(norm(p.stem), []).append(p)
    return idx


def resolve(path, base):
    p = Path(path)
    for cand in (p, Path(base) / p, HERE / p):
        if cand.exists():
            return cand
    return None


def find_photo(st, idx, json_dir):
    if st.get('photo'):
        p = resolve(st['photo'], json_dir)
        if p:
            return p
    for k in (st['student_code'], st['full_name'], f"{st['last_name']} {st['first_name']}"):
        if norm(k) in idx:
            return idx[norm(k)][0]
    return None


def find_qr(st, folder, json_dir):
    if st.get('qr'):
        p = resolve(st['qr'], json_dir)
        if p:
            return p
    code = norm(st['student_code'])
    hits = []
    if folder and Path(folder).is_dir():
        for p in Path(folder).rglob('*'):
            if p.suffix.lower() in ('.png', '.jpg', '.jpeg') and norm(re.split(r'[_ ]', p.stem)[0]) == code:
                hits.append(p)
    hits.sort(key=lambda p: (p.suffix.lower() != '.png', str(p)))
    return hits[0] if hits else None


def qr_reads_ok(path):
    try:
        import cv2
    except ImportError:
        return None
    img = cv2.imread(str(path))
    if img is None:
        return False
    val, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
    return bool(val)


pb_safe = lambda x: safe(x)


def built_codes(folders, marker):
    """student codes that already have a built file (name starts with the code, contains marker) in any of the folders."""
    done = set()
    for f in folders or []:
        if Path(f).is_dir():
            for q in Path(f).rglob('*.pdf'):
                if marker in q.name and not q.name.startswith('BATCH_'):
                    done.add(q.name.split('_')[0])
    return done


# ------------------------------------------------------------------ drawing
def register_fonts():
    for name, f in (('ELF', 'LiberationSans-Bold'), ('ELFR', 'LiberationSans-Regular')):
        p = HERE / 'fonts' / (f + '.ttf')
        if p.exists():
            pdfmetrics.registerFont(TTFont(name, str(p)))
        else:
            return ('Helvetica-Bold', 'Helvetica')
    return ('ELF', 'ELFR')


def fit_size(text, font, size, max_w):
    while size > 6 and stringWidth(text, font, size) > max_w:
        size -= 0.25
    return size


def wrap2(text, font, size, max_w):
    words, lines, cur = str(text).split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if stringWidth(t, font, size) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines[:2]


def photo_jpeg(path, w_px, h_px):
    im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    ratio = w_px / h_px
    iw, ih = im.size
    if iw / ih > ratio:
        nw = int(ih * ratio)
        im = im.crop(((iw - nw) // 2, 0, (iw - nw) // 2 + nw, ih))
    else:
        nh = int(iw / ratio)
        top = max(0, int((ih - nh) * 0.2))                      # keep faces: cut a little more from the bottom
        im = im.crop((0, top, iw, top + nh))
    im.thumbnail((int(w_px * 2.2), int(h_px * 2.2)))
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=90, dpi=(300, 300))
    b.seek(0)
    return ImageReader(b)


def id_overlay(st, photos, font):
    """photos: {slot: Path}. Returns a one-page PdfReader page for the identification page."""
    sx, sy = W / ID_PX[0], H / ID_PX[1]
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=(W, H))
    for slot, path in photos.items():
        l, t, r, bt = SLOTS[slot]
        x, y, w, h = (l + 3) * sx, H - (bt - 3) * sy, (r - l - 6) * sx, (bt - t - 6) * sy
        c.drawImage(photo_jpeg(path, r - l - 6, bt - t - 6), x, y, w, h)
        c.setFillColorRGB(1, 1, 1)                               # small class tag, bottom-left, keeps the year readable
        c.rect(x, y, 15, 9.5, stroke=0, fill=1)
        c.setFillColorRGB(0.1, 0.1, 0.1)
        c.setFont(font[0], 7)
        c.drawString(x + 2, y + 2.2, slot)
    maxw = (FIELD_X2 - FIELD_X) * sx
    c.setFillColorRGB(0.05, 0.05, 0.05)
    for key, ly, nlines in FIELDS:
        val = str(st.get(key, '') or '').strip()
        if not val:
            continue
        base = H - (ly - 6) * sy
        if nlines == 2:
            lines = wrap2(val, font[0], FONT_SIZE, maxw)
            size = FONT_SIZE
            c.setFont(font[0], size)
            c.drawString(FIELD_X * sx, base, lines[0])
            if len(lines) > 1:
                c.drawString(FIELD_X * sx, H - (REMARK_LINE2 - 6) * sy, lines[1])
        else:
            size = fit_size(val, font[0], FONT_SIZE, maxw)
            c.setFont(font[0], size)
            c.drawString(FIELD_X * sx, base, val)
    c.showPage()
    c.save()
    b.seek(0)
    return PdfReader(b).pages[0]


def qr_overlay(qr_path):
    sx, sy = W / BACK_PX[0], H / BACK_PX[1]
    x0, y0, x1, y1 = QR_WINDOW_PX
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=(W, H))
    c.setFillColorRGB(1, 1, 1)
    c.rect(x0 * sx, H - y1 * sy, (x1 - x0) * sx, (y1 - y0) * sy, stroke=0, fill=1)
    im = Image.open(qr_path).convert('L')
    k = max(1, -(-800 // im.size[0]))
    im = im.resize((im.size[0] * k, im.size[1] * k), Image.NEAREST)  # crisp square modules
    buf = io.BytesIO()
    im.save(buf, 'PNG')
    buf.seek(0)
    side = min(x1 - x0, y1 - y0) - 2 * QR_MARGIN_PX
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    c.drawImage(ImageReader(buf), (cx - side / 2) * sx, H - (cy + side / 2) * sy, side * sx, side * sy)
    c.showPage()
    c.save()
    b.seek(0)
    return PdfReader(b).pages[0]


# ------------------------------------------------------------------ assembling
def load_templates(folder):
    T = {}
    for name, count in TEMPLATES.items():
        p = Path(folder) / f'{name}.pdf'
        if not p.exists():
            sys.exit(f'Missing template {p}. Run build_master.py first.')
        r = PdfReader(str(p))
        if len(r.pages) != count:
            sys.exit(f'{p.name} must have {count} page(s), it has {len(r.pages)}.')
        for pg in r.pages:
            if abs(float(pg.mediabox.width) - W) > 3 or abs(float(pg.mediabox.height) - H) > 3:
                sys.exit(f'{p.name} is not A5 portrait.')
        T[name] = r
    return T


def build_pages(T, st, photos, qr_path, font):
    w = PdfWriter()

    def add(reader, i=0):
        w.add_page(reader.pages[i])
        return w.pages[-1]

    add(T['cover_front'])
    add(T['inside_front']).merge_page(id_overlay(st, photos, font))
    for i in range(20):
        add(T['interior_master'], i)
    add(T['inside_back'])
    p = add(T['cover_back'])
    if qr_path:
        p.merge_page(qr_overlay(qr_path))
    return w


def impose(writer):
    pages = list(writer.pages)
    n = len(pages)
    pw, ph = float(pages[0].mediabox.width), float(pages[0].mediabox.height)
    out = PdfWriter()
    for i in range(n // 4):
        for left, right in ((n - 1 - 2 * i, 2 * i), (2 * i + 1, n - 2 - 2 * i)):
            side = PageObject.create_blank_page(width=2 * pw, height=ph)
            side.merge_transformed_page(pages[left], Transformation().translate(0, 0))
            side.merge_transformed_page(pages[right], Transformation().translate(pw, 0))
            out.add_page(side)
    return out


# ------------------------------------------------------------------ main
def menu(a, students):
    """No options given: ask what to build."""
    classes = []
    for s in students:
        if s['class'] not in classes:
            classes.append(s['class'])
    print('\nECOLE LA FONTAINE - booklet builder\n  1  ONE student (you type the student code)\n  2  ONE class\n  3  The WHOLE school\n  4  Only report what is missing (builds nothing)')
    c = input('Choose 1-4: ').strip()
    if c == '1':
        a.student = input('Student code (example STU-2025-0001): ').strip()
    elif c == '2':
        for i, k in enumerate(classes, 1):
            print(f'  {i:>2}  {k}  ({sum(1 for s in students if s["class"] == k)} students)')
        a.cls = classes[int(input('Class number: ')) - 1]
    elif c == '3':
        a.all = True
    elif c == '4':
        a.check = True
    else:
        sys.exit('Cancelled.')
    if c in '123' and input('Only students with COMPLETE identification? (y/n): ').strip().lower().startswith('y'):
        a.complete_only = True
    if c in '123':
        a.merge = input('Also make one big print file per class? (y/n): ').strip().lower().startswith('y')

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--students', default=next((p for p in ('students.json', __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..', 'private-data', 'students.json')) if __import__('os').path.exists(p)), 'students.json'))
    ap.add_argument('--photos', default='photos')
    ap.add_argument('--qr', default='qr_exports')
    ap.add_argument('--templates', default=str(HERE / 'templates'))
    ap.add_argument('--out', default='exports')
    ap.add_argument('--student')
    ap.add_argument('--class', dest='cls')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--check', action='store_true', help='only report, make nothing')
    ap.add_argument('--complete-only', action='store_true', help='only students whose identification is complete (all 9 fields)')
    ap.add_argument('--merge', action='store_true', help='also one print file per class')
    ap.add_argument('--pages-pdf', action='store_true')
    ap.add_argument('--skip-built', nargs='+', metavar='DIR', help='skip students already built in these earlier output folders (build only the remaining)')
    ap.add_argument('--allow-missing-qr', action='store_true', help='make booklets even when a QR image is missing (NOT for printing)')
    ap.add_argument('--no-qr-read-test', action='store_true')
    a = ap.parse_args()

    sp = Path(a.students)
    if not sp.exists():
        sys.exit(f'students file not found: {sp}')
    students = load_students(sp)
    if not (a.student or a.cls or a.all or a.check):
        menu(a, students)
    if a.student:
        students = [s for s in students if s['student_code'].lower() == a.student.lower()]
    elif a.cls:
        students = [s for s in students if norm(s['class']) == norm(a.cls) or class_slot(s['class']) == class_slot(a.cls) and class_slot(a.cls)]
    elif not (a.all or a.check):
        sys.exit('Choose --student CODE, --class NAME, --all or --check (or run without options for the menu).')
    if not students:
        sys.exit('No students matched.')
    codes = [s['student_code'] for s in students]
    dup = sorted({c for c in codes if codes.count(c) > 1})
    if dup:
        sys.exit('Duplicate student codes in the json: ' + ', '.join(dup))

    json_dir = sp.resolve().parent
    pidx = file_index(a.photos, IMG, recursive=False)
    font = register_fonts()
    T = None if a.check else load_templates(a.templates)

    problems, rows, made, merged, incomplete = [], [], 0, {}, 0
    already = built_codes(a.skip_built, '_PRINT')
    photos_wanted = Path(a.photos).is_dir()
    out_dir = Path(a.out)
    for st in students:
        code = st['student_code']
        if pb_safe(code) in already:
            rows.append([code, st['full_name'], st['class'], '', '', '', 'already built earlier (skipped)'])
            continue
        slot = (str(st.get('photo_slot') or '').upper() or class_slot(st['class']))
        photos = {}
        for sl, pth in (st.get('photos') or {}).items():
            p = resolve(pth, json_dir)
            if p and sl.upper() in SLOTS:
                photos[sl.upper()] = p
        main_photo = find_photo(st, pidx, json_dir)
        if main_photo and slot in SLOTS:
            photos.setdefault(slot, main_photo)
        qr = find_qr(st, a.qr, json_dir)
        notes = []
        if photos_wanted and (not slot or slot not in SLOTS):
            notes.append(f'class "{st["class"]}" not understood: photo not placed')
        if photos_wanted and not photos:
            notes.append('no photo')
        if not qr:
            notes.append('NO QR IMAGE')
        else:
            ok = None if a.no_qr_read_test else qr_reads_ok(qr)
            if ok is False:
                notes.append('QR IMAGE CANNOT BE READ')
        gaps = [lab for k, lab in COMPLETE_KEYS if not str(st.get(k, '') or '').strip()]
        if gaps:
            notes.append('missing: ' + ', '.join(gaps))
        if a.complete_only and gaps:
            rows.append([code, st['full_name'], st['class'], '', '', 'yes' if qr else 'NO', '; '.join(notes)])
            incomplete += 1
            continue
        rows.append([code, st['full_name'], st['class'], slot or '', 'yes' if photos else 'NO', 'yes' if qr else 'NO', '; '.join(notes)])
        if any(n in ('NO QR IMAGE', 'QR IMAGE CANNOT BE READ') for n in notes) and not a.allow_missing_qr:
            problems.append(f'{code} {st["full_name"]}: skipped, {"; ".join(n for n in notes if "QR" in n)}')
            continue
        if a.check:
            continue
        pages = build_pages(T, st, photos, qr, font)
        d = out_dir / safe(st['class']).upper()
        d.mkdir(parents=True, exist_ok=True)
        stem = f"{safe(code)}_{safe(st['last_name'])}_{safe(st['first_name'])}"
        printed = impose(pages)
        with open(d / f'{stem}_PRINT.pdf', 'wb') as fh:
            printed.write(fh)
        if a.pages_pdf:
            with open(d / f'{stem}_pages.pdf', 'wb') as fh:
                pages.write(fh)
        if a.merge:
            merged.setdefault(safe(st['class']).upper(), []).append(d / f'{stem}_PRINT.pdf')
        made += 1
    if a.merge:
        for cls, files in merged.items():
            m = PdfWriter()
            for f in files:
                for pg in PdfReader(str(f)).pages:
                    m.add_page(pg)
            with open(out_dir / f'BATCH_{cls}_PRINT.pdf', 'wb') as fh:
                m.write(fh)

    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / 'check_report.csv', 'w', newline='', encoding='utf-8-sig') as fh:
        wr = csv.writer(fh)
        wr.writerow(['student_code', 'name', 'class', 'photo_slot', 'photo', 'qr', 'notes'])
        wr.writerows(rows)
    miss_photo = [r[0] for r in rows if r[4] == 'NO']
    miss_qr = [r[0] for r in rows if r[5] == 'NO']
    print(f'{len(students)} students | QR found: {len(students) - len(miss_qr)}' + (f' | skipped, incomplete identification: {incomplete}' if a.complete_only else ''))
    print(f'Complete identification: {sum(1 for r in rows if "missing:" not in r[6])} of {len(rows)}')
    for p in problems[:40]:
        print('  PROBLEM:', p)
    if photos_wanted and miss_photo:
        print(f'  No photo ({len(miss_photo)}): ' + ', '.join(miss_photo[:20]) + (' ...' if len(miss_photo) > 20 else ''))
    print('Report of every student: ' + str((out_dir / 'check_report.csv').resolve()))
    if not a.check:
        print(f'Done: {made} booklets in {out_dir.resolve()} (one folder per class).')
        print('PRINT: A4 landscape, double sided, flip on SHORT edge. Print ONE booklet and scan its QR with a phone before the rest.')


if __name__ == '__main__':
    main()
