-- Run once in the SCHOOL DATABASE project (already applied on 30 Nov 2026 as migrations portal_push_setup + the two cron.schedule calls).
-- Additive only: nothing in the existing school tables is touched.
create extension if not exists pg_net;
create extension if not exists pg_cron;
create table if not exists public.portal_sync_runs (
  id bigint generated always as identity primary key,
  job text not null check (job in ('status','details','results','full')),
  status text not null default 'running' check (status in ('running','ok','failed')),
  started_at timestamptz not null default now(), finished_at timestamptz, summary jsonb, error text);
create table if not exists public.portal_sync_state (kind text not null, key text not null, value text, primary key (kind, key));
alter table public.portal_sync_runs enable row level security;
alter table public.portal_sync_state enable row level security;
revoke all on public.portal_sync_runs, public.portal_sync_state from anon, authenticated;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'portal_push_key') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'portal_push_key', 'Lets pg_cron call the portal-push function');
  end if; end $$;
create or replace function public.get_portal_push_key() returns text language sql security definer set search_path = public, vault as
  $$ select decrypted_secret from vault.decrypted_secrets where name = 'portal_push_key' limit 1 $$;
revoke all on function public.get_portal_push_key() from public, anon, authenticated;
grant execute on function public.get_portal_push_key() to service_role;

-- Schedules (UTC; Kigali is UTC+2): status every hour at minute 5, full sync daily at 04:10 UTC = 06:10 Kigali
select cron.schedule('elf-portal-status', '5 * * * *', $job$ select net.http_post(url := 'https://hejdppzparottbcnycjo.supabase.co/functions/v1/portal-push',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select decrypted_secret from vault.decrypted_secrets where name='portal_push_key')),
  body := '{"job":"status"}'::jsonb, timeout_milliseconds := 15000); $job$);
select cron.schedule('elf-portal-full', '10 4 * * *', $job$ select net.http_post(url := 'https://hejdppzparottbcnycjo.supabase.co/functions/v1/portal-push',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select decrypted_secret from vault.decrypted_secrets where name='portal_push_key')),
  body := '{"job":"full"}'::jsonb, timeout_milliseconds := 15000); $job$);
