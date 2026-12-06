#!/usr/bin/env python3
"""
ECOLE LA FONTAINE - build_reportcards.py
Makes the A4 report card (one page per learner) from the marks exported from the portal (reportcards_data.json).

Commands (run in the print-tools folder):
   python build_reportcards.py --student STU-2026-0230 --term 1
   python build_reportcards.py --class "PRIMARY 5" --term 1 --merge
   python build_reportcards.py --all --term 1 --merge              every class: one PDF per learner + one merged PDF per class
   python build_reportcards.py --all --term 1 --merge --one-file   also ONE PDF for the whole school
Options: --year 2026-2027 (default)  --students FILE.json  --data FILE.json  --out DIR  --logo FILE.png
Results: reportcards_exports/<CLASS>/<code>_<LAST>_<First>_REPORT_T1.pdf , BATCH_<CLASS>_REPORTS_T1.pdf
Needs: reportlab, pypdf   (same as the other print tools)
"""
import argparse, json, sys
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import personalize_booklets as pb

RED = colors.HexColor('#9B1C1C')
GREY = colors.HexColor('#EEEEEE')
W, H = A4


def fonts():
    ok = True
    for name, f in (('ELF', 'LiberationSans-Bold'), ('ELFR', 'LiberationSans-Regular')):
        p = HERE / 'fonts' / (f + '.ttf')
        if p.exists():
            pdfmetrics.registerFont(TTFont(name, str(p)))
        else:
            ok = False
    return ('ELF', 'ELFR') if ok else ('Helvetica-Bold', 'Helvetica')


def num(v):
    if v is None or v == '':
        return '-'
    try:
        f = float(v)
        return str(int(f)) if f == int(f) else f'{f:.1f}'
    except (TypeError, ValueError):
        return str(v)


def card(row, st, term, font, logo, out):
    B, R = font
    c = canvas.Canvas(str(out), pagesize=A4)
    m = 15 * 2.835
    y = H - m
    if logo and Path(logo).exists():
        c.drawImage(str(logo), m, y - 55, 55, 55, preserveAspectRatio=True, mask='auto')
    c.setFillColor(RED)
    c.setFont(B, 17)
    c.drawCentredString(W / 2 + 20, y - 18, 'ECOLE LA FONTAINE')
    c.setFillColor(colors.black)
    c.setFont(R, 9)
    c.drawCentredString(W / 2 + 20, y - 32, 'Rubavu - Rugerero, Rwanda')
    c.setFont(B, 13)
    c.drawCentredString(W / 2 + 20, y - 52, f'REPORT CARD - TERM {term}  |  {row["year"]}')
    y -= 75
    c.setStrokeColor(RED)
    c.setLineWidth(1.2)
    c.line(m, y, W - m, y)
    y -= 18
    c.setFont(R, 10)
    info = [('Name', st['full_name']), ('Student code', row['code']), ('Class', row['class']),
            ('Gender', st.get('gender', '')), ('Date of birth', st.get('date_of_birth', ''))]
    for i, (k, v) in enumerate(info):
        x = m if i % 2 == 0 else W / 2 + 10
        if i % 2 == 0 and i:
            y -= 15
        c.setFont(R, 9)
        c.drawString(x, y, k + ':')
        c.setFont(B, 10)
        c.drawString(x + 70, y, str(v))
    y -= 25
    # table
    cols = [('SUBJECT', 215, 'l'), ('TEST /50', 62, 'c'), ('EXAM /50', 62, 'c'), ('TOTAL /100', 70, 'c'), ('%', 45, 'c'), ('GRADE', 45, 'c')]
    tw = sum(w for _, w, _ in cols)
    scale = (W - 2 * m) / tw
    cols = [(n, w * scale, a) for n, w, a in cols]
    rh = 20
    x = m
    c.setFillColor(RED)
    c.rect(m, y - rh + 5, W - 2 * m, rh, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont(B, 8)
    for n, w, a in cols:
        c.drawString(x + 4, y - 8, n) if a == 'l' else c.drawCentredString(x + w / 2, y - 8, n)
        x += w
    y -= rh
    for i, s in enumerate(row['report'].get('subjects', [])):
        if i % 2 == 0:
            c.setFillColor(GREY)
            c.rect(m, y - rh + 5, W - 2 * m, rh, stroke=0, fill=1)
        c.setFillColor(colors.black)
        vals = [s.get('name', ''), num(s.get('test_mark')), num(s.get('exam_mark')), num(s.get('mark')), num(s.get('percentage')), s.get('grade') or '-']
        x = m
        for (n, w, a), v in zip(cols, vals):
            c.setFont(B if n in ('GRADE', 'TOTAL /100') else R, 9.5)
            c.drawString(x + 4, y - 8, str(v)) if a == 'l' else c.drawCentredString(x + w / 2, y - 8, str(v))
            x += w
        y -= rh
    c.setStrokeColor(colors.grey)
    c.setLineWidth(0.5)
    c.line(m, y + 5, W - m, y + 5)
    y -= 12
    # summary
    box = [('TOTAL', f'{num(row["total"])} / {num(row["max"])}'), ('AVERAGE', f'{num(row["avg"])} %'), ('GRADE', row['grade'] or '-'),
           ('POSITION', f'{num(row["rank"])} / {num(row["size"])}')]
    bw = (W - 2 * m - 30) / 4
    for i, (k, v) in enumerate(box):
        bx = m + i * (bw + 10)
        c.setStrokeColor(RED)
        c.setLineWidth(1)
        c.rect(bx, y - 38, bw, 42, stroke=1, fill=0)
        c.setFillColor(colors.grey)
        c.setFont(R, 8)
        c.drawCentredString(bx + bw / 2, y - 8, k)
        c.setFillColor(colors.black)
        c.setFont(B, 14)
        c.drawCentredString(bx + bw / 2, y - 28, str(v))
    y -= 70
    conduct = row['report'].get('conduct')
    if conduct:
        c.setFont(R, 9)
        c.drawString(m, y, 'Conduct: ' + str(conduct))
        y -= 18
    dec = row['report'].get('decisions')
    if isinstance(dec, dict) and dec.get('decision'):
        c.setFont(R, 9)
        c.drawString(m, y, 'Decision: ' + str(dec['decision']))
        y -= 18
    # comments and signatures
    y = max(y, 190)
    for label in ("Teacher's comment", "Headteacher's comment"):
        c.setFont(R, 9)
        c.setFillColor(colors.black)
        c.drawString(m, y, label + ':')
        c.setStrokeColor(colors.grey)
        c.line(m + 105, y - 2, W - m, y - 2)
        c.line(m, y - 22, W - m, y - 22)
        y -= 48
    for i, label in enumerate(("Teacher's signature", "Headteacher's signature", "Parent's signature")):
        sx = m + i * ((W - 2 * m) / 3)
        c.line(sx, 75, sx + 140, 75)
        c.setFont(R, 8)
        c.drawString(sx, 63, label)
    c.setFont(R, 7)
    c.setFillColor(colors.grey)
    c.drawCentredString(W / 2, 32, 'Grading: A+ excellent ... F needs support. Results shown are those recorded for this term. Official results: scan the QR code on the report booklet.')
    c.showPage()
    c.save()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    dflt_s = next((p for p in (HERE / 'students.json', HERE.parent / 'private-data' / 'students.json') if p.exists()), HERE / 'students.json')
    dflt_d = next((p for p in (HERE / 'reportcards_data.json', HERE.parent / 'private-data' / 'reportcards_data.json') if p.exists()), HERE / 'reportcards_data.json')
    ap.add_argument('--students', default=str(dflt_s))
    ap.add_argument('--data', default=str(dflt_d))
    ap.add_argument('--year', default='2026-2027')
    ap.add_argument('--term', required=True, choices=['1', '2', '3'])
    ap.add_argument('--student')
    ap.add_argument('--class', dest='cls')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--merge', action='store_true')
    ap.add_argument('--one-file', action='store_true', help='also one PDF with the whole school')
    ap.add_argument('--out', default='reportcards_exports')
    ap.add_argument('--logo', default=next((str(p) for p in (HERE / 'assets' / 'logo.png', HERE.parent / 'parent-site' / 'shared' / 'assets' / 'logo.png') if p.exists()), ''))
    a = ap.parse_args()
    if not (a.student or a.cls or a.all):
        sys.exit('Choose --student CODE, --class NAME or --all')
    studs = {s['student_code']: s for s in pb.load_students(a.students)}
    rows = [r for r in json.loads(Path(a.data).read_text(encoding='utf-8')) if r['year'] == a.year and str(r['term']) == a.term]
    if a.student:
        rows = [r for r in rows if r['code'].lower() == a.student.lower()]
    elif a.cls:
        rows = [r for r in rows if pb.norm(r['class']) == pb.norm(a.cls)]
    if not rows:
        sys.exit('No results found for that year/term/selection.')
    font = fonts()
    out = Path(a.out)
    merged, made, skipped = {}, 0, []
    order = ['NURSERY 1', 'NURSERY 2', 'NURSERY 3', 'PRIMARY 1A', 'PRIMARY 1B', 'PRIMARY 2', 'PRIMARY 3', 'PRIMARY 4', 'PRIMARY 5', 'PRIMARY 6']
    rows.sort(key=lambda r: (order.index(r['class']) if r['class'] in order else 99, studs.get(r['code'], {}).get('full_name', r['code'])))
    for r in rows:
        st = studs.get(r['code'])
        if not st:
            skipped.append(r['code'])
            continue
        cls = pb.safe(r['class']).upper()
        d = out / cls
        d.mkdir(parents=True, exist_ok=True)
        f = d / f"{pb.safe(r['code'])}_{pb.safe(st['last_name'])}_{pb.safe(st['first_name'])}_REPORT_T{a.term}.pdf"
        card(r, st, a.term, font, a.logo, f)
        merged.setdefault(cls, []).append(f)
        made += 1
    if a.merge or a.one_file:
        allw = PdfWriter()
        for cls, files in merged.items():
            m = PdfWriter()
            for f in files:
                for pg in PdfReader(str(f)).pages:
                    m.add_page(pg)
                    allw.add_page(pg)
            if a.merge:
                with open(out / f'BATCH_{cls}_REPORTS_T{a.term}.pdf', 'wb') as fh:
                    m.write(fh)
        if a.one_file:
            with open(out / f'ALL_SCHOOL_REPORTS_T{a.term}.pdf', 'wb') as fh:
                allw.write(fh)
    print(f'{made} report cards made in {out.resolve()}' + (f' | no student record for: {", ".join(skipped)}' if skipped else ''))


if __name__ == '__main__':
    main()
