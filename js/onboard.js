'use strict';
/* Role step after sign-up, team-official requests, and their review. */
(()=>{
const{esc,say}=App,sb=App.sb;
let uid=null,mine=[],queue=[];
const D=()=>App.D,team=id=>D()?.team.get(id)?.name_ar||'';
const ST={pending:'مستني الرد',approved:'اتقبل',rejected:'اترفض'};
const isAdmin=()=>App.roles.some(r=>r.role==='owner'||r.role==='organizer');
async function rpc(fn,args){const{data,error}=await sb.rpc(fn,args);if(error){say(error.code==='42501'?'معندكش صلاحية':error.message);throw error}return data}
async function load(){
  if(!uid){mine=[];queue=[];return}
  const[a,b]=await Promise.all([sb.from('team_admin_requests').select('*').eq('user_id',uid).order('created_at',{ascending:false}),sb.rpc('team_admin_queue')]);
  mine=a.data||[];queue=b.data||[];if(D()&&!document.activeElement?.matches('input,textarea,select'))App.render();
}
function dialog(step){
  document.querySelector('#onboard')?.remove();
  const d=document.createElement('dialog');d.id='onboard';d.className='ask';
  const comps=D().competitions;
  d.innerHTML=step==='role'?`<h2>دورك إيه؟</h2><button class="btn" value="fan">مشجع</button><button class="btn" value="official">إداري فريق</button>`
    :`<h2>طلب تعيين إداري فريق</h2><label>المسابقة<select id="oc"><option value="">اختار</option>${comps.map(c=>`<option value="${c.id}">${esc(c.name_ar)}</option>`).join('')}</select></label><label>الفريق<select id="ot"><option value="">اختار المسابقة الأول</option></select></label><label>رقم الموبايل (واتساب)<input id="op" type="tel" inputmode="numeric" dir="ltr" maxlength="11"></label><button class="btn" value="send">ابعت الطلب</button><button class="btn ghost" value="back">رجوع</button>`;
  d.addEventListener('cancel',e=>e.preventDefault());
  d.addEventListener('change',e=>{if(e.target.id==='oc')d.querySelector('#ot').innerHTML='<option value="">اختار الفريق</option>'+[...D().team.values()].filter(t=>t.competition_id===e.target.value&&!t.archived).map(t=>`<option value="${t.id}">${esc(t.name_ar)}</option>`).join('')});
  d.addEventListener('click',async e=>{
    const v=e.target.value,b=e.target.closest('button');if(!b)return;
    const fresh=App.profile&&!App.profile.account_type;
    if(v==='official')return dialog('form');
    if(v==='back'){d.remove();if(fresh)dialog('role');return}
    b.disabled=true;
    try{
      if(v==='fan'){const{error}=await sb.from('profiles').update({account_type:'fan'}).eq('id',uid);if(error)return say('حصلت مشكلة، جرب تاني');App.profile.account_type='fan'}
      if(v==='send'){
        const t=d.querySelector('#ot').value,p=d.querySelector('#op').value.trim();
        if(!t)return say('اختار المسابقة والفريق');
        if(!/^01[0125]\d{8}$/.test(p))return say('اكتب رقم موبايل صحيح من 11 رقم');
        await rpc('request_team_admin',{p_team:t,p_phone:p});App.profile.account_type='official';say('طلبك اتبعت، مستني الموافقة');load();
      }
      d.remove();
    }catch(x){console.warn(x)}finally{b.disabled=false}
  });
  document.body.append(d);d.showModal();
}
const check=()=>{if(D()&&uid&&App.user&&!App.needName&&App.profile&&!App.profile.account_type&&!document.querySelector('#onboard'))dialog('role')};
new MutationObserver(check).observe(document.querySelector('#main'),{childList:true});
const review=()=>isAdmin()&&!App.preview&&queue.length?`<h2>طلبات إداريين الفرق</h2><div class="box">${queue.map(r=>`<div class="row"><span class="grow"><b>${esc(r.name||'')}</b>، ${esc(team(r.team_id))}<br><span dir="ltr">${esc(r.email)} ${esc(r.phone)}</span></span><button class="btn" data-ob="yes" data-v="${r.id}">وافق</button><button class="btn ghost" data-ob="no" data-v="${r.id}">ارفض</button></div>`).join('')}</div>`:'';
const section=()=>App.user&&!App.preview?`<h2>إدارة فريق</h2><div class="box">${mine.map(r=>`<div class="row"><span class="grow">${esc(team(r.team_id))}</span><span class="meta">${ST[r.status]}</span></div>`).join('')}<button class="btn ghost" data-ob="new">اطلب تعيينك إداري فريق</button></div>`:'';
const me=App.views.me;App.views.me=(...a)=>me(...a)+review()+section();
const admin=App.views.admin;if(admin)App.views.admin=(...a)=>admin(...a)+(a[0]?'':review());
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-ob]');if(!b)return;
  if(b.dataset.ob==='new')return dialog('form');
  if(!confirm(b.dataset.ob==='yes'?'توافق على الطلب؟':'ترفض الطلب؟'))return;
  b.disabled=true;try{await rpc('decide_team_admin',{p_id:b.dataset.v,p_approve:b.dataset.ob==='yes'})}catch(x){console.warn(x)}load();
});
sb.auth.onAuthStateChange((_,s)=>{const id=s?.user?.id||null;if(id===uid)return;uid=id;document.querySelector('#onboard')?.remove();setTimeout(load,0)});
addEventListener('hashchange',()=>{if(/^#\/(me|admin)$/.test(location.hash))load()});
})();
