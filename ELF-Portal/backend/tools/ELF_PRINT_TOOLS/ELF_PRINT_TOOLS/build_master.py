#!/usr/bin/env python3
"""
ECOLE LA FONTAINE - build_master.py
Builds the COMPLETE BLANK report-card booklet (24 A5 pages) and the five template PDFs that
personalize_booklets.py needs.  Needs only:  pypdf, reportlab, pillow   (no PyMuPDF, no internet).

Folder next to this script:
  assets/interior_base.pdf      your approved 20-page interior (blank, 3 nursery pairs, 6 primary pairs, blank).
                                Only its PRIMARY pages (8-19) and the footer strip are reused.
  assets/cover_spread.png       cover artwork, back | spine | front   (landscape, split exactly in half)
  assets/inside_front_id.png    identification page (inside front cover)
  assets/about_page.png         philosophy / vision / mission page
  assets/slogan_page.png        "Every child has the potential..." page
  fonts/                        Liberation Sans + Gelasio (used to redraw the Nursery pages)

Run:   python build_master.py
Makes: templates/cover_front.pdf  inside_front.pdf  interior_master.pdf  inside_back.pdf  cover_back.pdf
       out/ELF_BOOKLET_SAMPLE_24pages.pdf   (reading order, 24 pages, A5)
       out/ELF_BOOKLET_SAMPLE_PRINT.pdf     (12 A4-landscape sides, ready to print duplex, flip on SHORT edge)

Where the two extra artwork pages go (change with the options, nothing else needs editing):
  --opening   about|slogan|blank   page 3, facing the identification page      (default: about)
  --closing   slogan|about|blank   page 23, inside back cover                  (default: slogan)
"""
import argparse, io, sys
from pathlib import Path

from PIL import Image
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.generic import ContentStream, FloatObject
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
MM = 72 / 25.4
W, H = 148.5 * MM, 210.0 * MM                         # A5 portrait in points

# ---------------------------------------------------------------- Nursery pages (clean vector redraw)
RED, HB, LB = (0.8627, 0.0392, 0.0784), (0.9529, 0.9098, 0.7843), (0.9647, 0.9294, 0.8314)
BLACK, WHITE, NAVY = (0, 0, 0), (1, 1, 1), (0.06, 0.06, 0.10)
LW = 0.7
X0, X1 = 18.7, 401.5
Y = [81.4, 101.6, 119.6, 136.9, 152.6, 171.4, 189.4, 208.1, 226.1, 244.9, 263.6, 279.4, 297.4, 319.1, 337.9, 355.9, 374.6, 395.6, 416.6, 437.6]
R = {k: (Y[i], Y[i + 1]) for i, k in enumerate(['h1', 'h2', 'conduct', 'band1', 's1', 's2', 's3', 's4', 's5', 's6', 'band2', 's7', 's8', 'total', 'pct', 'rank', 'remarks', 'sig', 'parent'])}
SUBJECTS = [('s1', 'Pré-calcul'), ('s2', 'Éveil au monde'), ('s3', 'Éveil scientifique'), ('s4', 'Pré-écriture'), ('s5', 'Arts plastiques'),
            ('s6', 'Expression orale'), ('s7', 'Santé et hygiène'), ('s8', 'Motricité et socialisation')]
# the three MAXIMA columns are a little wider than in the old file so "Interro" and "Exam" stay on ONE line
LEFT = [18.7, 108.0, 130.0, 152.0, 176.2, 199.9, 224.6, 250.1, 288.7, 313.1, 337.1, 362.6, 401.5]
RIGHT = [18.7, 50.2, 81.0, 114.0, 157.5, 194.2, 231.0, 272.2, 313.9, 360.4, 401.5]
COMPACT = 6.0                                          # one font size for every sub-heading of the first Nursery page


def py(y):
    return H - y


def register_fonts():
    f = HERE / 'fonts'
    for n, name in (('LS', 'LiberationSans-Regular'), ('LSB', 'LiberationSans-Bold'), ('GB', 'Gelasio-Bold'), ('GI', 'Gelasio-Italic'), ('GBI', 'Gelasio-BoldItalic')):
        p = f / (name + '.ttf')
        if not p.exists():
            sys.exit(f'Missing font file: {p}')
        pdfmetrics.registerFont(TTFont(n, str(p)))


def rect(c, x0, x1, y0, y1, fill=None):
    c.setLineWidth(LW)
    c.setStrokeColorRGB(*BLACK)
    c.setFillColorRGB(*(fill or WHITE))
    c.rect(x0, py(y1), x1 - x0, y1 - y0, stroke=1, fill=1)


def fit(text, font, size, maxw, minsize=5.4):
    while size > minsize and pdfmetrics.stringWidth(text, font, size) > maxw:
        size -= 0.1
    return size


def text(c, x0, x1, y0, y1, s, font='LSB', size=9, color=NAVY, align='c', pad=2.6, minsize=5.4, exact=False):
    lines = s.split('\n')
    if not exact:
        size = min(fit(l, font, size, x1 - x0 - 2 * pad, minsize) for l in lines)
    lead = size * 1.08
    top = (y0 + y1) / 2 - (len(lines) - 1) * lead / 2 + size * 0.34
    c.setFillColorRGB(*color)
    c.setFont(font, size)
    for i, l in enumerate(lines):
        y = py(top + i * lead)
        if align == 'c':
            c.drawCentredString((x0 + x1) / 2, y, l)
        else:
            c.drawString(x0 + pad, y, l)


def wrap(s, font, size, maxw):
    out, cur = [], ''
    for w in s.split():
        t = (cur + ' ' + w).strip()
        if pdfmetrics.stringWidth(t, font, size) <= maxw or not cur:
            cur = t
        else:
            out.append(cur)
            cur = w
    return '\n'.join(out + [cur])


def leader(c, x0, x1, y):
    c.setLineWidth(0.6)
    c.setDash(0.55, 1.35)
    c.setStrokeColorRGB(0.1, 0.1, 0.1)
    c.line(x0, py(y), x1, py(y))
    c.setDash()


def label(c, x, y, s):
    c.setFillColorRGB(*BLACK)
    c.setFont('GB', 9.5)
    c.drawString(x, py(y), s)
    return x + pdfmetrics.stringWidth(s, 'GB', 9.5)


def header_lines(c, first):
    if first:
        c.setFont('GB', 13)
        c.setFillColorRGB(*BLACK)
        c.drawCentredString((X0 + X1) / 2, py(30.6), 'BULLETIN ANNUEL PROGRESSIF')
        x = label(c, X0, 50.8, 'ANNÉE SCOLAIRE :')
        leader(c, x + 3, 243.0, 50.8)
        x = label(c, 254.6, 50.8, 'ÂGE :')
        leader(c, x + 3, 315.0, 50.8)
        x = label(c, X0, 71.2, 'CLASSE : MATERNELLE')
        leader(c, x + 3, x + 33, 71.2)
        x = label(c, 176.5, 71.2, 'DATE :')
        leader(c, x + 3, 275.0, 71.2)
        x = label(c, 288.7, 71.2, 'DATE :')
        leader(c, x + 3, 388.0, 71.2)
    else:                                              # continuation page starts with the DATE line only
        x = label(c, X0, 71.2, 'DATE :')
        leader(c, x + 3, x + 102, 71.2)


def sub(c, xs, key, labels, red=False, size=8.2, exact=False):
    y0, y1 = R[key]
    for i, l in enumerate(labels):
        rect(c, xs[i], xs[i + 1], y0, y1, RED if red else HB)
        text(c, xs[i], xs[i + 1], y0, y1, l, 'LSB', size, WHITE if red else NAVY, minsize=5.8, pad=1.0, exact=exact)


def grading(c):
    y = [446.6, 462.4, 478.9, 495.4]
    rect(c, X0, X1, y[0], y[1], HB)
    text(c, X0, X1, y[0], y[1], "ÉCHELLE D'APPRÉCIATION", 'LSB', 9.2)
    step = (X1 - X0) / 7
    for i, (a, g) in enumerate(zip(['90-100', '80-89', '75-79', '70-74', '60-69', '50-59', '00-49'], ['A+', 'A', 'B', 'C', 'D', 'S', 'F'])):
        xa, xb = X0 + i * step, X0 + (i + 1) * step
        rect(c, xa, xb, y[1], y[2])
        text(c, xa, xb, y[1], y[2], a, 'LSB', 9)
        rect(c, xa, xb, y[2], y[3])
        text(c, xa, xb, y[2], y[3], g, 'LSB', 9)


def nursery_left(c):
    header_lines(c, True)
    xs = LEFT
    rect(c, xs[0], xs[1], R['h1'][0], R['h2'][1], RED)
    text(c, xs[0], xs[1], R['h1'][0], R['h2'][1], 'MATIÈRES', 'LSB', 9.8, WHITE)
    for a, b, t in ((1, 4, 'MAXIMA'), (4, 8, 'TRIMESTRE 1'), (8, 12, 'TRIMESTRE 2')):
        rect(c, xs[a], xs[b], *R['h1'], HB)
        text(c, xs[a], xs[b], *R['h1'], t, 'LSB', 9.2)
    sub(c, xs[1:], 'h2', ['Interro', 'Exam', 'Total', 'Interro', 'Exam', 'Total', 'Pourc(%)', 'Interro', 'Exam', 'Total', 'Pourc(%)'],
        size=COMPACT, exact=True)
    rect(c, xs[0], xs[1], *R['conduct'])
    text(c, xs[0], xs[1], *R['conduct'], 'Conduite', 'LSB', 8.8)
    rect(c, xs[1], xs[4], *R['conduct'], HB)
    text(c, xs[1], xs[4], *R['conduct'], '40', 'LSB', 9.6)
    for a in (4, 8):
        rect(c, xs[a], xs[a + 3], *R['conduct'])
        rect(c, xs[a + 3], xs[a + 4], *R['conduct'])
    for k, t in (('band1', "DOMAINES D'APPRENTISSAGE PRINCIPAUX"), ('band2', "AUTRES DOMAINES D'APPRENTISSAGE")):
        rect(c, X0, X1, *R[k], HB)
        text(c, X0, X1, *R[k], t, 'LSB', 8.6, align='l', pad=3.2)
    for k, name in SUBJECTS:
        rect(c, xs[0], xs[1], *R[k])
        text(c, xs[0], xs[1], *R[k], wrap(name, 'LSB', 8.8, xs[1] - xs[0] - 6), 'LSB', 8.8, align='l', pad=3.0)
        for i, v in enumerate(('50', '50', '100')):
            rect(c, xs[1 + i], xs[2 + i], *R[k])
            text(c, xs[1 + i], xs[2 + i], *R[k], v, 'LS', 9.2, BLACK)
        for i in range(4, 12):
            rect(c, xs[i], xs[i + 1], *R[k])
    rect(c, xs[0], xs[1], *R['total'], LB)
    text(c, xs[0], xs[1], *R['total'], 'TOTAL', 'LSB', 9.4)
    for i, v in enumerate(('400', '400', '800')):
        rect(c, xs[1 + i], xs[2 + i], *R['total'], LB)
        text(c, xs[1 + i], xs[2 + i], *R['total'], v, 'LS', 9.2, BLACK, pad=0.8)
    for i in range(4, 12):
        rect(c, xs[i], xs[i + 1], *R['total'], LB)
    for k, lab in (('pct', 'POURCENTAGE'), ('rank', 'RANG'), ('remarks', "APPRÉCIATIONS DE L'ENSEIGNANT(E)"),
                   ('sig', "SIGNATURE DE L'ENSEIGNANT(E)"), ('parent', 'SIGNATURE DU PARENT')):
        rect(c, xs[0], xs[4], *R[k], LB)
        text(c, xs[0], xs[4], *R[k], lab, 'LSB', 9.4 if k in ('pct', 'rank') else 8.6)
        for a in (4, 8):
            rect(c, xs[a], xs[a + 4], *R[k], LB)
            if k == 'rank':
                text(c, xs[a], xs[a + 4], *R[k], '…….Sur…….', 'LSB', 9)
    grading(c)
    c.setFont('GBI', 9.4)
    c.setFillColorRGB(*BLACK)
    nb = 'NB : '
    msg = "Ce bulletin est valable lorsqu'il porte la signature de la direction et le cachet."
    wn, wm = pdfmetrics.stringWidth(nb, 'GBI', 9.4), pdfmetrics.stringWidth(msg, 'GI', 9.4)
    x = (X0 + X1) / 2 - (wn + wm) / 2
    c.drawString(x, py(514.0), nb)
    c.setFont('GI', 9.4)
    c.drawString(x + wn, py(514.0), msg)


def nursery_right(c):
    header_lines(c, False)
    xs = RIGHT
    rect(c, xs[0], xs[4], *R['h1'], HB)
    text(c, xs[0], xs[4], *R['h1'], 'TRIMESTRE 3', 'LSB', 9.2)
    rect(c, xs[4], xs[10], *R['h1'], RED)
    text(c, xs[4], xs[10], *R['h1'], 'TOTAL ANNUEL', 'LSB', 9.4, WHITE)
    sub(c, xs[0:5], 'h2', ['Interro', 'Exam', 'Total', 'Pourc(%)'])
    sub(c, xs[4:], 'h2', ['Interro', 'Exam', 'Total', 'MAX', 'Pourc(%)', 'Note'], red=True)
    rect(c, xs[0], xs[3], *R['conduct'])
    rect(c, xs[3], xs[4], *R['conduct'])
    rect(c, xs[4], xs[10], *R['conduct'], RED)
    text(c, xs[7], xs[8], *R['conduct'], '120', 'LSB', 9.4, WHITE)
    for k in ('band1', 'band2'):
        rect(c, xs[0], xs[10], *R[k], HB)
    for k, _ in SUBJECTS:
        for i in range(10):
            rect(c, xs[i], xs[i + 1], *R[k])
        text(c, xs[7], xs[8], *R[k], '300', 'LSB', 9.2)
    for i in range(10):
        rect(c, xs[i], xs[i + 1], *R['total'], LB)
    text(c, xs[7], xs[8], *R['total'], '2400', 'LSB', 9.2)
    for k in ('pct', 'rank', 'remarks', 'sig', 'parent'):
        rect(c, xs[0], xs[4], *R[k], LB)
        rect(c, xs[4], xs[10], *R[k], LB)
        if k == 'rank':
            text(c, xs[0], xs[4], *R[k], '…….Sur…….', 'LSB', 9)
            text(c, xs[4], xs[10], *R[k], '…….Sur…….', 'LSB', 9)
    top, bot, mid = 446.6, 514.6, 207.0
    c.setLineWidth(LW)
    c.setStrokeColorRGB(*BLACK)
    c.setFillColorRGB(*WHITE)
    c.rect(X0, py(bot), X1 - X0, bot - top, stroke=1, fill=1)
    c.line(mid, py(top), mid, py(bot))
    text(c, X0, mid, top, top + 16, 'DÉCISION FINALE', 'LSB', 9.4)
    for i, t in enumerate(['Promu(e)', 'Redoublant(e)', 'Promu(e) ailleurs', 'Redoublant(e) ailleurs']):
        yb = top + 25.5 + i * 12.2
        c.setLineWidth(0.7)
        c.rect(X0 + 5.2, py(yb), 6.4, 6.4, stroke=1, fill=0)
        c.setFillColorRGB(*BLACK)
        c.setFont('LS', 9.2)
        c.drawString(X0 + 15.2, py(yb - 0.6), t)
    text(c, mid, X1, top, top + 16, "LE CHEF D'ÉTABLISSEMENT", 'LSB', 9.4)
    text(c, mid, X1, top + 34, top + 50, 'UWAYO GANZA Eugene', 'LSB', 9.4)


def clip_page(page, x0, y0, x1, y1):
    """Return the page with everything outside the rectangle (PDF points, origin bottom-left) clipped away."""
    cs = ContentStream(page.get_contents(), page.pdf)
    head = [([], b'q'), ([FloatObject(x0), FloatObject(y0), FloatObject(x1 - x0), FloatObject(y1 - y0)], b're'), ([], b'W'), ([], b'n')]
    cs.operations = head + cs.operations + [([], b'Q')]
    page.replace_contents(cs)
    return page


def build_nursery_pair(base_reader):
    """Two clean Nursery pages (left, right), footer strip copied from the approved base file."""
    register_fonts()
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(W, H))
    nursery_left(c)
    c.showPage()
    nursery_right(c)
    c.showPage()
    c.save()
    buf.seek(0)
    pair = PdfReader(buf)
    w = PdfWriter()
    for i in (0, 1):
        w.add_page(pair.pages[i])
        # footer strip (red rule, address, phone, social, website) lives between 533 pt and 556 pt from the top
        tmp = PdfWriter()
        tmp.add_page(base_reader.pages[1 + i])
        strip = clip_page(tmp.pages[0], 15, H - 557, W - 15, H - 532)
        w.pages[-1].merge_page(strip)
    out = io.BytesIO()
    w.write(out)
    out.seek(0)
    return PdfReader(out)


# ---------------------------------------------------------------- artwork pages
def jpeg_reader(img, quality=93):
    b = io.BytesIO()
    img.convert('RGB').save(b, 'JPEG', quality=quality, subsampling=0, dpi=(300, 300))
    b.seek(0)
    return ImageReader(b)


def flatten(path):
    im = Image.open(path)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert('RGB')


def image_page(img):
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=(W, H))
    c.drawImage(jpeg_reader(img), 0, 0, W, H)
    c.showPage()
    c.save()
    b.seek(0)
    return PdfReader(b)


def blank_reader():
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=(W, H))
    c.showPage()
    c.save()
    b.seek(0)
    return PdfReader(b)


def cover_halves(path):
    im = flatten(path)
    w, h = im.size
    half = w // 2
    return im.crop((half, 0, w, h)), im.crop((0, 0, half, h))        # front = right half, back = left half


# white inner area of the QR frame on the back cover, in pixels of the 2000 x 1414 spread (left half = back cover)
QR_WINDOW_PX = (107, 920, 280, 1090)
SPREAD_PX = (2000, 1414)


def back_cover_page(img):
    """Back cover with the sample QR removed (empty white window with a faint 'QR' tag)."""
    b = io.BytesIO()
    c = canvas.Canvas(b, pagesize=(W, H))
    c.drawImage(jpeg_reader(img), 0, 0, W, H)
    sx, sy = W / (SPREAD_PX[0] / 2), H / SPREAD_PX[1]
    x0, y0, x1, y1 = QR_WINDOW_PX
    c.setFillColorRGB(1, 1, 1)
    c.rect(x0 * sx, H - y1 * sy, (x1 - x0) * sx, (y1 - y0) * sy, stroke=0, fill=1)
    c.setFillColorRGB(0.82, 0.82, 0.82)
    c.setFont('Helvetica-Bold', 9)
    c.drawCentredString((x0 + x1) / 2 * sx, H - (y0 + y1) / 2 * sy - 3, 'QR')
    c.showPage()
    c.save()
    b.seek(0)
    return PdfReader(b)


# ---------------------------------------------------------------- booklet assembly and imposition
def save(writer, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'wb') as fh:
        writer.write(fh)


def impose(pages):
    """Saddle stitch: n pages (multiple of 4) -> n/2 A4-landscape sides, two A5 pages per side."""
    n = len(pages)
    assert n % 4 == 0
    pw, ph = float(pages[0].mediabox.width), float(pages[0].mediabox.height)
    out = PdfWriter()
    for i in range(n // 4):
        for left, right in ((n - 1 - 2 * i, 2 * i), (2 * i + 1, n - 2 - 2 * i)):
            side = PageObject.create_blank_page(width=2 * pw, height=ph)
            side.merge_transformed_page(pages[left], Transformation().translate(0, 0))
            side.merge_transformed_page(pages[right], Transformation().translate(pw, 0))
            out.add_page(side)
    return out


def find(folder, stem):
    for ext in ('.png', '.jpg', '.jpeg', '.webp'):
        p = folder / (stem + ext)
        if p.exists():
            return p
    sys.exit(f'Missing artwork: {folder / (stem + ".png")}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--assets', default=str(HERE / 'assets'))
    ap.add_argument('--templates', default=str(HERE / 'templates'))
    ap.add_argument('--out', default=str(HERE / 'out'))
    ap.add_argument('--opening', choices=['about', 'slogan', 'blank'], default='about')
    ap.add_argument('--closing', choices=['about', 'slogan', 'blank'], default='slogan')
    a = ap.parse_args()
    assets, tdir, odir = Path(a.assets), Path(a.templates), Path(a.out)
    base_path = assets / 'interior_base.pdf'
    if not base_path.exists():
        sys.exit(f'Missing {base_path} (your approved 20-page interior).')
    base = PdfReader(str(base_path))
    if len(base.pages) != 20:
        sys.exit('interior_base.pdf must have 20 pages.')

    art = {'about': image_page(flatten(find(assets, 'about_page'))),
           'slogan': image_page(flatten(find(assets, 'slogan_page'))),
           'blank': blank_reader()}
    front_img, back_img = cover_halves(find(assets, 'cover_spread'))
    templates = {
        'cover_front': image_page(front_img),
        'inside_front': image_page(flatten(find(assets, 'inside_front_id'))),
        'inside_back': art[a.closing],
        'cover_back': back_cover_page(back_img),
    }

    # interior master: opening page, 3 x Nursery pair, 6 x Primary pair (pages 8-19 of the base file), closing blank page
    nursery = build_nursery_pair(base)
    interior = PdfWriter()
    interior.add_page(art[a.opening].pages[0])
    for _ in range(3):
        for i in (0, 1):
            interior.add_page(nursery.pages[i])
    for i in range(7, 19):
        interior.add_page(base.pages[i])
    interior.add_page(blank_reader().pages[0])
    assert len(interior.pages) == 20

    for name, rd in templates.items():
        w = PdfWriter()
        w.add_page(rd.pages[0])
        save(w, tdir / f'{name}.pdf')
    save(interior, tdir / 'interior_master.pdf')

    # complete blank sample: 24 pages in reading order + imposed print file
    booklet = PdfWriter()
    booklet.add_page(templates['cover_front'].pages[0])
    booklet.add_page(templates['inside_front'].pages[0])
    for p in interior.pages:
        booklet.add_page(p)
    booklet.add_page(templates['inside_back'].pages[0])
    booklet.add_page(templates['cover_back'].pages[0])
    assert len(booklet.pages) == 24
    save(booklet, odir / 'ELF_BOOKLET_SAMPLE_24pages.pdf')
    save(impose(list(booklet.pages)), odir / 'ELF_BOOKLET_SAMPLE_PRINT.pdf')
    print('Templates  :', tdir.resolve())
    print('Sample     :', (odir / 'ELF_BOOKLET_SAMPLE_24pages.pdf').resolve())
    print('Print file :', (odir / 'ELF_BOOKLET_SAMPLE_PRINT.pdf').resolve(), '(A4 landscape, duplex, flip on SHORT edge)')


if __name__ == '__main__':
    main()
