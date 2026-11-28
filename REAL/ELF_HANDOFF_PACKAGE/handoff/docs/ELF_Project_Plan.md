# ECOLE LA FONTAINE: Report Portal, Project Plan

**Rule of this project:** Claude decides the structure, the order, the tests and the security. Nat only saves files, runs the commands Claude gives, and sends formats and printed outputs (never keys).

**Quality rule (standing, Nat will not repeat it):** everything is built professionally and to a premium, production-ready standard from the first version: design, code, tests, security and documentation. No plain or half-finished first versions.

## 1. Folder layout on Nat's PC
Use the folder you already have, `C:\Users\UK\Desktop\PROJECTS\REPORTS`, as the root:

```
REPORTS\
  tools\                      Python tools, run on your PC only
    elf_sync.py               school system -> portal (details, status, term results)
    elf_qr.py                 makes the QR codes, class by class
    elf_booklets.py           builds each student's finished booklet (covers + ID page + interior + QR), print-ready
    elf_backup.py             weekly backup of the portal database (and verify / restore one table)
    test_sync.py              old fake-data test, keep it
    set_keys.ps1              YOUR secret keys (copy of set_keys_TEMPLATE.ps1, filled in). Never share.
  site\
    parent\                   parent web pages (your design, wired to the backend)
    shared\                   your CSS and scripts (tokens, base, components, layout, mock.js, api.js)
    admin\                    admin pages (your design, to come)
  exports\
    qr\<class name>\          QR images made by elf_qr.py
    booklets\<class name>\    finished booklets (later, after you show me the formats)
  formats\                    the formats you send me (reference PDFs)
  templates\                  the 5 booklet PDFs: cover_front, inside_front, interior_master (20 pages), inside_back, cover_back (+ optional layout.json)
  photos\                     student photos (later)
  docs\                       the two .md documents (design spec, frontend brief) and this plan
```
`site\parent` and `site\shared` come from `elf-portal-wired.zip` (it contains the folders `parent` and `shared`).

## 2. What runs where
- **Supabase project "ELF Parent Portal":** database, and four functions: `portal-api` (parents), `portal-admin` (admins), `portal-sync` (receives data), `portal-verify` (checks QR codes before printing). Already live.
- **Your PC:** `elf_sync.py` and `elf_qr.py`. Your school system's secret key stays here and goes nowhere else.
- **Hosting for the web pages:** Cloudflare Pages (free, no sleeping, custom address). Two sites: parent and admin. Decided by Claude.
- **Parent address:** `portal.<school domain>`; **admin address:** `admin.<school domain>`. The QR address is only needed at the very last step (final printing), so nothing else waits for it.

## 3. Secrets, and where each one lives
| Secret | Lives in | Never in |
|---|---|---|
| TOKEN_MASTER_SECRET | Supabase portal project secrets, your password manager, `set_keys.ps1` | chats, files you share, web pages |
| SYNC_API_KEY | Supabase portal project secrets, password manager, `set_keys.ps1` | same |
| Main school system service key | your password manager and `set_keys.ps1` only | Supabase portal, web pages, chats |
| Your Supabase login | you, with two-step verification | anyone |

Write the master secret on paper too and keep it locked up. If it is lost, every printed QR dies.

## 3b. Security flows Claude owns
- Parents cannot read the database. Only the functions can, and they return published data only.
- Locks, pauses, hidden terms and unpublished results are checked on the server on every request.
- Admin login needs two-step verification. Every admin action is logged.
- Tokens are never stored readable. The QR tool checks every QR against the portal before it creates it.
- Before launch Claude runs the database security check again and tests every blocked state with a fake student.

## 4. Order of work
| # | Step | Who |
|---|---|---|
| 1 | Save the tools, fill in `set_keys.ps1` | Nat |
| 2 | **Import real data:** `python elf_sync.py details` | Nat runs, Claude checks the portal tables afterwards |
| 3 | Claude removes the fake test students | Claude |
| 4 | Sync ONE class of term results, compare one student with the school system | Nat runs, Claude checks |
| 5 | Put the parent site online (Cloudflare Pages) and test with a real student | Claude gives the steps, Nat clicks |
| 6 | Make ONE QR, print it, scan it with a phone | Nat |
| 7 | Admin pages wired to the backend | Nat sends the pages, Claude wires them |
| 8 | Nat sends the formats (cover, class pages, ID page); Claude builds the booklet maker | Nat sends, Claude builds |
| 9 | Annual report: `python elf_sync.py annual --year 2026-2027` (built, self-tested) | Nat runs after the three terms are synced |
| 10 | Full run: all QR codes, all booklets | Nat runs, Claude checks |
| 11 | Weekly backup with `elf_backup.py backup`, final security test | Nat runs, Claude checks |

## 5. Today, steps 1 and 2
1. Put `elf_sync.py`, `elf_qr.py`, `test_sync.py` in `REPORTS\tools`.
2. Copy `set_keys_TEMPLATE.ps1` to `REPORTS\tools\set_keys.ps1`. Open it in Notepad and replace the three PASTE texts:
   - the main school system's **service key**: in the dashboard of your school system's Supabase project, in the project settings under API keys, the secret key (it can read everything, so it stays only in this file);
   - the **SYNC_API_KEY** and **TOKEN_MASTER_SECRET** you saved earlier.
3. Open PowerShell in `REPORTS\tools` and run, one line at a time:
   ```
   . .\set_keys.ps1
   python elf_sync.py selftest
   python elf_sync.py details
   ```
4. Send Claude only the text that `details` prints (it contains no keys).

## 6. What Claude still needs from Nat, and when
- Step 8: the booklet and report formats.
- Step 5: nothing technical, only clicking where told.
- Before the final printing: the school's web domain (if the school has none, Claude will say exactly what to buy and how).

## 7. Booklet structure (decided 25 Nov 2026, from your formats)
24 A5 pages (148.5 x 210 mm), 6 sheets, stapled:
| Booklet page | Content | Source |
|---|---|---|
| 1 | Front cover | `templates/cover_front.pdf` (same for all) |
| 2 | Inside front cover = **identification page** (name, code, gender, date and place of birth, parents, photo) | `templates/inside_front.pdf` + student data |
| 3 | blank | interior master page 1 |
| 4 to 21 | Nine report-card spreads: Nursery 1, 2, 3, Primary 1 to 6 | interior master pages 2 to 19 |
| 22 | blank | interior master page 20 |
| 23 | Inside back cover | `templates/inside_back.pdf` |
| 24 | Back cover with the **unique QR** (and the student code beneath) | `templates/cover_back.pdf` + QR |
Each report-card spread opens as a left page (even) and a right page (odd), so the paired pages face each other. The tool puts the pages in booklet order on 12 A4 landscape sides; print double sided, flip on the SHORT edge, fold and staple.
