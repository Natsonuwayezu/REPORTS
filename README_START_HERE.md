# ELF Parent Portal: ready-to-deploy folder

Parent address (already printed on the QR codes): **https://qr-verify.ecoleslafontaine.com**
QR link shape: `https://qr-verify.ecoleslafontaine.com/?t=<token>`  (never change it)

## Folders
| Folder | What it is | Goes to GitHub? |
|---|---|---|
| `parent-site/` | The ONLY folder Cloudflare deploys (wrangler.toml points to it). Pages, js, i18n, shared css/logo, `_headers`. | yes |
| `admin-site/` | Empty, for the admin portal when it is built (mockups are in `_reference/mockups/admin`). | yes |
| `backend/tools/` | Your Python tools (elf_sync, elf_qr, elf_booklets, elf_backup) + `elf_env.py` loader. | yes (no secrets inside) |
| `backend/school-db-push/` | The automatic push that runs INSIDE the old school database (see its README_OPERATIONS.md). | yes |
| `print-tools/` | Booklet tools: build_master.py, personalize_booklets.py, build_covers.py. | yes |
| `private-data/` | students.json (292) and the final data docx. | NO (git-ignored) |
| `qr-codes/` | Output folder for QR images. | NO (git-ignored) |
| `docs/`, `_reference/` | Handoff, specs, mockups. | yes |
| `_archive/` | Old PIN (deepseek) and old select page. Not deployed. | optional |

## What was fixed while arranging
1. Page names now match the router: `landing`, `pin`, `select`, `report-term`, `report-annual` (added `landing` to the page list in js/page.js). Entry page forwards to `landing.html`.
2. Entry page: session.js removes `?t=` from the address before entry.js ran, so QR visits stayed on the scanner. Now the token is captured first and forwarded.
3. One token key (`elf.parent.token`, owned by session.js). The report QR now uses it and points to the site root `/?t=`.
4. PIN page: the form holding the 6 boxes had `display:none`. Removed. Kept the newer page (auto-verify, digit reveal).
5. Select page: kept the newer one; it crashed on an undefined `SELECT_TRANSLATIONS`. Now defined; texts come from i18n files.
6. Everything is in one deploy root, so `shared/css` and the logo load (they were outside the old deploy folder).
7. French: the 60 `entry.*` strings were filed under `help.entry`; moved so the French entry page is translated.
8. Real `_headers` in the deploy folder (camera allowed for the scanner on this site only, cdnjs allowed for QR/PDF libraries, Supabase only for API calls).
9. Not deployed: provider-test.js, contract_test.js (fake test data), the placeholder pin.html, .env.
10. Tools load `backend/tools/.env` automatically (copy `.env.example`; old name SYNC_API_KEY also accepted).

## Still to insert (yours)
- `parent-site/assets/villah_52.jpg.jpeg`: the entry page photo (entry.css uses that exact name).
- `parent-site/shared/assets/logo-mark.png` only if you want it: tokens.css names it, nothing breaks without it.
- Rotate the secrets (you said you will), then fill `backend/tools/.env`.
- Admin portal (not built yet).

## Deploy (Cloudflare, connected to GitHub)
Repo root = this folder. Build command: none. Deploy directory: `parent-site` (wrangler.toml already says so).
Custom domain: qr-verify.ecoleslafontaine.com. After deploying, scan one printed QR with a phone.

## Before real use
- `parent-site/config.js` MODE must stay `'live'`.
- The report pages load qrcode.js, html2canvas and jsPDF from cdnjs (allowed in `_headers`). To avoid the outside dependency later, download them into `parent-site/js/vendor/` and change the 3 script tags in report-term.html / report-annual.html.
