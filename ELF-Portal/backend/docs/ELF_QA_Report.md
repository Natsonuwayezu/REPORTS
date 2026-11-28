# ELF Parent Portal: backend QA report

Date: 24 November 2026. Target: portal-api v4 (project "ELF Parent Portal"). Method: the test suite was run from inside the database against the live function, using fake students only (11 fixtures covering every state). All tests passed after one fix.

## 1. Defect found and fixed
| # | Defect | Risk | Fix | Re-test |
|---|---|---|---|---|
| 1 | PIN attempt counter could be raced: 8 parallel wrong PINs were all told "4 attempts left" | An attacker could try many PINs at once before the lock engaged | Attempts are now reserved atomically in the database before the PIN is checked (row lock) | 8 parallel guesses: exactly 4 "wrong" and 4 "locked" (5 evaluated, 3 refused) |
| 2 | Change requests could exceed the daily limit with parallel calls | Spam of requests to the admin | Atomic limit with a database lock | 12 parallel requests: exactly 5 accepted, 7 refused |
| 3 | No brake on repeated failures from one visitor | Guessing floods | Visitor brake: 60 failed lookups or PINs in 10 minutes returns HTTP 429 `rate_limited` | Verified |

## 2. Test matrix (all PASS)
**Normal path:** landing; years (published and unpublished terms); report; details for a term and for annual; more info masked (ID, phone, insurance) and full after a PIN.
**Blocked states:** unknown link, too-short link, empty link, injection-style link (all `not_found`, no information leaked); revoked QR (`not_found`); locked QR; inactive student (name only, no results, no other personal details); hidden records; term hidden by class visibility; graduated student (full access).
**PIN:** all actions refuse without a PIN session (`pin_required`); wrong PIN counts down attempts; lockout after 5; correct PIN refused during lockout; a PIN session works only for its own student; a tampered session is refused; a locked QR or pause overrides a valid session immediately.
**Global controls:** pause shows the message in three languages on every action, including for unknown links; hide-all-results keeps the details page but opens no reports.
**Input handling:** unknown action (HTTP 400); action not a string (HTTP 400); wrong data types for year and term do not crash the function.
**Concurrency and abuse:** parallel PIN guesses, parallel change requests, visitor flood (see section 1).

## 3. Security advisor (Supabase)
- 16 notices "RLS enabled, no policy": intended. No public role can read or write any table; only the server functions can.
- 1 warning: leaked-password protection for admin logins is off. This is an Auth setting that Claude cannot change; enable it in the dashboard if your plan allows, otherwise use long unique admin passwords with two-step verification (already required).

## 4. Known limits (accepted, documented)
- Anyone holding a QR link can lock its PIN for 15 minutes by guessing wrong 5 times (the price of brute-force protection).
- A QR link is a credential: a photographed QR gives access to basic details and published results; the optional PIN protects the full personal details.
- `elf_sync.py` and `elf_qr.py` have not yet run on real data.

## 5. Test data still present (remove before launch)
Fake students `ELF-TEST-001/002/003` and `ELF-TEST-PIN1/PIN2/LOCKED/INACTIVE/HIDDEN/REVOKED/GRAD/VIS`, fake classes 9001 and 9002, fake subjects 9001 and 9002. Claude removes them after the real data import.
