# ECOLE LA FONTAINE — Student Report Booklet and Parent Portal
**Design specification, v0.1 (22 November 2026)**
Owner: Nat (Natson UWAYEZU), developer of the school management system.
Status: design agreed in conversation, nothing built yet. Written so another reviewer (human or AI) can comment, challenge or redesign.

---

## 1. Goal

1. A printed annual report booklet for every student (Nursery 1 to Primary 6), redesigned at the head teacher's request.
2. A unique QR code on each booklet that opens a secure parent portal where the parent sees the student's official published results, with PDF download.
3. A separate portal database and admin area, so the main school system is never exposed to parents and the school can control exactly what each family sees.

### Principles
- **Backend calculates, frontend only displays.** Totals, grades, ranks and visibility are decided on the server. The browser never receives data it must hide.
- **Main school system stays private.** One-way push into a separate portal database. The portal holds no keys to the main system.
- **Unpublished means not readable.** Only rows flagged published are ever returned to parents.
- **Neutral messages** for blocked students. The QR never reveals why (for example unpaid fees).

---

## 2. Summary of agreed decisions

| Area | Decision |
|---|---|
| Booklet size | A4 landscape sheet folded in half, each page 148 x 210 mm (A5 portrait), stapled in the middle |
| Booklet pages | 28 pages: 1 cover sheet + 6 inner sheets |
| Class pages | One two-page spread per class: Nursery 1-3 + 1 spare, Primary 1-6 + 1 spare = 11 spreads |
| Class table | One continuous table across the spread: subjects + maxima + Term 1 on the left page; Term 2, Term 3, Annual on the right page. No repetition on the right page |
| Marks in booklet | Booklet printed blank, marks written by hand by teachers from the school system |
| Unique parts | Identification page (inside front cover) and QR on back cover, generated per student by the system. Everything else is identical for all students |
| Cover design | Designed in Canva (red, gold, white, waves), school's own photos, exported as PDF Print |
| QR content | Unique link with a long random token. Token is stored (not only hashed) so reprints give the same QR |
| PIN | Optional per student, only for families who want it or if data is thought compromised |
| Databases | Second, separate Supabase project for the portal. Main system is also Supabase |
| Student details sync | Once a day |
| Marks sync | Never automatic. Admin clicks "Sync term results" at end of term. Marks arrive as unpublished drafts |
| Inactive status | Synced automatically and makes that student's QR show an "inactive" notice |
| Publishing | `published` column per student per term; publishing page with Publish / Unpublish per record and bulk publish by class |
| Report card | View and PDF must match the report in the school system exactly |
| Details page | Shows raw marks per assessment, with ranks |
| PDF | Portrait A4 for a term, landscape A4 for annual |
| Admin roles | Admin and super admin |
| Languages and theme | English (default), French, Kinyarwanda; language selector and light/dark theme in the top bar; Help button with a full guide in all three languages |
| Heavy jobs | Booklet and QR batch generation run by Nat on his own PC (Python) |
| Ignored data | All `session_*` tables in the main system (holiday marks) are never used |

---

## 3. Printed booklet

### 3.1 Page map (28 pages, saddle-stitched A5)

```
p1   Front cover (identical for all)
p2   Identification page (unique: name, gender, guardian, class-independent)
p3   Parent notes / grading key (optional)
p4|p5    Nursery 1        (left | right of spread)
p6|p7    Nursery 2
p8|p9    Nursery 3
p10|p11  Nursery spare (repetition)
p12|p13  Primary 1
p14|p15  Primary 2
p16|p17  Primary 3
p18|p19  Primary 4
p20|p21  Primary 5
p22|p23  Primary 6
p24|p25  Primary spare (repetition)
p26  Notes
p27  Inside back cover
p28  Back cover (unique QR + printed student code)
```

Facing pairs in the open booklet are (2,3), (4,5) ... (26,27), so each class spread sits on two facing pages. Python reorders pages for A5 booklet printing (imposition) so Nat does not arrange sheets by hand.

### 3.2 Class spread layout (one continuous table)

```
        LEFT PAGE (148 x 210)               RIGHT PAGE (148 x 210)
 +---------------------------------+  +---------------------------------+
 | NURSERY 1   Year 20__ - 20__    |  |                    (continued) |
 +----+----------+-----+----------+|  |+----------+----------+---------+
 | #  | Subject  | Max | TERM 1   |:  |: TERM 2   | TERM 3   | ANNUAL  |
 +----+----------+-----+----------+|  |+----------+----------+---------+
 | 1  |          |     |          |:  |:          |          |         |
 | 2  |          |     |          |:  |:          |          |         |
 | .. |          |     |          |:  |:          |          |         |
 | n  |          |     |          |:  |:          |          |         |
 +----+----------+-----+----------+|  |+----------+----------+---------+
 | TOTAL / Position / Comment      |:  |: Teacher comment / Promotion   |
 +---------------------------------+  +---------------------------------+
                          fold + staple (:)
```

Rules:
- Row heights must be identical on both pages so lines run straight across the spread.
- Row numbers printed on both pages, in case sheet printing shifts by a few mm.
- Keep table lines at least 10 mm from the fold. Leave tall rows and wide columns for handwriting.
- Fixed number of rows on every class spread. Nursery may use fewer subjects but the same grid.
- Three table styles, reused: nursery, lower primary, upper primary. Nursery may use skill ratings instead of marks.
- Upper primary term blocks may split into CA and Exam columns.
- Subjects: `subjects` table has `mg_max` and `ex_max` per subject, default 50 and 50.

### 3.3 Identification page
**Update v0.3:** Nat wants the page to show everything the school knows about the student (for example birthplace and insurance). Recommendation: the booklet generator on Nat's PC reads these fields straight from the main system, so the portal database never holds them; phone numbers and insurance numbers are better left off the printed page because booklets travel. Final field list to be confirmed. Original minimal list: student full name, gender, parent or guardian name. No student photo, no class (class and terms appear in each class page header). School name and logo at top. Optional: school year line in each class page header, head teacher signature and stamp area.

### 3.4 Covers (two separate pages, 148 x 210 mm, no spine)

```
 FRONT COVER                         BACK COVER
 +--------------------------+       +--------------------------+
 |  ~~~ red/gold wave ~~~   |       |  ~~~ red/gold wave ~~~   |
 |        [ LOGO ]          |       |  Together for a          |
 |   ECOLE LA FONTAINE      |       |  brighter future         |
 |   --- WE EXCEL ---       |       |  Learn . Respect . Achieve|
 | +----------------------+ |       | +----------------------+ |
 | |   big school photo   | |       | |  school building     | |
 | |  (assembly, faces)   | |       | +----------------------+ |
 | +----------------------+ |       | +--------+ +-----------+ |
 | ~~~~~ red banner ~~~~~~~ |       | | photo  | |  photo    | |
 |  STUDENT REPORT CARD     |       | +--------+ +-----------+ |
 |  Learn | Respect | Achieve |      | [QR box]   contacts      |
 +--------------------------+       | ~~~ band: ECOLE LA FONTAINE|
                                    +--------------------------+
```

- Keep 5 mm white border around each page and content at least 15 mm from the staple edge.
- Back cover QR box stays EMPTY in Canva (35 x 35 mm, white margin around it). Python draws the real QR and the printed student code.
- Contact details are placeholders to be replaced with the real phone, email, website and location. The AI-drawn sample (ChatGPT) contained invented contact details and an invented QR, which must not be used.
- Cover photos are camera originals kept at full size, held in a Google Drive zip (img.zip). Photo selection per frame is still to be done.
- Canva prompt for the covers was drafted separately (red/gold/white, wave shapes, rounded gold-outlined photo frames, serif fonts).

### 3.5 Per-student generation
Order per student: common front cover, identification page (filled), fixed inner pages, back cover with unique QR. Python merges fixed Canva PDFs with generated pages (pypdf / ReportLab). Batch by class or whole school, one PDF per student or one combined PDF. Reprint reuses the same stored token. Print and scan-test one booklet before any batch.

### 3.6 Printing notes (Canon G3010 ink tank, plain 80 g paper)
- Paper type "plain paper", print quality High. Borderless printing must be OFF, because it blocks High quality on this printer.
- QR at least 3 cm wide, pure black on white with a white margin; print the student code as text beside it as backup.
- No automatic double-sided printing: sheets are flipped by hand, so test one sheet first. A print shop can print and staple from the PDF.
- Ink is not waterproof; a plastic sleeve helps the booklet last.

---

## 4. Architecture

```
 +--------------------+   daily details    +----------------------+
 | MAIN SCHOOL SYSTEM | -----------------> |  PORTAL SUPABASE     |
 | (private, Supabase)|   term results     |  (separate project)  |
 |  single-file HTML  | -- admin click --> |  RLS on, no public   |
 +--------------------+   status change    |  access to tables    |
                          (immediate)      +----------+-----------+
                                                      |
              +---------------------------------------+------------+
              |                                       |            |
     +--------v---------+                   +---------v----+  +----v-----------+
     | PARENT PORTAL    |                   | ADMIN PORTAL |  | PYTHON TOOLS   |
     | (token link)     |                   | (2FA login)  |  | (Nat's PC)     |
     +------------------+                   +--------------+  | booklet + QR   |
                                                              +----------------+
```

- One-way push from main to portal. The main system holds a key that can only write to a dedicated sync endpoint; the portal holds nothing from the main system.
- Daily sync keeps the portal project active (Supabase free projects can pause when unused; check current rules).
- Portal API logic (token check, PIN, rate limits, visibility, returning published data only) runs server-side. **Open decision:** Supabase Edge Functions versus a Python (FastAPI) server. Free Python hosts can sleep after inactivity and take about a minute to wake, which is bad for a parent scanning a QR. Suggested: static frontend + Edge Functions for the portal, Python only locally for generation.
- Service (secret) keys never appear in frontend code.

---

## 5. Sync design

| Sync | Trigger | Content |
|---|---|---|
| Details | Once a day (scheduled) | Student code, names, gender, class, guardian name, status |
| Status change | Immediately when a student is set Inactive, Transferred, Graduated or Active | Status only (a one-day delay would leave an inactive student's QR working) |
| Term results | Admin clicks "Sync term results" in the school system | Calculated term results and every assessment row for that term, stored as unpublished |

Rules:
- The main system calculates everything at sync time, reusing its existing grading and ranking code, so the portal always matches the report teachers see. The portal stores and shows.
- Upserts keyed by student code + academic year + term (safe to repeat, no duplicates).
- Show a preview before sending ("Term 2: 134 students, 12 subjects") and ask for confirmation.
- Re-syncing a term replaces the numbers but keeps each student's published or withheld state; records whose data changed after publishing are flagged "changed since published".
- Ranks per assessment are calculated within the class at sync time; ties share a rank; absent students show "—" and are not ranked.
- Daily sync never touches portal controls (locks, PINs, hidden flags, publish state).
- Log every sync (who, when, counts, errors).

Never copied to the portal: fees and balances, phone numbers, emails, addresses, national IDs, medical insurance, passwords, unpublished or ongoing-term marks sent outside the admin sync, anything from `session_*` tables.

---

## 6. Portal data model (proposal)

| Table | Purpose and main columns |
|---|---|
| `students` | student_code (key), first_name, last_name, gender, class_id, class_name, class_level, guardian_name, status, updated_at |
| `classes` | id, name, level, sort_order |
| `subjects` | id, name, level, mg_max, ex_max, sort_order, color |
| `term_results` | id, student_code, academic_year, term (1, 2, 3 or annual), class_id, report values as shown on the system's report (subject marks, totals, average, grade, rank, class size, comment, passed/promoted), `published` (default false), published_at, published_by, synced_at, changed_since_published |
| `assessment_results` | id, term_result_id, subject_id, assessment_name, assessment_type, date, score, max, rank, class_size |
| `access_controls` | student_code, token_hash (unique), token_version, qr_status (active / locked / revoked), lock_reason, pin_enabled, pin_hash, hide_records, updated_at. **Update v0.2:** the token is NOT stored. Server code derives it as HMAC(master secret, student code + token_version) and stores only its hash. A reprint recomputes the same QR; regenerating bumps the version and kills the old QR. The master secret must be backed up safely, because losing it makes every printed QR unrecoverable. |
| `publication_events` | **Added v0.2:** term_result_id, action (synced, published, unpublished, corrected, republished, withdrawn), admin_email, note, created_at |

Also added v0.2: `term_results.verification_code` (unique reference printed on the PDF). **Sync key rule:** the main system is a browser app, so the portal key must live only inside a server-side function in the main project, never in its HTML or JavaScript. That function must check the caller is a real admin, so fixing the main system's login (section 11) comes before the production sync. If the neutral landing is wanted: when a PIN is set, show a neutral page and the PIN box before any name or result.
| `term_visibility` | academic_year, term, class_id, hidden |
| `portal_settings` | global_pause, pause_message, hide_all_results |
| `sync_log` | type, started_by, counts, errors, timestamps |
| `admin_log` | admin, action, target, timestamp |
| `scan_log` | student_code, result (ok / pin_failed / locked / paused / inactive), timestamp (never store full tokens in logs) |
| `admin_users` | login, role (admin / super_admin) |

All tables: Row Level Security enabled and no public (anon) policies. Only server-side code with the secret key reads or writes. Assessment types in the main system: Quiz, Assignment, Mid-term, Welcoming Test, Exam, Final Exam.

---

## 7. Parent portal

### 7.1 Flow
1. Parent scans the QR, the browser opens the full token link.
2. Student details page (name, class, student code, status) and a **View records** button.
3. View records: server checks pause, lock, inactive and PIN (if set). PIN box if needed.
4. Academic year selector, then term or annual selector. Auto-selected if only one year or term is available.
5. Report card for the selected term or annual, with **Download** and **View details**.
6. Download = PDF. View details = raw marks table with Print and Export buttons.

Status is re-checked on the server on every request, not only at the button, so a lock or pause takes effect immediately, including existing sessions.

### 7.1b Student details, "View more info" and change requests (agreed v0.3)
- **After landing:** only student-related details: name, class, student code, status, date of birth, birthplace, nationality.
- **"View more info":** father, mother and guardian names, phones, emails, national ID numbers, home address, medical insurance. Data lives in `student_private_info` and `guardian_contacts`; parent names come from the main system's `guardians` table.
- **Masking:** national ID and insurance numbers show only the last 3 digits; phones are partly hidden; full values only after the PIN, if one is set.
- **Change requests:** next to each field the parent taps "Request a change" and enters the new value and an optional note. This only creates a row in `change_requests` (status pending). Nothing is edited.
- **Review:** admins see pending requests on a new admin page, verify them (for example by calling the old number), and update the main system by hand. The daily sync then refreshes the portal. Status shown to the parent: pending, approved, rejected.
- **Abuse limits:** a limited number of requests per QR per day; every request and decision is logged. Graduated and Transferred students keep full read access while records exist; only Inactive blocks.

### 7.2 Screens (structure only, visual design to be done separately)

```
 1. DETAILS                      2. PIN (only if set)
 +--------------------------+    +--------------------------+
 | [logo] ECOLE LA FONTAINE |    | [logo] ECOLE LA FONTAINE |
 |--------------------------|    |--------------------------|
 | NAME SURNAME             |    | Enter your PIN           |
 | Class: Primary 4         |    | [ ****** ]               |
 | Code:  ELF-xxxx          |    | [ Continue ]             |
 | Status: * Active         |    | Wrong PIN. 3 tries left  |
 |                          |    +--------------------------+
 | [ View records ]         |
 +--------------------------+

 3. SELECT                        4. REPORT CARD (term)
 +--------------------------+    +--------------------------+
 | Academic year [2026-27 v]|    | Term 2  2026-27  Primary 4|
 | Term:                    |    | NAME SURNAME   Code ELF-x |
 | ( ) Term 1               |    |--------------------------|
 | (x) Term 2               |    | Subject  Mark  Max Grade |
 | ( ) Term 3  greyed:      |    | Maths     78   100  A    |
 | ( ) Annual  "contact     |    | English   64   100  B    |
 |     the school office"   |    | ...                      |
 | [ Open ]                 |    | Total / Average / Rank   |
 +--------------------------+    | 5 of 38     Comment      |
                                 | [ Download PDF ] [ Details ]|
                                 +--------------------------+

 5. VIEW DETAILS (raw marks)
 +--------------------------------------------------------+
 | [ Print ] [ Export PDF ]   Raw marks, before report scaling |
 | Subject | Year+Term | Assessment | Marks   | Rank       |
 |         |           |            | obtained|            |
 |---------+-----------+------------+---------+------------|
 | Maths   | 2026 T2   | Quiz 1     | 23/50   | 4 of 38    |
 |         | 2026 T2   | Quiz 2     | 31/50   | 2 of 38    |
 |         | ...       | (one row per assessment)           |
 |         | Subject total          | 324/550 | 3 of 38    |
 | English | ...                                            |
 |--------------------------------------------------------|
 | OVERALL TOTAL (rank exactly as on the report)  5 of 38 |
 +--------------------------------------------------------+
```

### 7.3 Report card and PDFs
- The report card on screen and in the PDF must match the report in the school system exactly (same subject marks, totals, grades, ranks).
- PDF: portrait A4 for a term, landscape A4 for annual (shows all terms). Clear table, one fixed colour per subject, subject name always printed so black-and-white prints still read.
- The details table page uses raw assessment marks and raw subject totals, with a label "Raw marks, before report scaling". From the code reviewed, the report card seems to scale quizzes and exams to each subject's `mg_max` and `ex_max`, so raw totals (for example 324/550) differ from the subject mark on the report. The label avoids confusion.
- Annual details view lists all three terms (year + term column).
- PDFs are built in the browser from data the server already calculated (no math on the device), which needs no extra hosting. Alternative: server-generated PDFs. Open for review.

### 7.4 Languages, theme and help
- Three languages: English (default), French and Kinyarwanda. The whole system works in all three (parent portal, admin portal, PDFs, messages, help).
- A language selector and a theme switch (light and dark) sit in the top bar of every page. The choice is remembered on that device.
- A small **Help** button opens a help page that explains how to change the language and the theme, and gives the full parent guide (scan the QR, view records, choose year and term, download and print, PIN, what the messages mean) in all three languages. The admin portal has its own full guide in all three languages.
- Server responses carry message codes, not display text; the frontend shows the text in the selected language. Blocked-student messages stay neutral in every language.
- PDFs (report card, details, annual) follow the selected language. Labels and headings are translated; names and subject names come from the school system as entered.
- Translations live in one file per language so they are easy to review. Kinyarwanda and French texts need a native-speaker check by the school before launch.
- Dates, numbers and grade labels follow one consistent format across languages.

---

## 8. Access control

Precedence, strongest first:
1. **Global pause**: every QR shows "temporarily unavailable" and nothing else.
2. **Results hidden** for a year, term or class (`term_visibility`, or hide all).
3. **Student inactive** (from sync): details page with an "Inactive" notice, no View records button.
4. **Student locked** (unpaid fees or other reason): neutral message, such as "Results are not available. Please contact the school office."
5. **Term not published** for this student: that term shows greyed out with the neutral message; other published terms stay accessible.
6. **PIN**, if the family wants one.

Withholding one term affects only that term. A student lock makes the whole QR show nothing.

---

## 9. Admin portal

Separate login with two-step verification. Roles: **super admin** (can pause everything, manage admins, regenerate QRs, change settings) and **admin** (day-to-day student and publishing control). Teachers get no QR security permissions by default.

### 9.1 Pages
1. **Dashboard**: counts of active, locked, paused and PIN-protected students; last sync times; recent failed PIN attempts.
2. **Global controls**: pause all QR codes with custom message; hide all results.
3. **Results control**: visibility per year, term, class.
4. **Publishing**: see below.
5. **Student control**: search by name, code or class; lock or unlock with reason; set, change or remove PIN; hide that student's records; scan history; regenerate QR (only if booklet lost or compromised, because the old printed QR dies); inactive status shown but not editable.
6. **Bulk actions**: lock or unlock a class; import a list of student codes (for example the unpaid list).
7. **Sync and logs**: every sync, every admin action, every scan.
8. **Admin accounts**.

### 9.2 Publishing page

```
 +------------------------------------------------------------+
 | PUBLISH RESULTS   Year [2026-27 v]  Term [Term 2 v]        |
 | Status [All v]   Search [__________]                       |
 |------------------------------------------------------------|
 | v Primary 4  (38)   [x] select all     checked: 36         |
 |     [x] Name One          Term 2   * Unpublished  [Publish]|
 |     [x] Name Two          Term 2   * Published  [Unpublish]|
 |     [ ] Name Three        Term 2   * Unpublished  [Publish]|
 |     --  Name Four         Term 2     Not synced             |
 | > Primary 5  (41)   [ ] select all                         |
 | > Primary 6  (35)   [ ] select all                         |
 |------------------------------------------------------------|
 | [ Publish checked ]  -> "Publish 36 students?" [Confirm]   |
 +------------------------------------------------------------+
```

- Classes fold and unfold, each student has a checkbox, each class has select all with a count.
- Unchecked students stay unpublished for that term and keep access to other terms.
- A student whose parent pays later is published afterwards with one tap, no re-sync needed.
- "Not synced" shows students missing from the synced data for that term, with no button.
- Annual results have their own publish tab, since they depend on all three terms.
- Every publish or unpublish is logged with admin and time.

### 9.3 Student control screen

```
 +----------------------------------------------+
 | NAME SURNAME   ELF-xxxx   Primary 4          |
 | QR status:   * Active        [ Lock ]        |
 | PIN:         not set         [ Set PIN ]     |
 | Records:     visible         [ Hide records ]|
 | Student status (from school system): Active  |
 | Last scans: 21 Nov 09:14 ok | 19 Nov 16:02 ok|
 | [ Regenerate QR ]  (super admin, confirms)   |
 +----------------------------------------------+
```

---

## 10. Security requirements

- QR link contains a long random token (256-bit), never the student number or marks. Token is stored server-side in a table the public key cannot read.
- HTTPS only. Rate limiting on token checks and PIN attempts (for example lock after 5 failures for 15 minutes). PINs stored hashed.
- Short-lived session after PIN, rechecked against lock status on every request.
- Row Level Security on every portal table, no anon policies. The API returns only published rows. Hidden or unpublished marks never appear in page source or API responses.
- Page marked noindex, no referrer leakage of the token, tokens never written in full to logs.
- Admin login with two-step verification, audit log of every admin action.
- Limits: a QR token is a credential, not a second factor; anyone who photographs it has the token. The optional PIN covers that, and the booklet stays with the child for years. PIN is never printed on the booklet.

---

## 11. Findings in the existing school system (separate from the portal)

Observed in the uploaded single-file HTML app and table list:
- The page calls Supabase directly from the browser with the public (anon) key, which is visible in the page source.
- Login is checked in the browser. Teacher passwords are stored as plain text in the `teachers` table and compared client-side. The admin password is read from `school_settings`, with a fallback default value in the code.
- Row Level Security rules could not be inspected from these files. Since the app reads the passwords table and deletes records using the same key, the policies must be very open.
- Recommended, as its own task: review RLS policies in the Supabase dashboard, change the admin password and remove the default, hash passwords, move login to Supabase Auth, keep regular backups of the main database (the portal is not a backup).
- Table row counts in the exported list look unreliable (for example `classes` shows 1, `subjects` 0), probably statistics estimates.

Main-system tables relevant to the portal: `students`, `classes`, `subjects` (mg_max, ex_max), `assessments`, `marks`, `terms`, `academic_years`, `grading_scale`, `families` and `guardians` (guardian names), `student_academic_history` (per-term snapshot shape: overall average, grade, rank, subjects JSON), and the view `active_students_view`. Students have status Active, Inactive, Transferred or Graduated.

---

## 12. Build plan

1. Create the separate portal Supabase project (keys kept apart: portal vs main, secret keys server-side only).
2. Write the schema and Row Level Security, test with fake data.
3. Build the ingest endpoint and the sync (daily details, status change, "Sync term results" with preview).
4. Build the parent portal (flow in section 7) with fake data first.
5. Build the admin portal (section 9).
6. Build the Python booklet and QR generator for one fake student, print it, scan-test, then add batch mode.
7. Finish the covers in Canva with the real photos and logo, export PDFs.
8. Pilot with one class, then the whole school.
9. In parallel: security fixes for the main system (section 11).

---

## 13. Open questions for the reviewer

1. Portal API hosting: Edge Functions or Python server? How to avoid a sleeping server for parents?
2. PDF generation: in the browser (current proposal) or on the server?
3. Guardian name: take it from `families.guardian_name` (as in `active_students_view`) or the primary row in `guardians`?
4. Annual report: publish rule (own tab, or only when Term 3 is published)? Does the annual details view list all terms?
5. Nursery: marks or skill ratings, and how do they appear on the portal report card?
6. Should an optional "has outstanding balance" flag (yes/no only, never amounts) be synced to help set locks, or stay fully manual?
7. Languages are decided (English default, French, Kinyarwanda, see section 7.4). Open: who checks the French and Kinyarwanda wording, and does the booklet itself stay English-only?
8. Accessibility and low-bandwidth use on phones (many parents will scan with basic phones and slow data).
9. Visual design: wireframes above show structure only. Colours should follow the cover (red, gold, white, navy text) with a consistent design system.
