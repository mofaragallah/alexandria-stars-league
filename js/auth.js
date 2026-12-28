'use strict';
/* Sign-in, sign-up, the mandatory full-name step and recovery from a broken saved session. */
window.Auth=(()=>{
const KEY='sb-'+new URL(CONFIG.url).hostname.split('.')[0]+'-auth-token';
const L=(ar,en)=>App.lang==='ar'?ar:en;
const flag=(k,v)=>{try{if(v===undefined)return sessionStorage.getItem(k);v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{return null}};
const limit=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),ms))]);
let mode='in';

/* A saved session the server no longer accepts is removed, so the page never hangs on it. */
async function guard(sb,raw){
  if(!raw)return;
  let bad=false;
  try{
    const s=JSON.parse(raw);if(!s.access_token||!s.refresh_token)throw 0;
    const{error}=await limit(sb.auth.getUser(),8000);
    bad=!!error&&error.name!=='AuthRetryableFetchError'&&!(error.status>=500)&&error.status!==429;
    flag('slow',null);
  }catch(e){
    if(!navigator.onLine)return;
    // One silent reload for a slow network; a second stall means the session is stuck.
    if(e?.message==='timeout'&&!flag('slow')){flag('slow','1');location.reload();return new Promise(()=>{})}
    bad=true;
  }
  if(!bad)return;
  try{localStorage.removeItem(KEY);localStorage.removeItem(KEY+'-code-verifier')}catch{}
  flag('slow',null);flag('expired','1');location.hash='#/me';location.reload();
  return new Promise(()=>{});
}

const clean=v=>String(v||'').replace(/\s+/g,' ').trim();
const fullName=v=>{const n=clean(v);return n.length<=60&&n.split(' ').filter(w=>w.length>1).length>=2?n:null};
const nameField=(value='')=>`<label>${L('الاسم الكامل','Full name')}<input name="name" required maxlength="60" autocomplete="name" value="${App.esc(value)}" placeholder="${L('الاسم الأول واسم العيلة','First and last name')}"></label>`;
const email=()=>`<label>${L('الإيميل','Email')}<input name="email" type="email" dir="ltr" required autocomplete="email"></label>`;
const secret=kind=>`<label>${L('كلمة السر','Password')}<span class="pw"><input name="password" type="password" dir="ltr" required minlength="8" autocomplete="${kind}"><button type="button" data-auth="eye" aria-pressed="false">${L('إظهار','Show')}</button></span></label>`;

function view(){
  const tab=(k,l)=>`<button type="button" data-auth="${k}" aria-pressed="${mode===k}">${l}</button>`;
  const expired=flag('expired');
  return`<div class="box auth">
  ${expired?`<p class="note" role="alert">${L('الجلسة القديمة انتهت. سجّل دخول تاني.','Your old session ended. Please sign in again.')}</p>`:''}
  <div class="tabs">${tab('in',L('تسجيل الدخول','Sign in'))}${tab('up',L('حساب جديد','New account'))}</div>
  <div class="social">${[['google','Google'],['facebook','Facebook']].map(([k,n])=>`<button type="button" class="btn ghost" data-auth="social" data-p="${k}">${L('المتابعة بحساب','Continue with')} ${n}</button>`).join('')}</div>
  <p class="or"><span>${L('أو بالإيميل','or with email')}</span></p>
  <form data-authform="in" ${mode==='in'?'':'hidden'}>${email()}${secret('current-password')}<button class="btn wide">${L('ادخل','Sign in')}</button></form>
  <form data-authform="up" ${mode==='up'?'':'hidden'}>${nameField()}${email()}${secret('new-password')}<p class="meta">${L('كلمة السر 8 حروف على الأقل.','At least 8 characters.')}</p><button class="btn wide">${L('اعمل الحساب','Create account')}</button></form></div>`;
}
function nameView(){
  const m=App.user?.user_metadata||{};
  return`<form class="box auth" data-authform="name"><h2>${L('اكتب اسمك الكامل','Enter your full name')}</h2><p class="meta">${L('خطوة واحدة قبل ما تكمل.','One step before you continue.')}</p>${nameField(m.display_name||m.full_name||m.name||'')}<button class="btn wide">${L('كمّل','Continue')}</button><button type="button" class="btn ghost wide" data-act="signout">${L('خروج','Sign out')}</button></form>`;
}
const badName=()=>App.say(L('اكتب الاسم الأول واسم العيلة.','Enter your first and last name.'));

async function social(provider){
  const r=await fetch(CONFIG.url+'/auth/v1/settings',{headers:{apikey:CONFIG.key}});
  if(!r.ok)throw new Error('settings');
  if(!(await r.json()).external?.[provider])return App.say(L('الدخول ده لسه متفعلش. استخدم الإيميل.','This sign-in is not switched on yet. Use email.'));
  const{error}=await App.sb.auth.signInWithOAuth({provider,options:{redirectTo:location.origin+location.pathname}});
  if(error)throw error;
}
const failed=()=>App.say(L('حصلت مشكلة. جرّب تاني.','Something went wrong. Try again.'));

document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-auth]');if(!b)return;
  const k=b.dataset.auth,box=b.closest('.auth');
  if(k==='eye'){const i=b.previousElementSibling,show=i.type==='password';i.type=show?'text':'password';b.setAttribute('aria-pressed',show);b.textContent=show?L('إخفاء','Hide'):L('إظهار','Show');return}
  if(k==='social'){b.disabled=true;try{await social(b.dataset.p)}catch{failed()}finally{b.disabled=false}return}
  const typed=box.querySelector(`[data-authform="${mode}"] [name=email]`).value;mode=k;
  box.querySelectorAll('.tabs button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.auth===k));
  box.querySelectorAll('form').forEach(f=>f.hidden=f.dataset.authform!==k);
  box.querySelector(`[data-authform="${k}"] [name=email]`).value=typed;
});
document.addEventListener('submit',async e=>{
  const f=e.target,kind=f.dataset.authform;if(!kind)return;
  e.preventDefault();
  const x=Object.fromEntries(new FormData(f)),b=f.querySelector('button.btn');
  const name=kind==='in'?null:fullName(x.name);
  if(kind!=='in'&&!name)return badName();
  b.disabled=true;
  try{
    if(kind==='name'){
      const{error}=await App.sb.from('profiles').upsert({id:App.user.id,display_name:name});
      if(error)throw error;
      App.named(name);return;
    }
    flag('expired',null);
    if(kind==='in'){
      const{error}=await App.sb.auth.signInWithPassword({email:x.email,password:x.password});
      if(error)App.say(error.code==='email_not_confirmed'?L('أكّد الإيميل من الرسالة اللي وصلتك الأول.','Confirm your email first.'):L('الإيميل أو كلمة السر غلط.','Wrong email or password.'));
      return;
    }
    const{data,error}=await App.sb.auth.signUp({email:x.email,password:x.password,options:{data:{display_name:name},emailRedirectTo:location.origin+location.pathname}});
    if(error)throw error;
    if(data.user?.identities?.length===0)return App.say(L('الإيميل ده متسجل قبل كده. ادخل من «تسجيل الدخول».','This email already has an account. Sign in instead.'));
    if(!data.session){f.reset();App.say(L('بعتنالك رسالة تأكيد على الإيميل.','Check your email to confirm the account.'))}
  }catch{failed()}
  finally{b.disabled=false}
});
return{guard,view,nameView,limit,fullName,label:()=>L('الاسم الكامل','Full name')};
})();
