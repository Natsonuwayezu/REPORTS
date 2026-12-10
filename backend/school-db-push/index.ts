import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildDetails, computeAnnualClass, computeClass, computeMidtermClass, isMidterm, NONCORE_DEFAULT, termNumber } from './compute.js';

// ELF portal push. Runs INSIDE the school database project, started by pg_cron (hourly status, daily full sync).
// It reads the school tables with the service role and pushes to the parent portal (portal-sync) as drafts:
// student details, guardians, subjects, statuses, removals, term results and, once all three terms have marks, the annual report.
// Nothing is ever published automatically. Needs the secret PORTAL_SYNC_KEY (same value as the portal's SYNC_API_KEY).
// Callers prove themselves with the header x-cron-key (stored in Vault, never in this code).

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const PORTAL_URL = Deno.env.get('PORTAL_SYNC_URL') ?? 'https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-sync';
const PORTAL_KEY = Deno.env.get('PORTAL_SYNC_KEY') ?? '';
const NONCORE = (Deno.env.get('NONCORE_SUBJECTS') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const BY = 'school-db cron';
const VALID = ['Active', 'Inactive', 'Transferred', 'Graduated'];

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const chunk = <T>(a: T[], n: number): T[][] => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
async function sha(s: string) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }

async function readAll(table: string, columns = '*', apply?: (q: any) => any, order = 'id'): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    let q: any = db.from(table).select(columns).order(order).range(from, from + 999);
    if (apply) q = apply(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

async function portal(payload: unknown): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 110000);
  try {
    const r = await fetch(PORTAL_URL, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-sync-key': PORTAL_KEY }, body: JSON.stringify(payload) });
    const text = await r.text();
    try { return JSON.parse(text); } catch { return { ok: false, http_status: r.status, body: text.slice(0, 200) }; }
  } catch (e) { return { ok: false, errors: [String((e as Error).message)] }; } finally { clearTimeout(timer); }
}

async function getState(kind: string): Promise<Map<string, string>> {
  const rows = await readAll('portal_sync_state', 'key,value', (q) => q.eq('kind', kind), 'key');
  return new Map(rows.map((r) => [r.key, r.value]));
}
async function putState(kind: string, entries: [string, string][]) {
  for (const part of chunk(entries, 500)) {
    const { error } = await db.from('portal_sync_state').upsert(part.map(([key, value]) => ({ kind, key, value })), { onConflict: 'kind,key' });
    if (error) throw new Error('state: ' + error.message);
  }
}
async function dropState(kind: string, keys: string[]) {
  for (const part of chunk(keys, 200)) await db.from('portal_sync_state').delete().eq('kind', kind).in('key', part);
}

// ── statuses (hourly): only what changed since the last push ──
async function jobStatus(force: boolean) {
  const students = await readAll('students', 'id,student_code,status,is_deleted');
  const last = force ? new Map<string, string>() : await getState('status');
  const items = students.map((s) => ({ student_code: s.student_code, status: s.is_deleted ? 'Inactive' : s.status }))
    .filter((i) => VALID.includes(i.status) && last.get(i.student_code) !== i.status);
  const errors: string[] = [];
  const done: [string, string][] = [];
  for (const part of chunk(items, 80)) {
    const res = await portal({ action: 'set_status', requested_by: BY, items: part });
    if (res.ok === false && !(res.updated > 0)) errors.push(...(res.errors ?? [JSON.stringify(res).slice(0, 150)]));
    else { done.push(...part.map((i) => [i.student_code, i.status] as [string, string])); if (res.errors?.length) errors.push(...res.errors.slice(0, 3)); }
  }
  await putState('status', done);
  return { changed: items.length, pushed: done.length, errors: errors.slice(0, 10) };
}

// ── details (daily): classes, subjects with maxima, students, family details, guardians, removed guardians ──
async function jobDetails() {
  const raw = {
    classes: await readAll('classes'), subjects: await readAll('subjects'),
    students: await readAll('students'), guardians: await readAll('guardians'),
  };
  const { classes, subjects, rows } = buildDetails(raw);
  const errors: string[] = [];
  let first = true, sent = 0;
  for (const part of chunk(rows, 60)) {
    const res = await portal({ action: 'sync_details', requested_by: BY, classes: first ? classes : [], subjects: first ? subjects : [],
      students: part.map((r) => r.student), private_info: part.map((r) => r.private), guardians: part.flatMap((r) => r.guardians) });
    first = false;
    if (res.ok === false) errors.push(...(res.errors ?? [JSON.stringify(res).slice(0, 150)]).slice(0, 3)); else sent += part.length;
  }
  // guardians that disappeared since the last run: switch them off in the portal (names blanked)
  const current = new Map<string, string>(rows.flatMap((r) => r.guardians.map((g: any) => [String(g.id), g.student_code] as [string, string])));
  const before = await getState('guardian');
  const removed = [...before.entries()].filter(([id]) => !current.has(id));
  for (const part of chunk(removed, 100)) {
    const res = await portal({ action: 'sync_details', requested_by: BY + ' removals',
      guardians: part.map(([id, code]) => ({ id: Number(id), student_code: code, guardian_type: 'Guardian', first_name: '-', last_name: '-', is_active: false })) });
    if (res.ok === false) errors.push(...(res.errors ?? ['removal push failed']).slice(0, 2));
  }
  if (errors.length === 0) {
    await putState('guardian', [...current.entries()]);
    await dropState('guardian', removed.map(([id]) => id));
    await putState('status', rows.map((r) => [r.student.student_code, r.student.status] as [string, string]));
  }
  return { students: sent, classes: classes.length, subjects: subjects.length, guardians_removed: removed.length, errors: errors.slice(0, 10) };
}

// ── results (daily): drafts for the active academic year; annual only when all three terms have marks ──
// A PAST year can be pushed on request: {"job":"results","year":"2025-2026"}. Its class lists are built from the marks
// (who has marks in that class that year), because students.class_id already shows this year's class.
async function jobResults(force: boolean, yearName?: string) {
  const years = await readAll('academic_years');
  const year = (yearName ? years.find((y) => y.name === yearName) : years.find((y) => y.is_active)) ?? null;
  if (!year) return { skipped: yearName ? `no academic year named ${yearName}` : 'no active academic year' };
  const history = !year.is_active;
  const terms = (await readAll('terms')).filter((t) => t.academic_year_id === year.id);
  const classes = (await readAll('classes')).filter((c) => c.is_active !== false);
  const subjects = await readAll('subjects');
  const scale = await readAll('grading_scale', 'grade,min_percentage');
  const allStudents = await readAll('students', 'id,student_code,class_id,status,is_deleted');
  let students = allStudents;
  const hashes = force ? new Map<string, string>() : await getState('results');
  const numbered = new Map(terms.map((t) => [termNumber(t, terms), t]));
  const marksByAssessment = new Map<number, [number, number][]>();
  const assessments = await readAll('assessments', 'id,class_id,subject_id,term_id,assessment_name,assessment_type,max_marks,due_date', (q) => q.in('term_id', terms.map((t) => t.id)));
  for (const part of chunk(assessments.map((a) => a.id), 150)) {
    for (const m of await readAll('marks', 'id,assessment_id,student_id,score', (q) => q.in('assessment_id', part))) {
      if (m.score === null) continue;
      if (!marksByAssessment.has(m.assessment_id)) marksByAssessment.set(m.assessment_id, []);
      marksByAssessment.get(m.assessment_id)!.push([m.student_id, m.score]);
    }
  }
  const marks = new Map<string, number>();
  for (const [aid, list] of marksByAssessment) for (const [sid, sc] of list) marks.set(aid + ':' + sid, sc);
  const summary: any = { year: year.name, history, term_pushes: 0, annual_pushes: 0, unchanged: 0, skipped_classes: [] as string[], errors: [] as string[] };
  const newHashes: [string, string][] = [];
  const push = async (term: string, cls: any, results: any[]) => {
    if (!results.length) return;
    const key = `${year.name}|${term}|${cls.id}`;
    const h = await sha(JSON.stringify(results));
    if (hashes.get(key) === h) { summary.unchanged++; return; }
    for (const part of chunk(results, 100)) {
      const res = await portal({ action: 'sync_term_results', requested_by: BY, academic_year: year.name, term, results: part });
      if (res.ok === false) { summary.errors.push(`${cls.name} ${term}: ` + (res.errors ?? [res.error ?? JSON.stringify(res).slice(0, 120)]).slice(0, 2).join('; ')); return; }
    }
    newHashes.push([key, h]);
    term === 'annual' ? summary.annual_pushes++ : summary.term_pushes++;
  };
  for (const cls of classes) {
    if (history) {   // this year's class list = the students who have marks in this class's assessments that year
      const ids = new Set<number>();
      for (const a of assessments.filter((x) => x.class_id === cls.id)) for (const [sid] of marksByAssessment.get(a.id) ?? []) ids.add(sid);
      students = allStudents.filter((st) => ids.has(st.id)).map((st) => ({ ...st, class_id: cls.id, status: 'Active', is_deleted: false }));
    }
    const perTerm: Record<string, any[]> = {};
    for (const [n, t] of numbered) perTerm[n] = assessments.filter((a) => a.class_id === cls.id && a.term_id === t.id);
    for (const [n, list] of Object.entries(perTerm)) {
      if (!list.length) continue;
      await push(n, cls, computeClass(cls, list, marks, students, subjects, scale));
      if (list.some(isMidterm)) {   // midterm report: only the Mid-term assessments, core subjects, own maxima
        await push('mid' + n, cls, computeMidtermClass(cls, year.name, list, marks, students, subjects, scale, NONCORE.length ? NONCORE : NONCORE_DEFAULT));
      }
    }
    if (['1', '2', '3'].every((n) => (perTerm[n] ?? []).length > 0)) {
      await push('annual', cls, computeAnnualClass(cls, { '1': perTerm['1'], '2': perTerm['2'], '3': perTerm['3'] }, marks, students, subjects, scale, NONCORE.length ? NONCORE : NONCORE_DEFAULT));
    } else if (Object.values(perTerm).some((l) => l.length)) summary.skipped_classes.push(cls.name + ' (annual waits for all 3 terms)');
  }
  if (newHashes.length) await putState('results', newHashes);
  summary.errors = summary.errors.slice(0, 10);
  return summary;
}

async function work(runId: number, job: string, force: boolean, yearName?: string) {
  const t0 = Date.now();
  try {
    const summary: any = {};
    if (job === 'status') Object.assign(summary, { status: await jobStatus(force) });
    if (job === 'details' || job === 'full') Object.assign(summary, { details: await jobDetails() });
    if (job === 'results' || job === 'full') Object.assign(summary, { results: await jobResults(force, yearName) });
    const errs = Object.values(summary).flatMap((s: any) => s?.errors ?? []);
    await db.from('portal_sync_runs').update({ status: errs.length ? 'failed' : 'ok', finished_at: new Date().toISOString(), summary: { ...summary, seconds: Math.round((Date.now() - t0) / 100) / 10 }, error: errs.length ? String(errs[0]).slice(0, 300) : null }).eq('id', runId);
  } catch (e) {
    await db.from('portal_sync_runs').update({ status: 'failed', finished_at: new Date().toISOString(), error: String((e as Error).message).slice(0, 300) }).eq('id', runId);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const { data: expected } = await db.rpc('get_portal_push_key');
  if (!expected || !safeEq(req.headers.get('x-cron-key') ?? '', String(expected))) return json({ error: 'unauthorized' }, 401);
  if (PORTAL_KEY.length < 32) return json({ error: 'server_not_configured', hint: 'set the secret PORTAL_SYNC_KEY' }, 500);
  const body = await req.json().catch(() => ({}));
  const job = ['status', 'details', 'results', 'full'].includes(body.job) ? body.job : null;
  if (!job) return json({ error: 'bad_job' }, 400);
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const { data: running } = await db.from('portal_sync_runs').select('id').eq('job', job).eq('status', 'running').gte('started_at', since).limit(1);
  if (running?.length) return json({ accepted: false, skipped: 'already running', run_id: running[0].id });
  const { data: run, error } = await db.from('portal_sync_runs').insert({ job }).select('id').single();
  if (error || !run) return json({ error: 'server_error' }, 500);
  (globalThis as any).EdgeRuntime.waitUntil(work(run.id, job, !!body.force, typeof body.year === 'string' ? body.year : undefined));
  return json({ accepted: true, run_id: run.id }, 202);
});
