/* DevTools guard (deterrent). It cannot stop a determined person; real protection is the PIN and the server checks.
   Why the old one only fired after "Resume": a `debugger` statement on the page freezes the whole page, so the
   code that should react was frozen too. Now the `debugger` runs inside a background worker, which only freezes
   the worker. The page keeps running and notices the worker's heartbeat has stopped. Desktop only. */
(function () {
    if (/warn\.html$/.test(location.pathname)) return;
    var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return;

    var tripped = false, started = Date.now(), beat = Date.now(), hits = 0, worker = null;

    function trip() {
        if (tripped) return; tripped = true;
        try { sessionStorage.clear(); localStorage.clear(); } catch (e) {}
        try { if (worker) worker.terminate(); } catch (e) {}
        location.replace('warn.html');
    }

    /* 1. Worker heartbeat: paused worker = DevTools open with the debugger active */
    try {
        var src = 'setInterval(function(){postMessage(1)},250);' +
                  'setInterval(function(){(function(){debugger})()},400);';
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
        worker.onmessage = function () { beat = Date.now(); };
    } catch (e) { worker = null; }

    /* 2. Window-size gap (docked DevTools) */
    function sized() {
        return (window.outerWidth - window.innerWidth) > 160 || (window.outerHeight - window.innerHeight) > 160;
    }

    /* 3. Console probe: Chrome reads this getter only when the console is open */
    var probeSeen = false, probe = new Image();
    Object.defineProperty(probe, 'id', { get: function () { probeSeen = true; return ''; } });

    /* 4. Timing fallback when workers are not available */
    function slowDebugger() {
        var t = performance.now(); (function () { debugger; })();
        return performance.now() - t > 100;
    }

    function check() {
        if (tripped || Date.now() - started < 1500) return;
        var open = false;
        if (document.visibilityState === 'visible') {
            if (worker && Date.now() - beat > 1500) open = true;
            if (!worker && slowDebugger()) open = true;
        }
        if (sized()) open = true;
        probeSeen = false; console.debug(probe); console.clear();
        if (probeSeen) open = true;
        hits = open ? hits + 1 : 0;
        if (hits >= 2) trip();
    }
    setInterval(check, 500);
    /* a hidden or sleeping tab must not look like a paused worker */
    document.addEventListener('visibilitychange', function () { beat = Date.now(); hits = 0; });

    /* 5. Block the usual shortcuts and the right-click menu (not on form fields) */
    document.addEventListener('keydown', function (e) {
        var k = (e.key || '').toLowerCase(), c = e.ctrlKey || e.metaKey;
        if (e.key === 'F12' || (c && e.shiftKey && 'ijc'.indexOf(k) > -1) || (c && (k === 'u' || k === 's')) || (e.metaKey && e.altKey && 'iuj'.indexOf(k) > -1)) {
            e.preventDefault(); e.stopPropagation();
        }
    }, true);
    document.addEventListener('contextmenu', function (e) {
        if (!/^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) e.preventDefault();
    }, true);
})();

/* ELF Admin shared library: server calls, session, layout, dialogs, toasts and readable labels. */
const BASE='https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/';
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token='',me=null,meta=null,idleT=null;
try{token=sessionStorage.getItem('elf_adm')||''}catch(e){}
const ic=(n,extra='')=>`<i class="fa-solid fa-${n} ${extra}"></i>`;

const MESSAGES={wrong_password:'Wrong password.',locked:'Too many wrong tries. Wait 15 minutes.',school_unreachable:'The school system could not be reached.',unauthorized:'Your session ended. Sign in again.',mfa_required:'Fingerprint or face check needed.',super_admin_only:'Only the super admin can do this.',server_error:'Server error. Try again.',server_not_configured:'The server is not fully configured yet.',school_function_missing:'The school database is not ready for this yet.',approve_it_first:'Approve the request first.',already_applied:'Already applied.',not_found_or_already_reviewed:'This request was already reviewed.',name_needs_manual_edit:'The new name cannot be split safely. Edit it in the school system by hand.',guardian_not_found:'No matching guardian in the school record. Edit it by hand.',guardian_not_unique:'More than one guardian matches. Edit it by hand.',guardian_missing:'This request has no guardian attached.',manual_change_needed:'This kind of request must be done by hand in the school system.',invalid_date:'The date is not valid.',student_not_found:'The learner was not found in the school record.',invalid_value:'The requested value is empty or too long.',forbidden:'Not allowed.',no_students:'No learners selected.',pin_must_be_6_digits:'A PIN must have 6 digits.'};

async function call(fn,body){
  let r;
  try{r=await fetch(BASE+fn,{method:'POST',headers:{'Content-Type':'application/json','x-admin-session':token},body:JSON.stringify(body)})}
  catch(e){throw new Error('No connection to the server.')}
  let j={};try{j=await r.json()}catch(e){}
  if(r.status===401&&body.action!=='login')signOut(true);
  if(!r.ok||j.ok===false){const e=new Error(MESSAGES[j.error]||j.error||('Error '+r.status));e.code=j.error;throw e}
  return j;
}
const api=b=>call('portal-admin',b),auth=b=>call('portal-admin-auth',b),insight=b=>call('portal-admin-insight',b),pins=b=>call('portal-admin-pins',b);

/* ---------- readable labels ---------- */
const TERMS={'1':'End of Term 1','2':'End of Term 2','3':'End of Term 3',annual:'Annual report',mid1:'Midterm 1',mid2:'Midterm 2',mid3:'Midterm 3',welcome:'Welcoming test'};
const termKind=t=>String(t).startsWith('mid')?['Midterm','info']:String(t)==='annual'?['Annual','bad']:['End of term','warn'];
const termName=t=>TERMS[String(t)]||('Term '+t);
const periodName=(y,t)=>y+' · '+termName(t);
const FIELDS={student_name:'Student name',date_of_birth:'Date of birth',birthplace:'Birthplace',nationality:'Nationality',guardian_name:'Guardian name',guardian_phone:'Guardian phone',guardian_email:'Guardian email',guardian_national_id:'Guardian national ID',address:'Home address',medical_insurance:'Medical insurance',other:'Other change'};
const fieldName=f=>FIELDS[f]||human(f);
function human(s){s=String(s??'').split('_').join(' ').trim();return s?s[0].toUpperCase()+s.slice(1):''}
const ACTIONS={publish:['bullhorn','ok','Published reports'],unpublish:['eye-slash','warn','Unpublished reports'],student_update:['user-pen','info','Changed learner access'],set_pin:['key','ok','Set a PIN'],remove_pin:['key','warn','Removed a PIN'],bulk_set_pins:['key','ok','Created class PINs'],regenerate_qr:['qrcode','bad','Regenerated a QR code'],bulk_lock:['lock','warn','Locked or unlocked a class'],settings_set:['sliders','info','Changed portal settings'],visibility_set:['eye','info','Changed report visibility'],request_review:['inbox','info','Reviewed a change request'],request_apply:['check-double','ok','Applied a change to the school record'],passkey_registered:['fingerprint','ok','Registered a fingerprint or face device'],first_super_admin_created:['user-shield','info','Super admin created']};
const SCANS={ok:['circle-check','ok','Report opened'],locked:['lock','bad','Blocked: QR locked'],revoked:['ban','bad','Blocked: QR revoked'],pin_failed:['key','warn','Wrong PIN'],pin_ok:['circle-check','ok','PIN accepted'],pin_locked:['lock','bad','PIN locked after wrong tries'],not_found:['circle-question','warn','Unknown QR code'],paused:['pause','warn','Portal was paused']};
const scanInfo=r=>SCANS[r]||['circle-info','info',human(r)];
const SYNCS={students:'Learners and families',results:'Term results',annual:'Annual results',assessments:'Assessments'};
function detailText(a,d){
  if(!d||typeof d!=='object')return'';
  if(a==='publish'||a==='unpublish')return `${d.changed??0} changed out of ${d.requested??0} selected`;
  if(a==='bulk_set_pins')return `${d.count??0} learners`;
  if(a==='bulk_bulk_lock'||a==='bulk_lock')return `${d.count??0} learners · ${d.qr_status==='locked'?'locked':'unlocked'}${d.lock_reason?' · '+d.lock_reason:''}`;
  if(a==='student_update')return [d.qr_status?'QR '+d.qr_status:'',d.hide_records===true?'records hidden':d.hide_records===false?'records shown':'',d.lock_reason||''].filter(Boolean).join(' · ');
  if(a==='request_review')return d.status==='approved'?'Approved':'Rejected';
  if(a==='request_apply')return fieldName(d.field);
  if(a==='visibility_set')return d.hidden?'Hidden from parents':'Shown to parents';
  if(a==='settings_set'){const o=[];if('global_pause'in d)o.push(d.global_pause?'Portal paused':'Portal resumed');if('hide_all_results'in d)o.push(d.hide_all_results?'All results hidden':'Results visible');if(d.pause_message)o.push('Pause message edited');return o.join(' · ')}
  if(a==='regenerate_qr')return 'New QR version '+d.version;
  return Object.entries(d).map(([k,v])=>human(k)+': '+v).join(' · ');
}
const when=s=>s?new Date(s).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const fdt=when;
function ago(s){if(!s)return'never';const m=Math.round((Date.now()-new Date(s))/60000);if(m<1)return'just now';if(m<60)return m+' min ago';const h=Math.round(m/60);if(h<24)return h+' h ago';const d=Math.round(h/24);return d<31?d+' days ago':when(s)}
const initials=n=>String(n||'?').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const pct=(a,b)=>b?Math.round(100*a/b):0;
const nf=n=>n==null?'—':Number(n).toLocaleString('en-GB',{maximumFractionDigits:1});

/* names for student codes */
const _names={};
async function lookupNames(codes){
  const need=[...new Set(codes.filter(c=>/^STU-/i.test(String(c||''))&&!_names[c]))];
  if(need.length){try{const r=await insight({action:'names',codes:need});Object.assign(_names,r.map)}catch(e){}}
  return _names;
}
const nameOf=c=>_names[c]?.name||c||'—';
const classOf=c=>_names[c]?.class_name||'';
const whoCell=(code,sub)=>{const n=nameOf(code);return `<div class="who"><span class="av">${esc(initials(n))}</span><div><b>${esc(n)}</b><small>${esc(sub??classOf(code))}</small></div></div>`};

/* ---------- toasts and dialogs ---------- */
function toast(msg,type='ok'){
  let h=$('#toasts');if(!h){h=document.createElement('div');h.id='toasts';h.className='toasts';document.body.appendChild(h)}
  if(type===true)type='err';
  const t=document.createElement('div');t.className='toast '+type;
  t.innerHTML=ic(type==='err'?'circle-exclamation':type==='info'?'circle-info':'circle-check')+`<div>${esc(msg)}</div>`;
  h.appendChild(t);setTimeout(()=>{t.style.opacity='0';t.style.transition='opacity .3s';setTimeout(()=>t.remove(),320)},type==='err'?5200:3200);
}
const ok=m=>toast(m,'ok'),oops=m=>toast(m,'err');
function ensureModal(){let m=$('#modal');if(!m){m=document.createElement('div');m.id='modal';m.className='modal';m.innerHTML='<div class="box" id="mbox"></div>';document.body.appendChild(m);m.addEventListener('mousedown',e=>{if(e.target===m)closeModal()})}return m}
function modal(html,wide){const m=ensureModal();$('#mbox').className='box'+(wide?' wide':'');$('#mbox').innerHTML=html;m.classList.add('on')}
function closeModal(){const m=$('#modal');if(m)m.classList.remove('on')}
addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});
function confirmBox({title,text,confirm='Confirm',danger=false,icon='circle-question'}){
  return new Promise(res=>{
    modal(`<div class="mh"><span class="av ${danger?'t-bad':'t-brand'}" style="width:40px;height:40px;font-size:17px">${ic(icon)}</span><h3>${esc(title)}</h3></div><p class="mute" style="margin:0">${esc(text||'')}</p><div class="mf"><button class="btn alt" id="cN">Cancel</button><button class="btn ${danger?'bad':''}" id="cY">${esc(confirm)}</button></div>`);
    $('#cN').onclick=()=>{closeModal();res(false)};$('#cY').onclick=()=>{closeModal();res(true)};$('#cY').focus();
  });
}
function promptBox({title,label,placeholder='',confirm='Save',value=''}){
  return new Promise(res=>{
    modal(`<div class="mh"><h3>${esc(title)}</h3></div><label class="mute" style="display:block;margin-bottom:6px">${esc(label||'')}</label><input id="pI" placeholder="${esc(placeholder)}" value="${esc(value)}"><div class="mf"><button class="btn alt" id="pN">Cancel</button><button class="btn" id="pY">${esc(confirm)}</button></div>`);
    $('#pN').onclick=()=>{closeModal();res(null)};$('#pY').onclick=()=>{const v=$('#pI').value;closeModal();res(v)};$('#pI').focus();$('#pI').onkeydown=e=>{if(e.key==='Enter')$('#pY').click()};
  });
}

/* ---------- session and layout ---------- */
function resetIdle(){clearTimeout(idleT);if(token)idleT=setTimeout(()=>signOut(true),15*60*1000)}
['click','keydown','touchstart'].forEach(ev=>addEventListener(ev,resetIdle,{passive:true}));
function signOut(auto){
  if(token){try{fetch(BASE+'portal-admin-auth',{method:'POST',headers:{'Content-Type':'application/json','x-admin-session':token},body:JSON.stringify({action:'logout'}),keepalive:true})}catch(e){}}
  token='';me=null;try{sessionStorage.removeItem('elf_adm')}catch(e){}
  location.href='index.html'+(auto===true?'?timeout=1':'');
}
const NAV=[
  ['Overview'],['dashboard','Dashboard','gauge-high'],['marks','Marks overview','chart-column'],
  ['Learners'],['students','Students','user-graduate'],['pinsheet','PIN sheet','key'],['notsynced','Not synced','link-slash'],
  ['Publishing'],['publishing','Publish reports','bullhorn'],['requests','Change requests','inbox'],
  ['System'],['controls','Controls','sliders',1],['logs','Activity log','clock-rotate-left'],['signins','Sign-ins','shield-halved',1]
];
function buildShell(cur){
  const items=NAV.filter(n=>n.length===1||!n[3]||me.role==='super_admin');
  const nav=items.map(n=>n.length===1?`<div class="grp">${n[0]}</div>`:`<a class="nav ${n[0]===cur?'on':''}" href="${n[0]}.html">${ic(n[2])}<span>${n[1]}</span></a>`).join('');
  const title=(NAV.find(n=>n[0]===cur)||[])[1]||'';
  document.body.innerHTML=`<div class="shell" id="shell"><aside class="side"><div class="brand"><span class="lg">${ic('graduation-cap')}</span><span>ELF Admin<br><small style="font-weight:400;opacity:.65">Parent portal</small></span></div>${nav}<div class="foot"><div style="display:flex;gap:10px;align-items:center"><span class="av">${esc(initials(me.label))}</span><div><b style="color:#fff">${esc(me.label)}</b><br><small>${me.role==='super_admin'?'Super admin':'Admin'}</small></div></div><a class="btn alt sm" id="so" style="margin-top:12px;width:100%;justify-content:center">${ic('right-from-bracket')} Sign out</a></div></aside><div class="scrim" id="scrim"></div><div class="main"><header class="top"><button class="btn alt sm burger" id="bg">${ic('bars')}</button><b>${esc(title)}</b><span class="sp"></span><span class="chip" title="You are signed out after 15 minutes without activity"><span class="av">${esc(initials(me.label))}</span>${esc(me.label)}</span></header><main id="view"></main></div></div>`;
  $('#so').onclick=()=>signOut();
  $('#bg').onclick=()=>$('#shell').classList.toggle('open');$('#scrim').onclick=()=>$('#shell').classList.remove('open');
  api({action:'requests_list',status:'pending'}).then(r=>{const n=(r.requests||[]).length;if(!n)return;const a=$('a[href="requests.html"]');if(a)a.insertAdjacentHTML('beforeend',`<span class="bd">${n}</span>`);document.title='('+n+') '+document.title}).catch(()=>{});
}
const V=h=>{$('#view').innerHTML=h};
const pageHead=(t,sub,actions='')=>`<div class="ph"><div><h1>${t}</h1>${sub?`<p>${sub}</p>`:''}</div><span class="sp"></span>${actions}</div>`;
const skeleton=n=>'<div class="grid g6">'+'<div class="sk"></div>'.repeat(n||6)+'</div>';
const emptyBox=(icon,text)=>`<div class="empty">${ic(icon)}<div>${text}</div></div>`;
const fail=x=>{V(`<div class="card"><h2>${ic('triangle-exclamation','')} Could not load</h2><div class="mute">${esc(x.message)}</div></div>`)};
async function boot(cur,fn,needMeta){
  if(!token){location.replace('index.html');return}
  try{
    const r=await auth({action:'me'});
    if(!r.mfa_ok){location.replace('index.html');return}
    me={role:r.role,label:r.label};
    if(needMeta)meta=await api({action:'meta'});
  }catch(x){signOut(true);return}
  resetIdle();buildShell(cur);
  try{await fn()}catch(x){fail(x)}
}

/* ---------- learner report preview (what the parent will see) ---------- */
async function showLearner(resultId,back){
  try{
    const r=await insight({action:'learner_view',result_id:resultId}),t=r.result,rep=t.report||{},subs=rep.subjects||[];
    const annual=t.term==='annual';
    const red=(v,m)=>v!=null&&m&&v<m/2?'red':'';
    let rows='';
    if(annual)rows=subs.map(s=>`<tr><td><b>${esc(s.name)}</b></td>${['1','2','3'].map(k=>`<td class="num">${nf(s.terms?.[k]?.total)}</td>`).join('')}<td class="num"><b>${nf(s.annual?.total)}</b></td><td class="num ${s.annual?.percentage<50?'red':''}">${nf(s.annual?.percentage)}%</td><td>${esc(s.annual?.grade||'—')}</td></tr>`).join('');
    else rows=subs.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td class="num ${red(s.test_mark,s.test_max)}">${nf(s.test_mark)}${s.test_max?` <small class="mute">/${s.test_max}</small>`:''}</td><td class="num ${red(s.exam_mark,s.exam_max)}">${nf(s.exam_mark)}${s.exam_max?` <small class="mute">/${s.exam_max}</small>`:''}</td><td class="num ${red(s.mark,s.max)}"><b>${nf(s.mark)}</b> <small class="mute">/${nf(s.max)}</small></td><td class="num ${s.percentage<50?'red':''}">${s.percentage!=null?nf(s.percentage)+'%':'—'}</td><td>${esc(s.grade||'—')}</td></tr>`).join('');
    const head=annual?'<th>Subject</th><th class="num">Term 1</th><th class="num">Term 2</th><th class="num">Term 3</th><th class="num">Annual</th><th class="num">%</th><th>Grade</th>':'<th>Subject</th><th class="num">Test</th><th class="num">Exam</th><th class="num">Total</th><th class="num">%</th><th>Grade</th>';
    modal(`<div class="mh"><span class="av" style="width:42px;height:42px">${esc(initials(r.name))}</span><div><h3>${esc(r.name)}</h3><div class="mute">${esc(t.class_name)} · ${esc(periodName(t.academic_year,t.term))}</div></div><span class="sp"></span><span class="tag ${t.published?'ok':'warn'}">${t.published?'Published':'Not published'}</span></div>
      <div class="sum"><div><b>${nf(t.total_marks)}<small class="mute"> /${nf(t.max_marks)}</small></b><span>Total marks</span></div><div><b>${nf(t.average)}%</b><span>Average</span></div><div><b>${esc(t.grade||'—')}</b><span>Grade</span></div><div><b>${t.rank??'—'}<small class="mute"> of ${t.class_size??'—'}</small></b><span>Position</span></div></div>
      <div class="tw"><table class="rep"><thead><tr>${head}</tr></thead><tbody>${rows||'<tr><td colspan="6" class="mute">No subjects in this report.</td></tr>'}</tbody></table></div>
      <div class="mute" style="margin-top:10px;font-size:13px">Last synced ${when(t.synced_at)}${t.changed_since_published?' · <b class="red">changed since it was published</b>':''}</div>
      <div class="mf">${t.published?`<button class="btn alt" id="lvU">${ic('eye-slash')} Unpublish</button>`:`<button class="btn ok" id="lvP">${ic('bullhorn')} Publish this report</button>`}<button class="btn alt" id="lvC">Close</button></div>`,true);
    $('#lvC').onclick=back||closeModal;
    const flip=async pub=>{try{await api({action:'publish',ids:[t.id],publish:pub});ok(pub?'Report published':'Report unpublished');closeModal();if(window.onReportChanged)window.onReportChanged()}catch(x){oops(x.message)}};
    if($('#lvP'))$('#lvP').onclick=()=>flip(true);if($('#lvU'))$('#lvU').onclick=()=>flip(false);
  }catch(x){oops(x.message)}
}
