#!/usr/bin/env python3
"""
ECOLE LA FONTAINE - build_covers.py
Makes ONLY the pages that are different for every learner:
   front cover | inside front cover (identification page) | inside back cover | back cover (with the learner's QR)
The 20 inside pages are the same for everybody: print them once (option --interior) and add them to every cover.

Two formats (--format):
   a4    ONE A4-landscape sheet per learner, printed double sided, flip on the SHORT edge
            side 1 (outside): back cover | front cover      side 2 (inside): inside front | inside back
            Fold it in the middle and put the 5 inside sheets in it.
   a5    4 separate A5-portrait pages in reading order: front cover, inside front, inside back, back cover
   both  (default) makes both

Commands (same options as personalize_booklets.py):
   python3 build_covers.py                         menu
   python3 build_covers.py --student STU-2025-0001
   python3 build_covers.py --class "PRIMARY 4"
   python3 build_covers.py --all  [--complete-only] [--merge] [--format a4|a5|both]
   python3 build_covers.py --interior              also makes the common 20 inside pages (A4 sheets + A5 pages)
Options: --students FILE.json --photos DIR --qr DIR --templates DIR --out DIR --allow-missing-qr --no-qr-read-test
Results: covers_exports/<CLASS>/<code>_<LAST>_<First>_COVER_A4.pdf and _COVER_A5.pdf,
         with --merge: BATCH_<CLASS>_COVERS_A4.pdf / _A5.pdf (every learner of the class in one file, same order as the list)
"""
import argparse, csv, sys
from pathlib import Path
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
sys.path.insert(0, str(Path(__file__).resolve().parent))
import personalize_booklets as pb

W, H = pb.W, pb.H


def four_pages(T, st, photos, qr, font):
    w = PdfWriter()
    w.add_page(T['cover_front'].pages[0])
    w.add_page(T['inside_front'].pages[0]); w.pages[-1].merge_page(pb.id_overlay(st, photos, font))
    w.add_page(T['inside_back'].pages[0])
    w.add_page(T['cover_back'].pages[0])
    if qr:
        w.pages[-1].merge_page(pb.qr_overlay(qr))
    return w


def a4_sheet(w):
    """w = front, inside front, inside back, back  ->  2 sides of one A4 landscape sheet."""
    p = list(w.pages)
    front, ifront, iback, back = p
    out = PdfWriter()
    for left, right in ((back, front), (ifront, iback)):
        side = PageObject.create_blank_page(width=2 * W, height=H)
        side.merge_transformed_page(left, Transformation().translate(0, 0))
        side.merge_transformed_page(right, Transformation().translate(W, 0))
        out.add_page(side)
    return out


def interior(T, out_dir):
    w = PdfWriter()
    for i in range(20):
        w.add_page(T['interior_master'].pages[i])
    with open(out_dir / 'INTERIOR_20pages_A5.pdf', 'wb') as fh:
        w.write(fh)
    n = 20
    pages = list(w.pages)
    o = PdfWriter()
    for i in range(n // 4):
        for l, r in ((n - 1 - 2 * i, 2 * i), (2 * i + 1, n - 2 - 2 * i)):
            side = PageObject.create_blank_page(width=2 * W, height=H)
            side.merge_transformed_page(pages[l], Transformation().translate(0, 0))
            side.merge_transformed_page(pages[r], Transformation().translate(W, 0))
            o.add_page(side)
    with open(out_dir / 'INTERIOR_5sheets_A4_PRINT.pdf', 'wb') as fh:
        o.write(fh)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--students', default=next((p for p in ('students.json', __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..', 'private-data', 'students.json')) if __import__('os').path.exists(p)), 'students.json'))
    ap.add_argument('--photos', default='photos')
    ap.add_argument('--qr', default='qr_exports')
    ap.add_argument('--templates', default=str(pb.HERE / 'templates'))
    ap.add_argument('--out', default='covers_exports')
    ap.add_argument('--student')
    ap.add_argument('--class', dest='cls')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--format', choices=['a4', 'a5', 'both'], default='both')
    ap.add_argument('--complete-only', action='store_true')
    ap.add_argument('--merge', action='store_true')
    ap.add_argument('--interior', action='store_true')
    ap.add_argument('--skip-built', nargs='+', metavar='DIR', help='skip students already built in these earlier output folders (build only the remaining)')
    ap.add_argument('--allow-missing-qr', action='store_true')
    ap.add_argument('--no-qr-read-test', action='store_true')
    a = ap.parse_args()
    sp = Path(a.students)
    if not sp.exists():
        sys.exit(f'students file not found: {sp}')
    students = pb.load_students(sp)
    if not (a.student or a.cls or a.all or a.interior):
        print('\nECOLE LA FONTAINE - covers builder\n  1  ONE student\n  2  ONE class\n  3  The WHOLE school\n  4  Only the common 20 inside pages')
        c = input('Choose 1-4: ').strip()
        classes = []
        for s in students:
            if s['class'] not in classes:
                classes.append(s['class'])
        if c == '1':
            a.student = input('Student code: ').strip()
        elif c == '2':
            for i, k in enumerate(classes, 1):
                print(f'  {i:>2}  {k}')
            a.cls = classes[int(input('Class number: ')) - 1]
        elif c == '3':
            a.all = True
        elif c == '4':
            a.interior = True
        else:
            sys.exit('Cancelled.')
        if c in '123':
            f = input('Format: a4 (one sheet) / a5 (4 pages) / both [both]: ').strip().lower()
            a.format = f if f in ('a4', 'a5') else 'both'
            a.merge = input('Also one big file per class? (y/n): ').strip().lower().startswith('y')
            a.complete_only = input('Only COMPLETE identification? (y/n): ').strip().lower().startswith('y')
    out_dir = Path(a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    T = pb.load_templates(a.templates)
    if a.interior:
        interior(T, out_dir)
        print(f'Common inside pages made in {out_dir.resolve()}: INTERIOR_5sheets_A4_PRINT.pdf (print one set per booklet) and INTERIOR_20pages_A5.pdf')
    if a.student:
        students = [s for s in students if s['student_code'].lower() == a.student.lower()]
    elif a.cls:
        students = [s for s in students if pb.norm(s['class']) == pb.norm(a.cls) or pb.class_slot(s['class']) == pb.class_slot(a.cls) and pb.class_slot(a.cls)]
    elif not a.all:
        return
    if not students:
        sys.exit('No students matched.')
    json_dir = sp.resolve().parent
    pidx = pb.file_index(a.photos, pb.IMG, recursive=False)
    font = pb.register_fonts()
    made, rows, merged = 0, [], {}
    already = pb.built_codes(a.skip_built, '_COVER_')
    for st in students:
        code = st['student_code']
        if pb.safe(code) in already:
            rows.append([code, st['full_name'], st['class'], 'already built', 'built in an earlier folder']); continue
        slot = str(st.get('photo_slot') or '').upper() or pb.class_slot(st['class'])
        photos = {}
        for sl, pth in (st.get('photos') or {}).items():
            p = pb.resolve(pth, json_dir)
            if p and sl.upper() in pb.SLOTS:
                photos[sl.upper()] = p
        mp = pb.find_photo(st, pidx, json_dir)
        if mp and slot in pb.SLOTS:
            photos.setdefault(slot, mp)
        qr = pb.find_qr(st, a.qr, json_dir)
        notes = []
        if not qr:
            notes.append('NO QR IMAGE')
        elif not a.no_qr_read_test and pb.qr_reads_ok(qr) is False:
            notes.append('QR IMAGE CANNOT BE READ')
        gaps = [lab for k, lab in pb.COMPLETE_KEYS if not str(st.get(k, '') or '').strip()]
        if gaps:
            notes.append('missing: ' + ', '.join(gaps))
        if a.complete_only and gaps:
            rows.append([code, st['full_name'], st['class'], 'skipped', '; '.join(notes)]); continue
        if any(n.startswith(('NO QR', 'QR IMAGE')) for n in notes) and not a.allow_missing_qr:
            rows.append([code, st['full_name'], st['class'], 'SKIPPED', '; '.join(notes)]); continue
        w = four_pages(T, st, photos, qr, font)
        d = out_dir / pb.safe(st['class']).upper()
        d.mkdir(parents=True, exist_ok=True)
        stem = f"{pb.safe(code)}_{pb.safe(st['last_name'])}_{pb.safe(st['first_name'])}"
        cls = pb.safe(st['class']).upper()
        if a.format in ('a4', 'both'):
            f = d / f'{stem}_COVER_A4.pdf'
            with open(f, 'wb') as fh:
                a4_sheet(w).write(fh)
            merged.setdefault((cls, 'A4'), []).append(f)
        if a.format in ('a5', 'both'):
            f = d / f'{stem}_COVER_A5.pdf'
            with open(f, 'wb') as fh:
                w.write(fh)
            merged.setdefault((cls, 'A5'), []).append(f)
        rows.append([code, st['full_name'], st['class'], 'made', '; '.join(notes)])
        made += 1
    if a.merge:
        for (cls, fm), files in merged.items():
            m = PdfWriter()
            for f in files:
                for pg in PdfReader(str(f)).pages:
                    m.add_page(pg)
            with open(out_dir / f'BATCH_{cls}_COVERS_{fm}.pdf', 'wb') as fh:
                m.write(fh)
    with open(out_dir / 'covers_report.csv', 'w', newline='', encoding='utf-8-sig') as fh:
        wr = csv.writer(fh); wr.writerow(['student_code', 'name', 'class', 'result', 'notes']); wr.writerows(rows)
    skipped = [r for r in rows if r[3] in ('SKIPPED', 'skipped')]
    print(f"already built earlier: {sum(1 for r in rows if r[3] == 'already built')}")
    print(f'{made} cover sets made in {out_dir.resolve()} | skipped: {len(skipped)} (see covers_report.csv)')
    for r in skipped[:15]:
        print('  skipped:', r[0], r[1], '-', r[4])


if __name__ == '__main__':
    main()
