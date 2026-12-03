# ECOLE LA FONTAINE: Frontend brief for the Parent Portal and the Admin Portal

Paste this whole file into the AI or designer that will build the frontends. The backend is finished and live; the frontend only has to look excellent and call it correctly. Also give them `ELF_Report_Portal_Design_Spec.md` for the wireframes and the full rules.

---

## 1. The prompt (copy from here)

You are a senior product designer and front-end engineer. Build two production-quality, premium-looking web apps for ECOLE LA FONTAINE, a nursery and primary school in Rubavu, Rwanda:

1. **Parent Portal**: parents scan a QR code on their child's printed report booklet, and see the child's official published results.
2. **Admin Portal**: school administrators control what parents can see (publish results, lock QR codes, PINs, change requests).

**Do not touch any database directly.** The backend consists of two HTTPS endpoints described in section 3 and 4. All business rules (who may see what, masking, ranks, totals) are decided by the server. The frontend only displays what the server returns and sends requests. Never calculate marks, ranks or visibility in the browser.

### Brand and visual direction
- The school brand: red, gold, white and navy (the booklet cover uses a deep red `#c0242c` family, gold `#d9a521`, navy text, white and light sky backgrounds, waves in red and gold, rounded photo frames with thin gold outlines). Motto: "WE EXCEL". Values: Learn, Respect, Achieve. Logo: the shield with a book and laurel (I will supply the file).
- Feel: warm, trustworthy, modern and calm, like a good private school's digital front door. Premium, not corporate-dashboard grey. Soft depth, generous spacing, confident typography (a refined serif for headings such as Playfair Display or Fraunces, a clean humanist sans such as Inter or Source Sans for body), subtle wave motifs echoing the booklet, smooth micro-interactions.
- Light and dark themes, both polished. Respect the system preference first, then remember the user's choice.
- Report cards must look like a beautiful printed school document: clear hierarchy, subject colour accents, a seal or verification code in the footer.

### Non-negotiable product requirements
- **Mobile first.** Most parents use basic Android phones on slow, expensive data in Rwanda. Keep the page light (aim for under 150 KB of JS and CSS excluding fonts), fast first paint, skeleton loaders, clear offline and error messages, large touch targets (44 px minimum), no heavy animation libraries.
- **Three languages: English (default), Français, Kinyarwanda.** A language selector and a light/dark theme switch sit in the top bar of every page, plus a small **Help** button. The help page explains how to change the language and theme and contains a complete step-by-step guide (scan the QR, view records, choose year and term, enter the PIN, download or print the report, request a change to family details, what each message means) in all three languages. The admin portal has its own complete guide in all three languages. Keep all text in one translation file per language. Dates and numbers formatted consistently. Mark the French and Kinyarwanda texts as "needs native review" in a comment.
- **Accessibility:** WCAG AA contrast in both themes, keyboard navigation, visible focus, proper labels, screen-reader friendly tables, no information conveyed by colour alone.
- **Privacy and security in the browser:** no analytics or third-party trackers; `noindex`; `Referrer-Policy: no-referrer`; keep the QR token and PIN session only in memory or `sessionStorage`, never `localStorage`; never log tokens; never display a full token anywhere; mask nothing yourself (the server already masks).
- **Print and PDF:** a Download PDF and a Print button on report pages. Term reports print **A4 portrait**; the annual report prints **A4 landscape** (it shows all terms). The details table prints cleanly with each subject in its own colour. Provide a dedicated print stylesheet (or a PDF library) so the output is a clear, professional table, not a screenshot.
- **Static hosting:** plain static files that can be deployed on Cloudflare Pages, Netlify or GitHub Pages. Put the two API base URLs and the publishable key in one `config.js`. No build secrets.

### Deliverables
- `parent/` (index.html, assets, config.js, i18n/en.json, fr.json, rw.json)
- `admin/` (same structure, separate page or subdomain)
- A short README: how to deploy, how to change the config, how to add a language.

---

## 2. Parent Portal: screens and behaviour

Opened from the QR as `https://<portal-domain>/?t=<TOKEN>` (the token is in the query string).

1. **Landing / details**: school header, student name, class, student code, status, date of birth, birthplace, nationality, and a clear **View records** button. If the server says records are not available, show the neutral message and no button.
2. **PIN** (only if the server asks for it): six-digit PIN box with attempts-left feedback and a lockout message. Before the PIN is entered, show no student details at all, only a neutral screen.
3. **Select**: academic year selector; terms as large buttons (Term 1, Term 2, Term 3, Annual). Unpublished terms appear greyed out with the message "Not available, please contact the school office". If there is only one available year and one available term, open it automatically.
4. **Report card**: student block, subject table with mark, maximum and grade, then total, average, grade and rank ("5 of 38"), class, year and term, publication date and **verification code** in the footer. Buttons: Download PDF, Print, View details, Back.
5. **Details (raw marks)**: one table: Subject | Year and term | Assessment name | Marks obtained (like 23/50) | Rank in that assessment. Each subject gets a colour band, with one row per assessment, a **raw total per subject** (like 324/550) and a note "Raw marks, before report scaling". For the annual report, list all three terms. Print and export buttons.
6. **More info**: family details (guardians, phones, ID numbers, address, insurance), shown masked by the server. Next to each field a **Request a change** action opening a small form (new value, optional note). Below it, a list of the parent's earlier requests and their status (pending, approved, rejected).
7. **Blocked and error states**, each with its own calm, friendly screen and message code translation: `paused`, `locked`, `not_found`, `inactive`, `pin_locked`, `unavailable`, network error, server error. The wording must never reveal why a student is blocked (for example unpaid fees).
8. **Help** page (see above).

---

## 3. Parent API contract

Base URL: `https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-api`
Method: `POST`, header `Content-Type: application/json`. No login header needed. Every body contains `action` and `token` (from the URL). Include `session` (from `verify_pin`) when the student has a PIN.

The server replies with a **state code**, never display text. Translate the codes yourself.

| action | extra body fields | success reply |
|---|---|---|
| `landing` | none | `{state:'ok', pin_enabled, records_available, student:{name, class_name, student_code, status, gender, date_of_birth, birthplace, nationality}}` |
| `verify_pin` | `pin` | `{state:'ok', session, expires_minutes:30}`; or `{state:'pin_wrong', attempts_left}`, `{state:'pin_locked'}`, `{state:'no_pin'}` |
| `years` | none | `{state:'ok', years:[{academic_year:'2026-2027', terms:[{term:'1'|'2'|'3'|'annual', available:true|false}]}]}` newest first |
| `report` | `academic_year`, `term` | `{state:'ok', academic_year, term, class_name, student:{name, student_code}, report:{...}, summary:{total_marks, max_marks, average, grade, rank, class_size}, published_at, verification_code}` or `{state:'unavailable'}` |
| `details` | `academic_year`, `term` (`'annual'` returns terms 1 to 3) | `{state:'ok', academic_year, assessments:[{term, assessment_name, assessment_type, assessment_date, score, max_marks, rank, class_size, sort_order, subjects:{id, name, color, sort_order}}]}` or `{state:'unavailable'}` |
| `more_info` | none | `{state:'ok', masked, address:{address, province, district, sector, cell, village}, medical_insurance, guardians:[{id, type, name, is_primary, national_id, phone, email}]}` |
| `request_change` | `field`, `requested_value`, `note?`, `guardian_id?` | `{state:'ok'}` or `{state:'too_many_requests'}` or HTTP 400 `{error:'invalid_request'}` |
| `my_requests` | none | `{state:'ok', requests:[{id, field, requested_value, status, review_note, created_at, reviewed_at}]}` |

`field` values for `request_change`: `student_name`, `date_of_birth`, `birthplace`, `nationality`, `guardian_name`, `guardian_phone`, `guardian_email`, `guardian_national_id`, `address`, `medical_insurance`, `other`. Pass `guardian_id` for `guardian_*` fields.

**Blocked states** can be returned by any action instead of the success reply: `{state:'paused', message:{en:'', fr:'', rw:''}}` (show `message[lang]` if present, else the standard text), `{state:'not_found'}`, `{state:'locked'}`, `{state:'pin_required'}` (show the PIN screen), `{state:'inactive'}`. Server faults: `{error:'server_error'}`. If a PIN session expires (30 minutes), the next call returns `pin_required`.

**About `report`:** the shape of `report` is defined by the school system's sync. For now assume `report.subjects = [{name, mark, max, grade}]` and render defensively (ignore unknown keys, do not crash). It will be finalised after the first real sync.

**Test data:** token `ELF-TEST-TOKEN-000000000001` is a fake student ("Test Student", class "TEST Primary 4"). Year `2026-2027`: Term 1 is published with five assessments, Term 2 is not published. Two more fake students exist but their tokens are not shared.

---

## 4. Admin Portal: screens and behaviour

Separate app, separate login, never linked from the parent portal. Roles: **admin** and **super admin**. Super-admin-only controls must be visible but clearly marked, and disabled for admins.

**Sign-in flow** (use `@supabase/supabase-js` v2 from a CDN or bundled, with the project URL `https://jofgxbfhvfsninkzcaob.supabase.co` and the project's **publishable key**, which goes in `config.js`):
1. `supabase.auth.signInWithPassword({email, password})`.
2. Two-step verification is mandatory. If the user has no verified TOTP factor: `supabase.auth.mfa.enroll({factorType:'totp'})`, show the QR image and secret, then ask for the 6-digit code and call `supabase.auth.mfa.challengeAndVerify({factorId, code})`. If a factor exists: ask for the code and call `challengeAndVerify`.
3. After that the session is `aal2`. Send `session.access_token` on every call as `Authorization: Bearer <token>`. Auto-refresh the session, log out after 15 minutes idle, and handle the API errors below.

**Pages:**
1. **Dashboard**: cards for students, active, locked QR, PIN-protected, records hidden, published reports, draft reports, scans today, failed PINs in 24 h, pending change requests; recent syncs list; status banner when the global pause or "hide all results" is on.
2. **Publishing** (the most important page): choose academic year and term (typed or selected, default from the latest sync), then a list of all students grouped by class. Classes **fold and unfold**, each with a **select all** checkbox and a count; every student row has a checkbox, a state chip (`published`, `unpublished`, `not_synced`), a "changed since published" warning chip, and a **Publish** or **Unpublish** button for that single record (so a parent who pays later can be published afterwards). Filters: class, state, search by name or code. A sticky **Publish checked** bar shows the count and asks for confirmation ("Publish 36 students?"). "Not synced" rows have no button. A tab for **Annual** results.
3. **Student control**: search, then a detail view with QR status (Lock or Unlock with a reason, Revoke for super admin), PIN (set a six-digit PIN, remove PIN), hide records toggle, student status from the school system (read only), last 15 scans, and **Regenerate QR** (super admin only, with a strong confirmation explaining that the printed QR stops working).
4. **Bulk actions**: lock or unlock a whole class, or paste a list of student codes (for example the unpaid list) with a reason.
5. **Settings** (super admin for the global switches): **Pause all QR codes** with a custom message in the three languages, **Hide all results**, and a **term visibility** table (year, term, class or all classes, hidden on or off).
6. **Change requests**: pending list with student, field, current value, requested value, parent note; Approve or Reject with a note. Make clear that approving does **not** edit the data: the admin must update the main school system by hand.
7. **Logs**: tabs for admin actions, scans and syncs.
8. **Admin accounts** (super admin): list, add (the person must already exist in the Auth users), deactivate, change role.
9. **Help** with the complete guide in three languages, plus language and theme switches in the top bar like the parent portal.

Destructive actions (pause everything, revoke, regenerate, bulk lock, unpublish many) need an explicit confirmation dialog.

---

## 5. Admin API contract

Base URL: `https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-admin`
Method `POST`, headers `Content-Type: application/json` and `Authorization: Bearer <access token>`. Body always contains `action`.

Errors: HTTP 401 `{error:'unauthorized'}` (not signed in or not an active admin), 403 `{error:'mfa_required'}` (two-step not completed), 403 `{error:'super_admin_only'}`, 400/404 with `{error:'...'}`, 500 `{error:'server_error'}`. Success replies contain `ok:true`.

| action | body | reply |
|---|---|---|
| `me` | | `{ok, email, role}` |
| `dashboard` | | `{ok, counts:{students, active, locked, pin_protected, records_hidden, published_reports, draft_reports, scans_today, failed_pins_24h, pending_change_requests}, recent_syncs:[{sync_type, academic_year, term, created_at}], settings:{global_pause, pause_message, hide_all_results}}` |
| `records_list` | `academic_year`, `term` (`'1'|'2'|'3'|'annual'`), `class_id?`, `search?`, `status?` (`published|unpublished|not_synced`) | `{ok, rows:[{student_code, name, class_id, class_name, student_status, result_id, state, changed_since_published, published_at, verification_code}]}` (max 700). Build the class groups and the class filter from `class_id` and `class_name` in the rows. |
| `publish` | `ids:[result_id,...]`, `publish:true|false` | `{ok, requested, changed}` |
| `student_search` | `search?`, `class_id?` | `{ok, students:[{student_code, name, class_name, status, qr_status, pin_enabled, hide_records}]}` (max 30) |
| `student_get` | `student_code` | `{ok, student, access:{qr_status, lock_reason, pin_enabled, pin_locked_until, pin_failed_attempts, hide_records, token_version, token_regenerated_at}, recent_scans:[{result, created_at}]}` |
| `student_update` | `student_code`, `qr_status?` (`active|locked|revoked`), `lock_reason?`, `hide_records?` | `{ok}` (`revoked` is super admin only) |
| `set_pin` | `student_code`, `pin` (exactly 6 digits) | `{ok}` |
| `remove_pin` | `student_code` | `{ok}` |
| `regenerate_qr` | `student_code` | `{ok, token_version}` (super admin) |
| `bulk_lock` | `class_id` or `student_codes:[...]`, `qr_status` (`active|locked`), `reason?` | `{ok, count}` |
| `settings_get` | | `{ok, settings, term_visibility:[{academic_year, term, class_id, hidden}]}` (`class_id` 0 means all classes) |
| `settings_set` | `global_pause?`, `hide_all_results?`, `pause_message?:{en,fr,rw}` | `{ok}` (super admin) |
| `visibility_set` | `academic_year`, `term`, `class_id` (0 = all), `hidden` | `{ok}` |
| `requests_list` | `status?` (`pending|approved|rejected|cancelled`) | `{ok, requests:[{id, student_code, guardian_id, field, current_value, requested_value, parent_note, status, reviewed_by, reviewed_at, review_note, created_at}]}` |
| `request_review` | `id`, `status` (`approved|rejected`), `note?` | `{ok}` |
| `logs` | `kind` (`admin|scan|sync`), `limit?` (max 300) | `{ok, rows:[...]}` |
| `admins_list` | | `{ok, admins:[{user_id, email, role, is_active, created_at}]}` (super admin) |
| `admin_add` | `email`, `role` | `{ok}` (the user must already exist in Auth) |
| `admin_set` | `user_id`, `is_active?`, `role?` | `{ok}` (cannot change yourself) |

Not available yet (tell me if you need them and I will add them to the backend): a dedicated list of classes and a list of academic years and terms.

---

## 6. Rules the frontend must never break

- Never show or store a full QR token, a PIN, a password or any key in the page, logs or URLs after load.
- Never calculate or guess marks, ranks, grades or visibility; show exactly what the API returns.
- Never explain why a student is blocked; use the neutral messages.
- Never call any other URL than the two functions above (and Supabase Auth for the admin sign-in).
- The report card on screen and in the PDF must show the same numbers the API returned, nothing recomputed.
