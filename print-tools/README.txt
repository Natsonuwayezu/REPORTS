ECOLE LA FONTAINE - PRINT TOOLS (Python with pypdf, reportlab, pillow)

FOLDER
  build_master.py            builds the blank booklet + templates from assets/ (run again ONLY when a design changes)
  personalize_booklets.py    builds the booklets of the students
  students.json              all identification data (292 active students); kept in ../private-data/ and found automatically
  assets/                    the artwork: cover_spread.png, inside_front_id.png, about_page.png, slogan_page.png, interior_base.pdf
  fonts/  templates/  out/   (templates/ and out/ are made by build_master.py)
  qr_exports/                YOUR QR images, any sub-folders, file name starting with the student code (STU-2025-0001_...png)
  exports/                   the finished booklets (made by personalize_booklets.py)

STEP 1  python build_master.py     -> templates/ and out/ELF_BOOKLET_SAMPLE_24pages.pdf

STEP 2  python personalize_booklets.py
        With no options it shows a menu: one student (type the code) / one class / whole school / only report what is missing.
        Or directly:
          --student STU-2025-0001      --class "PRIMARY 4"      --all      --check
          --complete-only              only students whose 9 identification fields are all filled
          --merge                      one big print file per class
        Results: exports/<CLASS>/<code>_<LAST>_<First>_PRINT.pdf and exports/check_report.csv (what is missing for each student)
        A student without a QR image is never built.

CHANGING A DESIGN (cover, ID page, about page, slogan page)
  1. Replace the file in assets/ keeping the same name and the same proportions (A5 portrait: cover_spread = back|front, 2 x A5 wide).
  2. python build_master.py     3. python personalize_booklets.py ...
  If the ID page boxes/lines or the QR frame move, tell Claude (positions are listed at the top of personalize_booklets.py).

students.json: only student_code is compulsory (it finds the QR image). "sdms_code" is what is printed on the ID page.
PRINT   A4 landscape, double sided, flip on SHORT edge (Canon G3010: manual duplex).

COVERS ONLY (build_covers.py): front cover, inside front (identification), inside back, back cover (QR) for each learner
  python3 build_covers.py --class "PRIMARY 4" --merge          (--format a4 | a5 | both; default both)
  python3 build_covers.py --interior                           the 20 common inside pages, made once
  a4: one A4-landscape sheet per learner, double sided, flip on SHORT edge. Fold it around the 5 inside sheets.
  a5: 4 separate A5 pages in reading order.   Results in covers_exports/<CLASS>/
