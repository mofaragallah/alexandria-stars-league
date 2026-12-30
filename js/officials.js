'use strict';
/* Team officials: the sign-up fields, the owner's picker on the team page, and pending requests. */
window.Officials=(()=>{
const L=(ar,en)=>App.lang==='ar'?ar:en;
const owner=()=>!App.preview&&App.roles.some(r=>r.role==='owner');
/* Egyptian mobile as 201XXXXXXXXX; '' when left empty, null when wrong. */
const phone=v=>{const d=String(v||'').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[\s()+-]/g,'');
  if(!d)return'';const m=/^(?:0020|20|0)?(1[0125]\d{8})$/.exec(d);return m?'20'+m[1]:null};
const local=p=>p?'0'+p.slice(2):'';
const phoneInput=(value='',attrs='')=>`<label>${L('رقم الموبايل','Mobile number')}<input name="phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" value="${App.esc(value)}" ${attrs}></label>`;

function fields(){
  const{teams,comp}=App.D;
  const list=teams.filter(t=>!t.archived&&comp.get(t.competition_id)&&!comp.get(t.competition_id).ended_at);
  const groups=[...new Set(list.map(t=>t.competition_id))].map(c=>`<optgroup label="${App.esc(comp.get(c).name_ar)}">${list.filter(t=>t.competition_id===c).map(t=>`<option value="${t.id}">${App.esc(t.name_ar)}</option>`).join('')}</optgroup>`).join('');
  return`<label>${L('نوع الحساب','Account type')}<select name="account_type" data-off="type"><option value="fan">${L('مشجع أو لاعب','Fan or player')}</option><option value="official">${L('إداري','Team official')}</option></select></label>
  <fieldset class="plain" hidden disabled><label>${L('الفريق','Team')}<select name="team_id" required><option value="">${L('اختار الفريق','Choose a team')}</option>${groups}</select></label>${phoneInput('','required')}
  <p class="meta">${L('صلاحية الإداري بتتفعّل بعد موافقة إدارة الدوري.','Official access starts after the league approves it.')}</p></fieldset>`;
}

let seq=0;
async function picker(box,team){
  const mine=++seq,{data,error}=await App.sb.rpc('team_official_options',{p_team:team});
  if(mine!==seq||!box.isConnected)return;
  if(error){box.innerHTML=`<p class="empty" role="alert">${L('مقدرناش نحمّل الحسابات.','Could not load the accounts.')}</p>`;return}
  const cur=data.find(u=>u.is_current),esc=App.esc;
  box.innerHTML=`<details class="pickbox"><summary>${L('إداري الفريق','Team official')}: <b>${cur?esc(cur.name||cur.email):L('لسه متحددش','Not set')}</b>${cur?.phone?` <bdi dir="ltr">${local(cur.phone)}</bdi>`:''}</summary>
  <form data-off="set" data-team="${team}" data-current="${cur?.id||''}">
    <input type="search" data-off="search" aria-label="${L('بحث','Search')}" placeholder="${L('ابحث بالاسم أو الإيميل أو الرقم','Search name, email or number')}">
    <div class="picklist">${data.map(u=>`<label class="row" data-key="${esc([u.name,u.email,local(u.phone)].join(' ').toLowerCase())}"><input type="radio" name="user" value="${u.id}" data-phone="${local(u.phone)}" data-name="${esc(u.name||u.email)}" ${u.is_current?'checked':''} required><span class="grow"><b>${esc(u.name||u.email)}</b>${u.requested&&!u.is_current?` <span class="tag">${L('طالب يبقى إداري','Requested')}</span>`:''}<br><span class="meta"><bdi dir="ltr">${esc(u.email)}</bdi>${u.phone?` · <bdi dir="ltr">${local(u.phone)}</bdi>`:''}</span></span></label>`).join('')}</div>
    <p class="empty" data-none hidden>${L('مفيش حساب بالاسم ده. لازم يعمل حساب الأول.','No match. They need an account first.')}</p>
    ${phoneInput(local(cur?.phone))}
    <button class="btn wide">${L('احفظ الإداري','Save official')}</button>
  </form></details>`;
}
async function requests(box){
  const{data,error}=await App.sb.rpc('pending_officials');
  if(!box.isConnected||error||!data.length)return;
  box.innerHTML=`<h2>${L('طلبات الإداريين','Official requests')}</h2><div class="box">${data.map(r=>`<a class="row" href="#/team/${r.team_id}"><span class="grow"><b>${App.esc(r.name)}</b><br><span class="meta">${App.esc(App.D.team.get(r.team_id)?.name_ar||'')}</span></span><bdi dir="ltr">${local(r.phone)}</bdi></a>`).join('')}</div>`;
}
function after(view,id){
  if(!owner())return;
  const main=document.querySelector('#main'),add=()=>{const b=document.createElement('div');return b};
  if(view==='team'&&App.D.team.get(id)){const b=add();b.className='box';b.textContent='…';main.firstElementChild.after(b);picker(b,id)}
  if(view==='admin'&&location.hash.startsWith('#/admin/regs')){const b=add();main.append(b);requests(b)}
}

const fold=s=>s.toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
document.addEventListener('input',e=>{
  if(e.target.dataset.off!=='search')return;
  const f=e.target.form,q=fold(e.target.value.trim());let n=0;
  f.querySelectorAll('[data-key]').forEach(r=>{r.hidden=!fold(r.dataset.key).includes(q);if(!r.hidden)n++});
  f.querySelector('[data-none]').hidden=n>0;
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.off==='type'){const s=t.closest('form').querySelector('fieldset');s.hidden=s.disabled=t.value!=='official'}
  if(t.name==='user'&&t.form?.dataset.off==='set')t.form.elements.phone.value=t.dataset.phone;
});
/* Enter in the search box must not save. */
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.off==='search')e.preventDefault()});
document.addEventListener('submit',async e=>{
  const f=e.target;if(f.dataset.off!=='set')return;
  e.preventDefault();
  const pick=f.querySelector('[name=user]:checked'),p=phone(f.elements.phone.value),b=f.querySelector('button');
  if(p===null)return App.say(L('رقم الموبايل مش مظبوط','That mobile number is not valid'));
  if(f.dataset.current&&f.dataset.current!==pick.value&&!confirm(L(`تخلي «${pick.dataset.name}» إداري الفريق بدل الحالي؟`,`Replace the current official with ${pick.dataset.name}?`)))return;
  b.disabled=true;
  const{error}=await App.sb.rpc('set_team_official',{p_team:f.dataset.team,p_user:pick.value,p_phone:p||null});
  if(error){b.disabled=false;return App.say(L('حصلت مشكلة. جرّب تاني.','Something went wrong. Try again.'))}
  App.say(L('اتحفظ','Saved'),1500);
  await picker(f.closest('.box'),f.dataset.team);
});
return{fields,phone,after};
})();
