# portal-push: the automatic sync that lives inside the school database

**What it is.** An Edge Function `portal-push` in the SCHOOL DATABASE Supabase project (ref hejdppzparottbcnycjo), started by pg_cron. It reads the school tables and pushes to the parent portal's `portal-sync`. No PC needed.

| Schedule (UTC) | Job | What it does |
|---|---|---|
| every hour at :05 | `status` | pushes only student statuses that changed (a student set Inactive or deleted loses QR access within the hour) |
| daily 04:10 (06:10 Kigali) | `full` | `details` (classes, subjects with maxima, students, family details, guardians, removed guardians switched off) then `results` (term results for the active academic year as DRAFTS; the annual report only when all three terms have assessments for that class) |

**Never automatic:** publishing. Everything arrives unpublished; the admin publishes. A published report whose marks later change is flagged `changed_since_published` in the portal.

**One required setting (Nat does it once).** In the school database project: Edge Functions, Secrets, add `PORTAL_SYNC_KEY` with the same value as the portal's `SYNC_API_KEY`. Optional secret `NONCORE_SUBJECTS` (comma separated, default Reading, Creative Arts, Sports) and `PORTAL_SYNC_URL`.

**See what happened.** `select id, job, status, started_at, finished_at, summary, error from portal_sync_runs order by id desc limit 10;`
**Run one now.** `select net.http_post(url := 'https://hejdppzparottbcnycjo.supabase.co/functions/v1/portal-push', headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select decrypted_secret from vault.decrypted_secrets where name='portal_push_key')), body := '{"job":"full","force":true}'::jsonb);` (`force` ignores the "unchanged" shortcut). Jobs: `status`, `details`, `results`, `full`.
**Pause.** `select cron.unschedule('elf-portal-full');` and `select cron.unschedule('elf-portal-status');` (recreate with setup.sql).
**Cron history.** `select * from cron.job_run_details order by start_time desc limit 10;`

**State it keeps in the school database (small, RLS on, no public access):** `portal_sync_runs` (history), `portal_sync_state` (last pushed statuses, guardian ids and result hashes so only changes are sent). The key that authenticates cron to the function is in Vault (`portal_push_key`), never in code.

**Tests.** `parity/`: `gen_cases.py` (needs `elf_sync.py`) and `run.mjs` prove `compute.js` produces identical term and annual reports to the Python tool on 250 random schools (5,982 student reports). Re-run after any change to the maths.

**Known limits.** Historical years are not pushed (only the active academic year). Conduct and second-sitting data are not included yet. If the portal project is moved, update `PORTAL_SYNC_URL`.
