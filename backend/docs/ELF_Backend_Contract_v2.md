# ELF Parent Portal: backend contract v2 (24 Nov 2026)

For the frontend chat. This replaces the contract in `ELF_Frontend_Brief.md` where they differ. The backend is live and tested (portal-api v4, see `ELF_QA_Report.md`).

## 1. Endpoint
`POST https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-api`, header `Content-Type: application/json`. **No key or login header is needed by the parent site** (only the URL goes in `config.js`).
Body: `{ "action": "...", "token": "<from ?t=>", "session": "<only if the student has a PIN>", ...fields }`.
All replies are JSON. The server returns **state codes, never text**; the frontend translates them.

## 2. State codes (every action can return the blocked ones)
| code | meaning | screen |
|---|---|---|
| `ok` | success | normal page |
| `paused` | school paused all QR codes. Reply also has `message: {en,fr,rw}` (may be empty `{}`) | blocked, show `message[lang]` if present |
| `not_found` | unknown, revoked or malformed link | blocked |
| `locked` | QR locked by the school (never say why) | blocked, neutral |
| `inactive` | student inactive. Landing returns `student:{name,class_name,student_code,status}` only | inactive notice, no records button |
| `pin_required` | student has a PIN and no valid session | PIN page (show no details before this) |
| `unavailable` | that term/year is not published or hidden | greyed or neutral message |
| `rate_limited` | HTTP **429**, too many failures from this visitor | blocked, "try again later" |
| `server_error` | HTTP 5xx or `{error:'server_error'}` | error screen with retry |
| `network_error` | frontend-made: fetch failed | error screen with retry |
Other replies: HTTP 400 `{error:'bad_request'|'unknown_action'|'invalid_request'}` (a frontend bug, not a user state).

## 3. Actions
| action | extra fields | success reply |
|---|---|---|
| `landing` | none | `{state:'ok', pin_enabled, records_available, student:{name, class_name, student_code, status, gender, date_of_birth, birthplace, nationality}}`. If the student has a PIN and no session the reply is `{state:'pin_required'}` with NO details. |
| `verify_pin` | `pin` (string) | `{state:'ok', session, expires_minutes:30}`; `{state:'pin_wrong', attempts_left}`; `{state:'pin_locked'}` (15 min, also returned for a correct PIN during a lockout); `{state:'no_pin'}` |
| `years` | none | `{state:'ok', years:[{academic_year:'2026-2027', terms:[{term:'1'|'2'|'3'|'annual', available:true|false}]}]}` newest year first; unpublished terms are listed with `available:false` |
| `report` | `academic_year`, `term` | `{state:'ok', academic_year, term, class_name, student:{name, student_code}, report:{...}, summary:{total_marks, max_marks, average, grade, rank, class_size}, published_at, verification_code}` or `{state:'unavailable'}` |
| `details` | `academic_year`, `term` (`'annual'` returns terms 1 to 3 that are available) | `{state:'ok', academic_year, assessments:[{term, assessment_name, assessment_type, assessment_date, score, max_marks, rank, class_size, sort_order, subjects:{id,name,color,sort_order}}]}` or `{state:'unavailable'}` |
| `more_info` | none | `{state:'ok', masked, address:{address,province,district,sector,cell,village}|null, medical_insurance, guardians:[{id,type,name,is_primary,national_id,phone,email}]}`. `masked:true` unless a PIN session exists: ID and insurance show the last 3 characters, phones show first 3 and last 3. The server masks, never mask in the browser. |
| `request_change` | `field`, `requested_value`, `note?`, `guardian_id?` | `{state:'ok'}` or `{state:'too_many_requests'}` (5 per student per 24 h) |
| `my_requests` | none | `{state:'ok', requests:[{id, field, requested_value, status:'pending'|'approved'|'rejected'|'cancelled', review_note, created_at, reviewed_at}]}` |

`request_change.field`: `student_name, date_of_birth, birthplace, nationality, guardian_name, guardian_phone, guardian_email, guardian_national_id, address, medical_insurance, other` (pass `guardian_id` for `guardian_*`).

Session rules: keep `session` in `sessionStorage` only, send it on every call; it lasts 30 minutes, after which any call returns `pin_required`. A lock or pause overrides a valid session immediately. Strip `?t=` from the address bar after reading it (keep the token in `sessionStorage`).

## 4. Report data shapes
**Term report** (what the sync produces today). `report.subjects` is an array in the class's subject order:
```json
{ "name": "Mathematics", "mark": 82.5, "max": 100, "grade": "A", "color": 1,
  "test_mark": 42.5, "exam_mark": 40.0, "test_max": 50, "exam_max": 50 }
```
- `mark`, `test_mark`, `exam_mark` can be `null` when the student has no marks for that part: show an em dash.
- `color` is a palette index 1 to 8, matching `--subj-1` to `--subj-8`.
- `report.comment` and `report.headmaster` are optional strings; they are not supplied yet, so hide those blocks when missing.
- `summary`: numbers rounded to 1 decimal; `rank` can be `null`; `class_size` is the class roster size. Rank ties share a rank (1, 1, 3).
- Print the school's own name, motto and contact details from `config.js`, not from the API.

**Annual report (built to match the annual design; produced by `elf_sync.py annual`). `report`:**
```json
{ "subjects": [ {
    "name": "Mathematics", "group": "core" | "non_core", "color": 1,
    "max": { "test": 50, "exam": 50, "total": 100 },
    "terms": { "1": {"test": 42.5, "exam": 40.0, "total": 82.5, "grade": "A"},
               "2": {"test": null, "exam": null, "total": null, "grade": "—"},
               "3": {"test": null, "exam": null, "total": null, "grade": "—"} },
    "annual": { "test": 42.5, "exam": 40.0, "total": 82.5, "max": 300, "percentage": 27.5, "grade": "F" } } ],
  "terms": { "1": {"total": 410, "max": 600, "percentage": 68.3, "rank": 5, "class_size": 38}, "2": {...}, "3": {...} },
  "annual": { "total": 895, "max": 1860, "percentage": 48.1, "grade": "D", "rank": 34, "class_size": 38 },
  "decisions": { "first": null, "final": null },
  "comment": "", "headmaster": "" }
```
- Annual totals are the **sum of the three term totals**; annual `max` sums the term maxima; `percentage` is total divided by max. This is exactly how the school system computes it, so the annual percentage looks low until all three terms have marks.
- `group` is `non_core` only for subjects named in the sync's `--noncore` list; the design shows total-only cells for them (hide test and exam).
- `terms[n].rank` is the position within the class for that term; `annual.rank` is the annual position (the school system ranks the year on the combined assessments).
- `decisions` (first and final decision, second sitting) are not in the database; render the decision boxes empty, as in the print design.
- Each per-term subject object (term and annual reports) also carries `percentage` (the Perc(%) column). The paper report also has a Conduct row (40 per term, 120 for the year) and a Second sitting column: `conduct` and `second_sitting` are `null` for now because the school system does not hold them yet; hide those cells when `null`. In the term report, `subjects[].percentage` is added next to `mark`.
- `summary` of the API reply carries the annual `total_marks`, `max_marks`, `average`, `grade`, `rank`, `class_size`.
- `details` with `term:'annual'` returns the assessments of the three terms.
Use fixtures with a missing term, `rank:null` and `decisions` null to design the empty cases.

## 5. Test fixtures to mirror in `provider-test.js`
One fixture per state so every screen can be seen without the backend: normal (all three terms, one unpublished), `pin_required`, `pin_wrong` (attempts_left 4, 1), `pin_locked`, `locked`, `inactive`, `paused` (with and without message), `not_found`, `rate_limited`, `server_error`, `network_error`, hidden records (`records_available:false`, all terms `available:false`), only one term available (auto-open), no terms at all, `more_info` masked and unmasked, `too_many_requests`, a student with subject marks null, a long student name and a long subject name.

## 6. Live test data (fake students, removed before launch)
Token `ELF-TEST-TOKEN-000000000001` (normal, term 1 published, term 2 not published). Others, all fake: `ELF-TEST-TOKEN-LOCKED-00000001` (locked), `ELF-TEST-TOKEN-INACTIVE-000001` (inactive), `ELF-TEST-TOKEN-HIDDEN-0000001` (hidden records), `ELF-TEST-TOKEN-REVOKED-000001` (not found), `ELF-TEST-TOKEN-GRAD-00000001` (graduated, full access), `ELF-TEST-TOKEN-VIS-000000001` (term hidden by class). PIN students: `ELF-TEST-TOKEN-PIN1-0000000001` with PIN `123456`.

## 7. Admin API additions (portal-admin v2)
Base URL `https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-admin`, `POST`, `Authorization: Bearer <access token>` after sign-in and two-step verification (see `ELF_Frontend_Brief.md` section 4 and 5 for the sign-in flow and all other actions). New:
| action | body | reply |
|---|---|---|
| `meta` | none | `{ok, classes:[{id,name,level,sort_order}], periods:[{academic_year, term}]}`. Use it to fill the class filter and the year/term selector of the publishing page (periods that already have synced results, newest first). |
| `publication_history` | `result_id` | `{ok, events:[{action:'synced'|'published'|'unpublished'|'corrected'|'republished'|'withdrawn', admin_email, note, created_at}]}` newest first, for a "history" drawer on a record. |
Annual results appear as `term:'annual'` in `periods` and in `records_list`; publish them like any term.
