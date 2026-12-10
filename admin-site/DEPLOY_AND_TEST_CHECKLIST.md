# ELF deploy and test checklist (one pass)

## A. School database (school Supabase SQL editor)
1. `sms/hardening_step1.sql` — DONE. `hardening_step3.sql` — DONE (plain passwords removed).
2. Already installed by Claude: `portal_gate`, `portal_check_password`, `portal_apply_change`, `portal_applied_changes`.
3. QR tokens: run `export_tokens_sql.py` on your computer (needs `elf_qr.py`, ELF_TOKEN_MASTER_SECRET value only, ELF_SYNC_KEY). Run the `qr_tokens_data.sql` it writes. Last line: count = students, min/max length 43.

## B. Portal database / functions (ELF Parent Portal project)
1. Secret `SCHOOL_GATE_KEY` (Edge Functions → Secrets). Value = the gate key Claude gave you.
2. Functions already deployed: `portal-admin` (v5), `portal-admin-auth`, `portal-admin-apply`.
3. STILL TO DEPLOY: `portal-admin-pins` (source: `admin-site/portal-admin-pins.ts`, JWT verification OFF). Claude deploys it when the connector allows; otherwise paste the file in Edge Functions → New function.
4. Tables created already: `admin_sessions`, `admin_passkeys`, `admin_challenges`; `change_requests` has `applied_at`, `applied_by`.

## C. School system (SMS)
Upload `sms/deploy/index.html` as the school system `index.html`. Everyone signs in again once.

## D. Portal push (school project, function `portal-push`)
Replace `backend/school-db-push/compute.js`. Deploy. Run the 2026-27 push WITHOUT force.

## E. Parent site (Cloudflare Pages, parent domain)
`index.html`, `entry.js`, `entry.css`, `more-info.html`, `my-requests.html`, `details-term.html`, `details-annual.html`, `help.html`, `js/data/client.js`, `i18n/en.json`, `i18n/fr.json`, `i18n/rw.json`.

## F. Admin site (Cloudflare Pages, admin-portal.ecoleslafontaine.com)
All files of `admin-site/` in one folder: `index.html`, `admin.css`, `admin.js`, `dashboard.html`, `requests.html`, `students.html`, `pinsheet.html`, `notsynced.html`, `publishing.html`, `controls.html`, `logs.html`, `signins.html`.

## G. Test in this order
1. Admin: sign in as Natson → fingerprint/face setup → dashboard loads.
2. Admin: sign in with an admin password (other browser) → dashboard, no Controls/Sign-ins in the menu.
3. Admin: Students → open one → set PIN. PIN sheet → load a class → create PINs → print.
4. Parent: open that learner's QR link → PIN screen → wrong PIN shows attempts left → right PIN opens → Family Information shows full details.
5. Parent: Request change → admin Change requests shows it (badge in menu) → Approve → Apply to school record → check the school record, then run the push and see the parent page update.
6. Admin: Publishing → publish one learner → parent sees the report; Unpublish → hidden.
7. Parent: details pages (term and annual). If "internet error" appears, send the "Technical detail" line.
8. Scan a school-system report-card QR with a phone → opens the same learner on the portal.
9. Parent scanner page: opens camera by itself, locks on a QR, opens the report.
10. SMS: a midterm card for a nursery class shows no Santé et hygiène / Motricité; red marks per cell; positions "1er sur 10" / "41st of 45".

Send Claude: what failed, the page, and the exact message.
