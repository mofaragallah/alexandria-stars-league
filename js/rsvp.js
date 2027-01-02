'use strict';
/* Quick-RSVP: player link, team board, and the slot on the match page. */
(()=>{
const{esc,icon,say}=App,sb=App.sb;
const ST={going:'حاضر',maybe:'متردد',declined:'معتذر',pending:'لسه ما ردش'};
const TAGS={work:'شغل أو دراسة',travel:'مسافر',injury:'إصابة',family:'ظرف عائلي',other:'سبب تاني'};
const S={data:{},me:null,tag:null,note:'',filter:'all'};
/* The admin attendance page shows the same board as #/rsvp-team. */
const parts=()=>{const p=location.hash.split('/').slice(1);if(p[0]!=='admin'||p[1]!=='attendance')return p;const[m,t]=(p[2]||'').split('~');return['rsvp-team',m,t]};
const listed=()=>document.querySelector('#rsvp[data-matches]');
const staff=m=>App.roles.some(r=>!App.preview&&(r.role==='owner'||(r.role==='organizer'&&r.competition_id===m.competition_id)));
const teamsFor=m=>[m.home_team_id,m.away_team_id].filter(t=>staff(m)||(!App.preview&&App.roles.some(r=>r.role==='manager'&&r.team_id===t)));
const match=id=>App.D.matches.find(m=>m.id===id);
const tname=id=>App.D.team.get(id)?.name_ar||'';
const when=d=>d?new Intl.DateTimeFormat('ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}).format(new Date(d)):'';
const link=(m,t,token)=>`${location.origin}${location.pathname}#/rsvp/${m}/${t}/${token}`;
const count=(d,s)=>d.players.filter(p=>p.status===s).length;
const title=(m,t)=>`${tname(t)} ضد ${tname(t===m.home_team_id?m.away_team_id:m.home_team_id)}`;
const invite=(m,t,d)=>[`⚽ ماتش ${title(m,t)}`,`📅 ${when(m.kickoff_at)||'الميعاد لسه ما اتحددش'}`,m.venue&&`📍 ${m.venue}`,d.deadline&&`⏳ آخر ميعاد للرد: ${when(d.deadline)}`,'','اختار اسمك وسجّل (حضور - غياب) من اللينك ده 👇',link(m.id,t,d.token)].filter(x=>x!==null&&x!==undefined&&x!==false).join('\n');
const toManager=(m,t,d)=>`أهلاً ${d.manager||'كابتن'}، ابعت الرسالة دي على جروب ${tname(t)}:\n\n${invite(m,t,d)}`;
const summary=(m,t,d)=>[`حضور ماتش ${title(m,t)}`,...['going','maybe','declined','pending'].map(s=>{const l=d.players.filter(p=>p.status===s);return l.length?`\n${ST[s]} (${l.length}):\n${l.map(p=>p.name).join('، ')}`:''}).filter(Boolean)].join('\n');
const svg=p=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2.5">${p}</svg>`;
const MARK={going:svg('<path d="M5 12l5 5L20 7"/>'),maybe:svg('<path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01"/>'),declined:svg('<path d="M6 6l12 12M18 6L6 18"/>')};
const level=d=>{const n=count(d,'going');return count(d,'pending')===d.players.length?['none','لسه مفيش ردود']:n>=d.min?['ok','جاهز للماتش']:n>=d.min-3?['warn','تحذير نقص عدد']:['bad','القائمة لم تكتمل']};
const badge=d=>`<span class="rsvp-badge ${level(d)[0]}">${level(d)[1]}</span>`;
const tiles=d=>`<div class="rsvp-tiles">${Object.keys(ST).map(k=>`<div class="rsvp-c ${k}"><b>${count(d,k)}</b>${ST[k]}</div>`).join('')}</div>`;
const bar=d=>`<progress class="${level(d)[0]}" max="${d.min}" value="${Math.min(count(d,'going'),d.min)}" aria-label="جاهزية الفريق"></progress>`;
const heading=(m,t)=>`<div class="rsvp-vs">${[m.home_team_id,m.away_team_id].map(x=>`<div class="${x===t?'mine':''}">${App.tlogo(x)}<b>${esc(tname(x))}</b></div>`).join('<span>ضد</span>')}</div><p class="meta rsvp-mid">${esc([when(m.kickoff_at),m.venue].filter(Boolean).join('، '))}</p>`;
const box=t=>`<div class="box empty">${t}</div>`;

function playerView(d,m,t){
  const me=d.players.find(p=>p.id===S.me);
  const head=`<div class="box">${heading(m,t)}${tiles(d)}</div>${d.closed?'<p class="box">قفلنا التسجيل. كلّم إداري الفريق لو عايز تغيّر ردك.</p>':''}`;
  if(!me)return`<div class="box">${heading(m,t)}</div><h2>اختار اسمك</h2><div class="box">${d.players.map(p=>`<button type="button" class="row rsvp-row" data-r="me" data-v="${p.id}"><b class="rsvp-num">${p.shirt??''}</b><span class="grow">${esc(p.name)}</span><span class="rsvp-pill ${p.status}">${ST[p.status]}</span></button>`).join('')||'<p class="meta">قايمة الفريق لسه فاضية. كلّم الإداري.</p>'}</div>`;
  const off=d.closed?'disabled':'';
  return head+`<div class="box"><div class="rsvp-head"><b>${esc(me.name)}</b><button type="button" class="btn ghost small" data-r="me" data-v="">تغيير اللاعب</button></div>
    <div class="rsvp-choices">${['going','declined','maybe'].map(s=>`<button type="button" class="rsvp-choice ${s}" data-r="answer" data-v="${s}" aria-pressed="${me.status===s}" ${off}>${MARK[s]}${ST[s]}</button>`).join('')}</div>
    ${me.status==='declined'&&!d.closed?`<p class="meta">السبب، بيشوفه إداري الفريق وإدارة الدوري بس</p><div class="rsvp-chips">${Object.entries(TAGS).map(([k,v])=>`<button type="button" data-r="tag" data-v="${k}" aria-pressed="${S.tag===k}">${v}</button>`).join('')}</div>
    <form data-rf="decline"><label>ملاحظة قصيرة (اختياري)<input name="note" maxlength="140" value="${esc(S.note)}"></label><button class="btn small">احفظ الملاحظة</button></form>`:''}</div>`;
}
function boardView(d,m,t){
  const list=d.players.filter(p=>S.filter==='all'||p.status===S.filter);
  const local=v=>{if(!v)return'';const x=new Date(v);return new Date(x-x.getTimezoneOffset()*6e4).toISOString().slice(0,16)};
  return`<div class="box">${heading(m,t)}<div class="rsvp-head"><b>${count(d,'going')} من ${d.min} حاضر</b>${badge(d)}</div>${bar(d)}${tiles(d)}
  <button class="rsvp-wa" data-r="preview" data-v="invite">${icon('chat')}ابعت الدعوة على واتساب</button>
  ${d.admin?`<button class="rsvp-wa" data-r="preview" data-v="manager">${icon('chat')}ابعت اللينك لإداري ${esc(tname(t))}</button>`:''}
  <p class="rsvp-actions"><button class="btn ghost small" data-r="copy" data-v="invite">انسخ الرسالة</button><button class="btn ghost small" data-r="copy" data-v="summary">انسخ الملخص للجروب</button><button class="btn ghost small" data-r="lock">${d.locked?'افتح التسجيل':'اقفل القايمة'}</button></p></div>
  <div class="rsvp-chips">${[['all','الكل'],...Object.entries(ST)].map(([k,v])=>`<button data-r="filter" data-v="${k}" aria-pressed="${k===S.filter}">${v} (${k==='all'?d.players.length:count(d,k)})</button>`).join('')}</div>
  <div class="box">${list.map(p=>`<div class="row"><b class="rsvp-num">${p.shirt??''}</b><span class="grow">${esc(p.name)}${p.tag||p.note?`<br><span class="meta">${esc([TAGS[p.tag],p.note].filter(Boolean).join('، '))}</span>`:''}</span><select class="rsvp-pill ${p.status}" data-r="set" data-v="${p.id}" aria-label="حالة ${esc(p.name)}">${Object.entries(ST).map(([k,v])=>`<option value="${k}" ${k===p.status?'selected':''}>${v}</option>`).join('')}</select></div>`).join('')||'<p class="meta">مفيش لاعيبة هنا</p>'}</div>
  ${d.admin?`<details class="box"><summary>إعدادات الماتش وإداري الفريق</summary><form data-rf="settings"><label>آخر ميعاد للرد<input type="datetime-local" name="deadline" value="${local(d.deadline)}"></label><label>أقل عدد للفريق<input type="number" name="min" min="1" max="40" required value="${d.min}"></label><label>اسم الإداري<input name="name" maxlength="60" value="${esc(d.manager)}"></label><label>رقم واتساب الإداري<input name="phone" type="tel" dir="ltr" value="${esc(d.phone?'0'+d.phone.slice(2):'')}"></label><button class="btn">حفظ</button></form></details>`:''}`;
}
/* The readiness card carries one link: the match's attendance page in the admin area. */
const teamCard=(m,t,d,name)=>`<div class="rsvp-head">${App.tlogo(t)}<b class="grow">${esc(name)}</b>${badge(d)}</div><p><b>${count(d,'going')} من ${d.min}</b> حاضر</p>${bar(d)}${tiles(d)}<a class="btn wide" href="#/admin/attendance/${m.id}~${t}">تأكيد الحضور</a>`;
function cardList(el){
  const t=el.dataset.team;
  return el.dataset.matches.split(',').map(id=>{const m=match(id),d=m&&S.data[id+t];if(!m)return'';
    const name=title(m,t);
    return`<div class="box">${d?teamCard(m,t,d,name):`<b>${esc(name)}</b>`}<p class="meta">${esc([when(m.kickoff_at),m.venue].filter(Boolean).join('، '))||'الميعاد لسه ما اتحددش'}</p></div>`}).join('');
}
function slot(m){
  if(!['scheduled','postponed'].includes(m.status)||(m.kickoff_at&&Date.parse(m.kickoff_at)-Date.now()<=18e5))return'';
  const cards=teamsFor(m).map(t=>{const d=S.data[m.id+t];if(!d)return'';
    return`<div class="rsvp-team">${teamCard(m,t,d,tname(t))}</div>`}).join('');
  return cards&&`<div class="box">${cards}</div>`;
}
function preview(m,t,d,kind){
  const text=kind==='manager'?toManager(m,t,d):invite(m,t,d);
  if(kind==='manager'&&!d.phone)return say('ضيف رقم الإداري الأول من إعدادات الماتش تحت');
  const x=document.createElement('dialog');x.className='rsvp-dlg';
  x.innerHTML=`<h2>${kind==='manager'?'رسالة لإداري '+esc(tname(t)):'دعوة الجروب'}</h2>${kind==='manager'?`<p class="meta">${esc(d.manager||'')} <bdi dir="ltr">0${esc(d.phone.slice(2))}</bdi></p>`:''}<div class="rsvp-bubble">${esc(text)}</div><a class="rsvp-wa" target="_blank" rel="noopener" href="https://wa.me/${kind==='manager'?d.phone:''}?text=${encodeURIComponent(text)}">افتح واتساب</a><form method="dialog"><button class="btn ghost small">قفل</button></form>`;
  x.addEventListener('close',()=>x.remove());document.body.append(x);x.showModal();
}
/* Fetch what the current page needs, then repaint only our own area. */
async function load(){
  const list=listed(),[v,mid,tid,token]=parts(),m=mid&&match(mid);if(!m&&!list)return paint();
  const get=async(fn,args,key)=>{const{data,error}=await sb.rpc(fn,args);if(error){if(error.code==='42501')delete S.data[key],S.data[key+'x']=true}else S.data[key]=data,delete S.data[key+'x']};
  if(list)await Promise.all(list.dataset.matches.split(',').map(id=>get('rsvp_board',{p_match:id,p_team:list.dataset.team},id+list.dataset.team)));
  if(v==='rsvp')await get('rsvp_open',{p_match:mid,p_team:tid,p_token:token},mid+tid);
  if(v==='rsvp-team')await get('rsvp_board',{p_match:mid,p_team:tid},mid+tid);
  if(v==='match')await Promise.all(teamsFor(m).map(t=>get('rsvp_board',{p_match:mid,p_team:t},mid+t)));
  paint();
}
function paint(){
  const[v,mid,tid]=parts(),el=document.getElementById('rsvp');
  document.body.classList.toggle('rsvp-guest',v==='rsvp');
  if(!el||el.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea')||el.querySelector('details[open]'))return;
  if(el.dataset.matches){el.innerHTML=cardList(el);return}
  const m=match(mid);if(!m){el.innerHTML=box('الماتش مش موجود');return}
  if(v==='match'){const h=slot(m);el.innerHTML=h?'<h2>تأكيد الحضور والجاهزية</h2>'+h:'';return}
  const d=S.data[mid+tid];
  el.innerHTML=S.data[mid+tid+'x']?box(v==='rsvp'?'اللينك ده مش شغال. اطلب لينك جديد من إداري الفريق.':'مش مسموح لك تشوف قايمة الفريق ده.'):!d?box('بنحمّل القايمة'):v==='rsvp'?playerView(d,m,tid):boardView(d,m,tid);
}
const shell=()=>'<div id="rsvp"></div>';
App.views.rsvp=App.views['rsvp-team']=shell;
let shown='';
window.RSVP={after(v,id){
  if(v==='admin')v=listed()?'list':parts()[0];
  if(!['match','rsvp','rsvp-team','list'].includes(v)){document.body.classList.remove('rsvp-guest');shown='';return}
  if(v==='match')document.querySelector('#main .match')?.insertAdjacentHTML('afterend',shell());
  if(shown!==location.hash){shown=location.hash;S.tag=null;S.note='';S.filter='all';S.me=null;paint();load()}
  else{paint();load()}
}};
const redraw=()=>{document.activeElement?.blur();document.querySelector('#rsvp details')?.removeAttribute('open');paint()};
async function call(fn,args,ok){
  const{error}=await sb.rpc(fn,args);
  if(error){say(error.message==='closed'?'التسجيل اتقفل':'ما اتحفظش، جرّب تاني');return false}
  say(ok,1500);redraw();await load();return true;
}
const answer=(status,tag,note)=>{const[,mid,tid,token]=parts();return call('rsvp_answer',{p_match:mid,p_team:tid,p_token:token,p_player:S.me,p_status:status,p_tag:tag||null,p_note:note||null},'اتسجل ردك')};
document.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-r]');if(!b)return;
  const{r,v,t}=b.dataset,[,mid,hashTeam]=parts(),tid=t||hashTeam,m=match(mid),d=S.data[mid+tid];
  if(r==='me'){S.me=v||null;S.tag=null;S.note='';redraw();scrollTo(0,0)}
  if(r==='answer')await answer(v,S.tag,S.note);
  if(r==='tag'){S.tag=v;await answer('declined',v,S.note)}
  if(r==='preview')preview(m,tid,d,v);
  if(r==='filter'){S.filter=v;redraw()}
  if(r==='copy')try{await navigator.clipboard.writeText(v==='invite'?invite(m,tid,d):summary(m,tid,d));say('اتنسخ',1500)}catch{say('المتصفح منع النسخ')}
  if(r==='lock')await call('rsvp_lock',{p_match:mid,p_team:tid,p_locked:!d.locked},'تم');
});
document.addEventListener('change',e=>{
  if(e.target.dataset.r!=='set')return;
  const[,mid,tid]=parts(),el=e.target;el.blur();
  call('rsvp_set',{p_match:mid,p_team:tid,p_player:el.dataset.v,p_status:el.value},'اتحفظ');
});
document.addEventListener('submit',async e=>{
  const f=e.target,kind=f.dataset.rf;if(!kind)return;
  const x=Object.fromEntries(new FormData(f)),[,mid,tid]=parts();
  if(kind==='decline')return answer('declined',S.tag,S.note);
  let phone=x.phone.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g,'').replace(/^(0020|20|0)/,'');
  if(phone&&!/^1[0125]\d{8}$/.test(phone))return say('رقم الموبايل مش مظبوط');
  await call('rsvp_settings',{p_match:mid,p_team:tid,p_deadline:x.deadline?new Date(x.deadline).toISOString():null,p_min:+x.min,p_name:x.name,p_phone:phone?'20'+phone:''},'اتحفظ');
});
document.addEventListener('input',e=>{if(e.target.closest('[data-rf=decline]'))S.note=e.target.value});
addEventListener('hashchange',()=>document.querySelector('.rsvp-dlg')?.close());
setInterval(()=>{if(!document.hidden&&document.getElementById('rsvp')&&App.D)load()},10000);
})();
