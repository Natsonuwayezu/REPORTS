const BASE='https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token='',me=null,meta=null,idleT=null;
try{token=sessionStorage.getItem('elf_adm')||''}catch(e){}
const MESSAGES={wrong_password:'Wrong password.',locked:'Too many wrong tries. Wait 15 minutes.',school_unreachable:'The school system could not be reached.',unauthorized:'Your session ended. Sign in again.',mfa_required:'Fingerprint or face check needed.',super_admin_only:'Only the super admin can do this.',server_error:'Server error. Try again.',server_not_configured:'The server is not fully configured yet.',school_function_missing:'The school database is not ready for this yet (portal_apply_change is missing).',approve_it_first:'Approve the request first.',already_applied:'Already applied.',name_needs_manual_edit:'The new name cannot be split safely. Edit it in the school system by hand.',guardian_not_found:'No matching guardian in the school record. Edit it by hand.',guardian_not_unique:'More than one guardian matches. Edit it by hand.',guardian_missing:'This request has no guardian attached.',manual_change_needed:'This kind of request must be done by hand in the school system.',invalid_date:'The date is not valid.',student_not_found:'The learner was not found in the school record.',invalid_value:'The requested value is empty or too long.',forbidden:'The school database refused the gate key.',not_found_or_already_reviewed:'Already reviewed.'};

async function call(fn,body){
  let r;
  try{r=await fetch(BASE+fn,{method:'POST',headers:{'Content-Type':'application/json','x-admin-session':token},body:JSON.stringify(body)})}
  catch(e){throw new Error('No connection to the server.')}
  let j={};try{j=await r.json()}catch(e){}
  if(r.status===401&&token&&fn!=='portal-admin-auth'||(r.status===401&&body.action!=='login'))signOut(true);
  if(!r.ok||j.ok===false){const e=new Error(MESSAGES[j.error]||j.error||('Error '+r.status));e.code=j.error;throw e}
  return j;
}
const api=b=>call('portal-admin',b), auth=b=>call('portal-admin-auth',b);
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(()=>t.style.display='none',3200)}
function modal(html){$('#mbox').innerHTML=html;$('#modal').classList.add('on')}
function closeModal(){$('#modal').classList.remove('on')}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});


function resetIdle(){clearTimeout(idleT);if(token)idleT=setTimeout(()=>signOut(true),15*60*1000)}
['click','keydown','touchstart'].forEach(ev=>addEventListener(ev,resetIdle,{passive:true}));
function signOut(auto){
  if(token){try{fetch(BASE+'portal-admin-auth',{method:'POST',headers:{'Content-Type':'application/json','x-admin-session':token},body:JSON.stringify({action:'logout'}),keepalive:true})}catch(e){}}
  token='';me=null;try{sessionStorage.removeItem('elf_adm')}catch(e){}
  location.href='index.html'+(auto===true?'?timeout=1':'');
}
const PAGES=[['dashboard','Dashboard'],['requests','Change requests'],['students','Students'],['pinsheet','PIN sheet'],['notsynced','Not synced'],['publishing','Publishing'],['controls','Controls',1],['logs','Logs'],['signins','Sign-ins',1]];
function buildNav(cur){
  $('#nav').innerHTML='<div class="brand">ELF Admin</div>'+PAGES.filter(p=>!p[2]||me.role==='super_admin').map(p=>`<a class="${p[0]===cur?'on':''}" href="${p[0]}.html">${p[1]}</a>`).join('')+
   `<div class="who">${esc(me.label||'')}<br>${me.role==='super_admin'?'Super admin':'Admin'}<br><a style="padding:6px 0" id="so">Sign out</a></div>`;
  $('#so').onclick=()=>signOut();
  api({action:'requests_list',status:'pending'}).then(r=>{const n=(r.requests||[]).length;if(!n)return;const l=document.querySelector('#nav a[href="requests.html"]');if(l)l.innerHTML+=` <span class="tag bad">${n}</span>`;document.title='('+n+') '+document.title}).catch(()=>{});
}
const V=h=>{$('#view').innerHTML=h};
const fail=x=>{V(`<div class="card"><b>Could not load.</b><br><span class="mute">${esc(x.message)}</span></div>`)};
const fdt=s=>s?new Date(s).toLocaleString():'—';
// Every admin page calls boot(): it checks the session, loads the menu, then runs the page.
async function boot(cur,fn,needMeta){
  if(!token){location.replace('index.html');return}
  try{
    const r=await auth({action:'me'});
    if(!r.mfa_ok){location.replace('index.html');return}
    me={role:r.role,label:r.label};
    if(needMeta)meta=await api({action:'meta'});
  }catch(x){signOut(true);return}
  resetIdle();buildNav(cur);fn();
}
