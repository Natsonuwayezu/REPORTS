# ECOLE LA FONTAINE: Report Portal and Booklet. HANDOFF (26 November 2026)

Read this first. It lets a new chat continue the project without asking Nat to repeat anything. **No secret values are in this package and none must ever be written into a chat.**

---

## 0. How to start the next chat
1. Upload this whole package (`ELF_HANDOFF_PACKAGE.zip`) or at least this file plus `docs/ELF_Project_Plan.md`.
2. Make sure the Supabase connector is connected (the account that owns the project "ELF Parent Portal", see section 3).
3. First message to send: *"Continue the ELF report portal project from the handoff. Read 00_HANDOFF_READ_FIRST.md and the project plan, then start with section 8, item 1."*

## 1. Working rules (Nat's standing instructions)
- **Claude decides** the structure, order, tests and security. Nat only saves files, runs the commands Claude gives, and sends formats, schemas and printed outputs. Do not ask Nat technical questions he cannot answer; make the decision and explain it in one line.
- **Quality standard:** everything professional, premium and production-ready from the first version (design, code, tests, security, documentation). No plain or half-finished first versions. Nat will not repeat this.
- **Frontend is Nat's own design.** He built premium mockups (about 16 hours of work) and wants them kept exactly. Claude does the backends and wires the real API into his pages with minimal edits. Do not redesign his pages.
- When editing his documents, change only what he names. Do not undo earlier changes unless asked.
- **Secrets never go in chat.** Nat once pasted a candidate master-secret value in a chat; it was discarded and a new one was created. Confirm the secret stored in Supabase is the new one, not the leaked one (the leaked one began with `kCdb`).
- Nat does not want long lists of his domains read out, and dislikes being asked "what do you want"; give a recommendation and proceed.
- Mobile app: keep replies short and lead with the answer.

## 2. Project goal
A printed annual report booklet for every student (Nursery 1 to Primary 6), each with a **unique QR code** that opens a secure parent portal with the student's official published results (PDF/print), optional PIN, parents' "view more info" with change requests, and an admin portal to control publishing, locks and access. Three languages: English (default), French, Kinyarwanda.

## 3. Live infrastructure (all verified working)
**Supabase project "ELF Parent Portal"**: ref `jofgxbfhvfsninkzcaob`, region Frankfurt (eu-central-1), free tier, organization "School Demo". URL `https://jofgxbfhvfsninkzcaob.supabase.co`. Other projects in the connected account ("Students Identifications" paused, "School Demo") are unrelated and untouched.
- **Edge Functions** (all `verify_jwt=false`, each authenticates itself):
  - `portal-api` v4: public parent API (QR token, PIN, years, report, details, more_info, request_change, my_requests). Atomic PIN counter, per-visitor failure brake (HTTP 429 `rate_limited`), atomic change-request limit.
  - `portal-admin` v2: admin API (requires signed-in admin in `admin_users` and two-step verification aal2): me, meta, publication_history, dashboard, records_list, publish, student_search, student_get, student_update, set_pin, remove_pin, regenerate_qr, bulk_lock, settings_get/set, visibility_set, requests_list, request_review, logs, admins_list, admin_add, admin_set.
  - `portal-sync`: server-to-server (header `x-sync-key`): `sync_details`, `set_status`, `sync_term_results` (one class per request, dry run, arrives UNPUBLISHED; also accepts term `annual`).
  - `portal-verify`: server-to-server check that each QR hash matches the portal before a QR is made.
  - Fetch the exact sources with the Supabase tool `get_edge_function` (they are not duplicated in this package).
- **Secrets set in the project** (names only): `TOKEN_MASTER_SECRET`, `SYNC_API_KEY`. Nat keeps the values in his password manager, on paper and in his local `set_keys.ps1`. **If TOKEN_MASTER_SECRET is lost every printed QR dies.** Optional secret `REQUIRE_MFA` (default true).
- **Database (16 tables, RLS on, no public policies, nothing grantable to anon/authenticated; functions use the service role):** `classes`, `subjects`, `students` (+ date_of_birth, birthplace, nationality), `access_controls` (token_hash, token_version, qr_status active/locked/revoked, lock_reason, pin_enabled, pin_hash, pin_failed_attempts, pin_locked_until, hide_records), `term_results` (unique student_code+academic_year+term; term '1','2','3','annual'; report jsonb; totals; published, published_at, published_by, changed_since_published, verification_code), `assessment_results`, `term_visibility` (class_id 0 = all), `portal_settings` (singleton: global_pause, pause_message jsonb, hide_all_results), `sync_log`, `admin_users` (role admin/super_admin), `admin_log`, `scan_log` (ip_hash, never full tokens), `publication_events`, `student_private_info`, `guardian_contacts` (id = guardian id * 100000 + student id), `change_requests`. SQL functions: `take_pin_attempt`, `create_change_request`, trigger creating `access_controls` for each new student.
- **Tokens:** never stored. `token = base64url(HMAC_SHA256(TOKEN_MASTER_SECRET, 'qr:' + student_code + ':' + token_version))`; the database holds only `sha256(token)`. QR link = `<QR_BASE>/?t=<token>`.
- **First super admin:** Nat's own account `natsonuwayezu34@gmail.com` (exists in the project's Auth and in `admin_users`). Two-step verification is mandatory, so the admin API cannot be used until the admin frontend has the TOTP enrolment/verify flow (see `docs/ELF_Frontend_Brief.md` section 4).
- **Main school system:** a single-file HTML app calling Supabase directly (project URL `https://hejdppzparottbcnycjo.supabase.co`, NOT in the connected account). It stores teacher passwords in plain text, authenticates in the browser, and its RLS must be assumed open: **separate security task** (review RLS, hash passwords, move to Supabase Auth, change the default admin password). Real marks are in `marks`/`assessments`; everything named `session_*` is holiday marks and is ignored. Subject maxima are stored per level (`mg_max`, `ex_max`) only.
- **Hosting decided:** Cloudflare Pages (Direct Upload) for the parent site and later the admin site; parent address `portal.<school domain>`, admin `admin.<school domain>`. Nat already owns a domain on Cloudflare. The connected Cloudflare connector is read-only (cannot create DNS or deploy), so Nat does the 5 dashboard clicks (steps in the chat of 24 Nov and in `docs/ELF_Project_Plan.md`). **The QR address must be final before printing and can never change after.**

## 4. What is built, tested and delivered
| Item | State |
|---|---|
| Database, 4 functions, admin account | Live. 30+ API tests passed, one race defect found and fixed (`docs/ELF_QA_Report.md`) |
| `tools/elf_sync.py` | selftest passes (term maths, ties 1-1-3, annual sums). Commands: `selftest`, `details`, `status`, `results --year --term [--class] [--yes]`, `annual --year [--class] [--noncore "A,B"] [--yes]`. **Never run on real data yet.** Ports the school system's end-of-term logic (MG/EX scaling, totals, grades from `grading_scale`, competition ranks) |
| `tools/elf_qr.py` | selftest passes incl. QR decoding. `make --student/--class/--all`: derives token, verifies with `portal-verify`, writes PNG+SVG per class folder |
| `tools/elf_booklets.py` | selftest passes. Builds the 24-page booklet per student and imposes 12 A4 landscape sides (saddle stitch, flip on short edge). Needs `templates/` PDFs, `photos/`, optional `layout.json` |
| `tools/elf_backup.py` | compiles; backup/verify/restore of key tables. Never run |
| Parent pages | Nat's mockups wired to the API: `01-landing`, `02-pin`, `03-select`, `04-report-term` (`site/elf-portal-wired.zip`, deployable package `site/elf-parent-site-DEPLOY.zip` with root index redirect, security headers, noindex) |
| Docs | `docs/ELF_Backend_Contract_v2.md` is the authoritative API/data contract for frontends |

**Test data currently in the portal database (fake; delete before launch):** students `ELF-TEST-001/002/003` and `ELF-TEST-PIN1/PIN2/LOCKED/INACTIVE/HIDDEN/REVOKED/GRAD/VIS`, classes 9001/9002, subjects 9001/9002, `term_visibility` row for class 9002, one guardian row 900001/900002/900011. Test tokens such as `ELF-TEST-TOKEN-000000000001` and PIN `123456` for PIN1 exist only for these fake students.

## 5. Booklet structure (decided 25 Nov)
24 A5 pages, 148.5 x 210 mm, stapled, 6 sheets: p1 front cover; **p2 inside front cover = identification page** (student details + photo, generated); p3 = interior page 1 (blank); p4-p21 = nine report-card spreads (Nursery 1,2,3, Primary 1-6); p22 = interior page 20 (blank); p23 inside back cover; **p24 back cover with the unique QR**. Spreads face each other (even page left, odd page right).
Templates expected by `elf_booklets.py` (in `templates/`): `cover_front.pdf` (1 page), `inside_front.pdf` (1), `interior_master.pdf` (20), `inside_back.pdf` (1), `cover_back.pdf` (1), plus optional `layout.json` (mm from top-left: `photo` box, `fields[]`, `qr` box). Every page must be A5 portrait (tolerance 1 mm).

## 6. The interior master (20 pages): status and findings
Nat built `ECOLE_LA_FONTAINE_INTERIOR_MASTER.pdf` himself (another tool, PyMuPDF patching the three reference PDFs). It is exactly 20 A5 pages with blank first and last pages and works with `elf_booklets.py`.
Verification of his source zip (`ECOLE_LA_FONTAINE_INTERIOR_SOURCE.zip`, done 26 Nov):
- The script rebuilds 20 pages. **Primary pages 8-19 and the blank pages are identical to his PDF.** They are fine, but the original reference design has **no closing right border** on the right-hand pages (second sitting column): faithful to the source, optionally add a 0.7 pt border.
- **Nursery pages 2-7 differ between his uploaded PDF and the zip's rebuild.** His PDF still shows the defects its own QC report says were fixed (Maxima sub-headers wrap as "Inte/rro", "Exa/m"; wording "TRIMESTRE 1", "MATIÈRES PRINCIPALES", "LE CHEF D'ÉTABLISSEMENT"). The zip's rebuild has the QC wording but leaves **ghost text** under band labels because it covers old text with white boxes instead of redacting it. Neither nursery version is clean.
- **Work in progress (this package, `interior-nursery/`):** `build_nursery.py` redraws the two nursery pages as clean vector pages (ReportLab, Liberation Sans + Gelasio Bold, geometry measured from the original nursery reference, one shared row grid for both pages, wording per his QC list: Conduite, Pré-calcul, 1er/2e/3e Trimestre, DOMAINES D'APPRENTISSAGE PRINCIPAUX / AUTRES DOMAINES D'APPRENTISSAGE, APPRÉCIATIONS DE L'ENSEIGNANT(E), SIGNATURE DE L'ENSEIGNANT(E), SIGNATURE DU PARENT, ÉCHELLE D'APPRÉCIATION, LE DIRECTEUR DE L'ÉCOLE, typo "etle" fixed to "et le", Pourc(%) spelled consistently). **State: script written and runs; pages rendered but NOT yet inspected.** Remaining steps: (1) inspect and adjust; (2) overlay the original footer artwork (icons) with PyMuPDF `show_pdf_page` clip from the original nursery PDF; (3) splice into a NEW file `..._MASTER_v2.pdf` keeping his pages 1 and 8-20 byte-identical and replacing 2-7 by three copies of the clean pair; (4) QC: 20 pages A5, blanks truly blank, row alignment between paired pages (pdfplumber), text within bounds, render all pages and look at them. Do not overwrite his original; offer v2 as an option. Nat has not yet asked for or approved this change.

## 7. Facts about the paper reports (from his reference PDFs)
- Annual table columns: Maxima (Test, Exam, Total), Term 1, Term 2, Term 3 (each Test, Exam, Total, Perc%), Annual total (Test, Exam, Total, MAX, Perc%, Grade), Second sitting (%), Conduct row (40 per term, 120 annual), core and non-core subject groups, Total, Percentage, Position "…Out of…", remarks and signatures, grading scale (90-100 A+, 80-89 A, 75-79 B, 70-74 C, 60-69 D, 50-59 S, 00-49 F), first and final decision boxes (nursery: final only), headteacher UWAYO GANZA Eugene.
- Maxima: lower primary (P1-P3) Math/English/Kinyarwanda 50+50, SSRE/SET/French 40+40, Reading 20+20, Creative Arts 20+20, Sports 10+10 (total 320/320/640, annual MAX 300/240/120/60, 1920). Upper primary (P4-P6) Math/English/Kinyarwanda 90+90, SSRE/SET/French 50+50, Reading 40+40, Creative Arts 20+20, Sports 10+10 (490/490/980, annual 540/300/240/120/60, 2940). Nursery: 8 domains 50+50 (400/400/800, annual 300 each, 2400). **The school system stores subject maxima per level only, so it probably cannot represent these per-class maxima: compare after the real import (read the portal `subjects` table).** Conduct and second sitting are not in the database.
- Annual maths in the school system: annual totals are the sum of the three term totals (term maxima summed, including terms with no marks); annual position uses the combined assessments of the year. `elf_sync.py annual` reproduces this and produces the report shape in `docs/ELF_Backend_Contract_v2.md` section 4.
- Known caveat: the sync uses each student's CURRENT class, so importing past years needs the school system's roster history (`getRosterForClassAndYear`).

## 8. Next steps in priority order (all owned by Claude except where Nat acts)
1. **Real data import (Nat runs, Claude checks):** Nat saves the tools in `REPORTS\tools`, fills `set_keys.ps1` (main school system service key, SYNC_API_KEY, TOKEN_MASTER_SECRET, later ELF_PORTAL_SERVICE_KEY and ELF_QR_BASE), runs `. .\set_keys.ps1`, `python elf_sync.py selftest`, `python elf_sync.py details`, and sends back the printed output. Nat said he will provide **another database schema (or export) showing where the real students are**; adapt `build_details()` in `elf_sync.py` to it (the current mapping assumes the tables in his first `TABLES.md`: students, classes, subjects, families, guardians, assessments, marks, terms, academic_years, grading_scale; birthplace/nationality/insurance column names were guessed).
2. Claude verifies the portal tables by SQL, compares subject maxima with the paper formats, then **deletes all fake test data** and re-runs the security advisor.
3. Sync ONE class of term results (`results ... --class "..." `), compare one student with the school system's report, then the whole school; then `annual`.
4. Parent site online on Cloudflare Pages (Nat clicks), test with a real student; wire the remaining parent pages Nat is building (annual report, details, more info, request change, my requests, help, blocked) with `shared/api.js`-style minimal edits; the error state `rate_limited` needs a screen.
5. Make ONE QR (`elf_qr.py make --student`), print and scan it with a phone before any batch. Final QR address (`ELF_QR_BASE`) must be settled first.
6. Nat sends the four cover pages as A5 PDFs (front, inside front with empty boxes, inside back, back with empty QR box) and the photo folder (files named by student code or by name); Claude creates `layout.json` from the designs and runs a one-student booklet test, then class, then school. Print: A4 landscape, double sided, flip on SHORT edge; Canon G3010 has no automatic duplex (manual duplex).
7. Admin frontend (Nat designs, Claude wires): needs the Supabase Auth sign-in plus TOTP enrolment and verify flow, then the pages in `docs/ELF_Frontend_Brief.md` section 4 with the API in section 5 and `meta`/`publication_history` in the contract section 7.
8. Finish the nursery pages (section 6) if Nat wants them.
9. Backups: weekly `elf_backup.py backup` (store encrypted, contains personal data). Enable "leaked password protection" in Supabase Auth if the plan allows (security advisor warning); otherwise long unique admin passwords with two-step verification.
10. Separate security hardening of the main school system (see section 3).
11. Optional ideas not built: public "verify a report" page using `verification_code`; parent notifications; progress charts; restricting CORS to the portal domain (low value; access is token-based).

## 9. Decisions and design rules to keep
- Results arrive as unpublished drafts; admin publishes per student/class; a published record that changes is flagged `changed_since_published`. Locks, pauses, hidden terms and PIN sessions are checked on the server on every request.
- States (never explain why a student is blocked): `paused`, `not_found`, `locked`, `pin_required`, `inactive`, `unavailable`, `rate_limited`. Graduated and Transferred students keep full read access; only Inactive and locked block.
- PIN is optional (6 digits, set by admin, given to the parent separately, never printed on the booklet). 5 wrong tries lock it for 15 minutes. "View more info" masks ID/insurance/phones unless a PIN session exists.
- Student photo goes on the identification page; phone numbers and insurance numbers are better NOT printed on the booklet (it travels); the portal shows family details only after "View more info".
- Daily sync for student details; term results only when Nat runs the sync; status changes immediately.
- The identification page needs: name, student code, gender, date and place of birth, parents' names, photo (configurable in `layout.json`).

## 10. File inventory of this package
- `docs/ELF_Project_Plan.md`: folder layout on Nat's PC (`C:\Users\UK\Desktop\PROJECTS\REPORTS\{tools,site,exports,formats,templates,photos,docs}`), secrets table, order of work.
- `docs/ELF_Report_Portal_Design_Spec.md`: full design spec with wireframes (some details superseded, see the contract and this file).
- `docs/ELF_Frontend_Brief.md`: prompt and admin sign-in/API for frontend work.
- `docs/ELF_Backend_Contract_v2.md`: current parent API, states, report shapes (term and annual), fixtures, admin additions.
- `docs/ELF_QA_Report.md`: security and behaviour test results.
- `tools/`: the Python tools, `set_keys_TEMPLATE.ps1`, `test_sync.py`, and `SAMPLE_booklet_PRINT_demo.pdf` (fake data).
- `site/`: wired parent pages and the deployable Cloudflare package.
- `interior-nursery/`: nursery redraw in progress with fonts (Liberation Sans and Gelasio are OFL licensed).

## 11. UPDATE 27 Nov: the real school database schema (file `tables.md`, 555 KB export from Nat)
Same Supabase project as before (it also lists the `auth` tables). Row counts: **students 141**, guardians 262, `student_guardians` 262 (link table), families 21, classes 9 (per academic year), subjects 17, academic_years 1, terms 3, grading_scale 7, assessments 514, teachers 2. **`marks` has 0 rows: marks are not entered yet, so term results cannot be synced yet** (details can). Differences from the first `TABLES.md` that matter:
- `students` has no `family_id` or `guardian_name`; it holds `address`, `province/district/sector/cell/village`, `birthplace`, `nationality`, `medical_insurance`, `sdms_code`, `photo` (text, probably a file reference) and statuses beyond Active (check with `details --dry-run`).
- Guardians are linked through `student_guardians` (student_id, guardian_id, relationship); `guardians` also has `student_code`, `family_id`, national_id, phone, email, is_primary. `families` only holds codes and counts.
- `subjects` has **`is_core`** (core vs non-core: used automatically by `annual`), `ts_max`, `coefficient`, `academic_year_id`. `terms` has **`term_number`**, `midterm_date`, `end_of_term_date`. `marks` has `second_sitting_score`; there are `second_sitting_*` tables and **`conduct_scores`** (student, class, term, score; 0 rows): conduct and second sitting can be added to the report data later. `assessments` has `phase` and `assessment_category`.
- There are now `login_check`, `hash_admin_password`, `hash_teacher_password` SQL functions, so password hashing may already exist: still review RLS (separate security task).
- `elf_sync.py` (updated 27 Nov) maps this schema: `details --dry-run` prints classes, students per class, statuses (warns about statuses the portal rejects), guardians, and data-quality counts without sending; `details` sends; selftest covers the mapping. Next for Nat: run `selftest`, `details --dry-run`, send the printed output; then `details`.

## 12. UPDATE 28 Nov: real data imported, fake data deleted
- Nat ran `elf_sync.py details` on the real school database. Portal now holds **329 real students** (292 Active, 24 Inactive, 13 Transferred), 10 classes (NURSERY 1-3, PRIMARY 1A, 1B, 2-6; PRIMARY 6 has only 3 students), 17 subjects, 610 guardian rows, 329 private-info rows, 329 `access_controls` rows with a token hash each. Verified by SQL.
- Nat ran `python elf_qr.py make --all`: **292 QR files** (Active students only) saved in `REPORTS\REAL\qr_exports` (PNG+SVG per class), each verified against the portal. **Unconfirmed: which `ELF_QR_BASE` was used.** The template default is the placeholder `https://test.invalid`; if that was used the QR files are wrong and must be regenerated after the real portal address is fixed. Nat can check with `echo $env:ELF_QR_BASE` in the PowerShell window he used. Do not print before this is settled and a phone scan of one printed QR succeeds.
- All fake test data (11 test students, classes 9001/9002, subjects 9001/9002) was **deleted** from the portal; real data untouched; security advisor unchanged (only the intended "RLS enabled, no policy" notes plus the Auth leaked-password warning).
- Nat also ran `results` for **2026-2027 Term 1, PRIMARY 4**: 28 draft (unpublished) results, 614 assessment rows, types Mid-term, Quiz, Welcoming Test (no exam yet), averages 13.9 to 39.0 percent because the term is not finished. Do NOT publish until the term is complete.
- **Two mismatches between the school system and the paper booklet formats (needs Nat's decision with the head teacher):**
  1. Subject maxima. The system holds one scheme for all Primary classes (Mathematics, English, Kinyarwanda, French 50+50; SET and SSRE 40+40; Reading 20+20; Creative Arts 20+20; Sports 10+10), so a Primary 4 report is out of 660. The paper booklet uses lower primary (P1-P3: French 40+40, total 640) and upper primary (P4-P6: Math/English/Kinyarwanda 90+90, SSRE/SET/French 50+50, Reading 40+40, total 980). Portal reports follow the system (decision: the portal must match the system's report exactly), so portal and paper totals will disagree for upper primary unless the system's maxima are changed per class group.
  2. Nursery subject names. System: Pre-Calculé, Education Sante et Environnement, Français Ecriture, Français Lecture, Anglais, Expression Orale, Art Plastique, Developpement Sociale. Paper nursery card: Pré-calcul, Éveil au monde, Éveil scientifique, Pré-écriture, Arts plastiques, Expression orale, Santé et hygiène, Motricité et socialisation.
  Recommended: treat the paper formats as official and align the system's subjects (per class group) with them before the final results sync; then re-run `results` and `annual` and check one student per group.
- Still open from section 8: Cloudflare deployment and final QR address, cover pages and photos, admin frontend, remaining parent pages, nursery redraw decision, conduct and second sitting data.
