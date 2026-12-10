import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Class PIN sheet: list a class with PIN status, and set random PINs for chosen learners in one call.
// PINs are generated here, stored only as PBKDF2 hashes, and returned once to the admin who asked.
// Deploy as the edge function "portal-admin-pins" with JWT verification OFF (it checks the admin session itself).

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ORIGIN = 'https://' + (Deno.env.get('ADMIN_RP_ID') ?? 'admin-portal.ecoleslafontaine.com');
const IDLE_MS = 15 * 60 * 1000, MAX_MS = 12 * 3600 * 1000;
const enc = new TextEncoder();
const CORS = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'content-type, x-admin-session', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const b64u = (buf: ArrayBuffer) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).split('+').join('-').split('/').join('_').split('=').join(''); };
const shaB64u = async (s: string) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));

async function session(req: Request) {
  const t = req.headers.get('x-admin-session') ?? '';
  if (!t) return null;
  const h = await shaB64u(t);
  const { data: s } = await db.from('admin_sessions').select('*').eq('token_hash', h).maybeSingle();
  if (!s || !s.mfa_ok) return null;
  const now = Date.now();
  if (now - new Date(s.last_seen).getTime() > IDLE_MS || now - new Date(s.created_at).getTime() > MAX_MS) return null;
  await db.from('admin_sessions').update({ last_seen: new Date().toISOString() }).eq('token_hash', h);
  return s;
}
async function hashPin(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return 'pbkdf2$100000$' + btoa(String.fromCharCode(...salt)) + '$' + btoa(String.fromCharCode(...new Uint8Array(bits)));
}
function randomPin() { const n = new Uint32Array(1); crypto.getRandomValues(n); return String(n[0] % 1000000).padStart(6, '0'); }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const s = await session(req);
  if (!s) return json({ error: 'unauthorized' }, 401);
  let body: any; try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  try {
    if (body.action === 'class_pins') {
      const cid = Number(body.class_id);
      if (!cid) return json({ error: 'invalid_request' }, 400);
      const { data: studs } = await db.from('students').select('student_code, first_name, last_name, status').eq('class_id', cid).order('last_name').limit(300);
      const codes = (studs ?? []).map((x: any) => x.student_code);
      const { data: acs } = codes.length ? await db.from('access_controls').select('student_code, pin_enabled, qr_status').in('student_code', codes) : { data: [] };
      const m = new Map((acs ?? []).map((x: any) => [x.student_code, x]));
      return json({ ok: true, students: (studs ?? []).map((x: any) => ({ student_code: x.student_code, name: x.first_name + ' ' + x.last_name, status: x.status, has_access: m.has(x.student_code), pin_enabled: !!m.get(x.student_code)?.pin_enabled })) });
    }
    if (body.action === 'bulk_set_pins') {
      const codes: string[] = (Array.isArray(body.student_codes) ? body.student_codes : []).map(String).slice(0, 40);
      if (!codes.length) return json({ error: 'no_students' }, 400);
      const { data: studs } = await db.from('students').select('student_code, first_name, last_name').in('student_code', codes);
      const out: any[] = [];
      for (const st of studs ?? []) {
        const pin = randomPin();
        const { data, error } = await db.from('access_controls').update({ pin_hash: await hashPin(pin), pin_enabled: true, pin_failed_attempts: 0, pin_locked_until: null }).eq('student_code', st.student_code).select('student_code');
        if (!error && data?.length) out.push({ student_code: st.student_code, name: st.first_name + ' ' + st.last_name, pin });
      }
      await db.from('admin_log').insert({ admin_email: s.label, action: 'bulk_set_pins', target: 'class', details: { count: out.length } });
      return json({ ok: true, pins: out, requested: codes.length });
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    console.error('portal-admin-pins error', e);
    return json({ error: 'server_error' }, 500);
  }
});
