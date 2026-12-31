'use strict';
// Brand marks from Simple Icons (CC0).
const BRAND={google:['#4285F4','M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z'],facebook:['#0866FF','M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z']};
const brand=k=>`<svg class="brand" viewBox="0 0 24 24" aria-hidden="true" fill="${BRAND[k][0]}"><path d="${BRAND[k][1]}"/></svg>`;
/* Sign-in, sign-up, the mandatory full-name step and recovery from a broken saved session. */
window.Auth=(()=>{
const KEY='sb-'+new URL(CONFIG.url).hostname.split('.')[0]+'-auth-token';
const L=(ar,en)=>App.lang==='ar'?ar:en;
const flag=(k,v)=>{try{if(v===undefined)return sessionStorage.getItem(k);v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{return null}};
const limit=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),ms))]);
let mode='in';
const isNative=()=>!!(window.Capacitor?.isNativePlatform?.()||(window.Capacitor?.getPlatform&&window.Capacitor.getPlatform()!=='web'));
const authRedirect=()=>isNative()?'com.alexandriastars.league://':'https://www.alex-league.xyz';
window.Capacitor?.Plugins?.App?.addListener?.('appUrlOpen',async({url})=>{try{const u=new URL(url),h=new URLSearchParams(u.hash.slice(1)),code=u.searchParams.get('code');if(code)await App.sb.auth.exchangeCodeForSession(code);else if(h.get('access_token'))await App.sb.auth.setSession({access_token:h.get('access_token'),refresh_token:h.get('refresh_token')});location.hash='#/me';}catch{}});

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
  <div class="social">${[['google','Google'],['facebook','Facebook']].map(([k,n])=>`<button type="button" class="btn ghost" data-auth="social" data-p="${k}">${brand(k)}${L('المتابعة بحساب','Continue with')} ${n}</button>`).join('')}</div>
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
  const{error}=await App.sb.auth.signInWithOAuth({provider,options:{redirectTo:authRedirect()}});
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
    const{data,error}=await App.sb.auth.signUp({email:x.email,password:x.password,options:{data:{display_name:name},emailRedirectTo:authRedirect()}});
    if(error)throw error;
    if(data.user?.identities?.length===0)return App.say(L('الإيميل ده متسجل قبل كده. ادخل من «تسجيل الدخول».','This email already has an account. Sign in instead.'));
    if(!data.session){f.reset();App.say(L('بعتنالك رسالة تأكيد على الإيميل.','Check your email to confirm the account.'))}
  }catch{failed()}
  finally{b.disabled=false}
});
return{guard,view,nameView,limit,fullName,label:()=>L('الاسم الكامل','Full name')};
})();
