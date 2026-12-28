'use strict';
(()=>{
const $=s=>document.querySelector(s);
const sb=window.supabase.createClient(CONFIG.url,CONFIG.key);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let timer;const say=t=>{$('#toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',6000)};
const ERR={no_keys:'المساعد لسه مش متفعّل: مفيش مفتاح مزوّد ذكاء اصطناعي متضاف في Supabase.',all_failed:'المزوّدين مردوش دلوقتي. جرّب تاني.',forbidden:'المساعد للإدارة بس.',unauthorized:'سجّل دخول من الموقع الأول.',already_decided:'الكارت ده اتقرر فيه قبل كده.',
  not_allowed_or_changed:'معندكش صلاحية، أو البيانات اتغيرت بعد الاقتراح.',duplicate_player:'اللاعب ده في القايمة أصلاً.',cannot_revert_notification:'الإشعار اتبعت خلاص ومينفعش يترجع.'};
const STATUS={applied:'اتنفذ',rejected:'اترفض',reverted:'اترجع فيه',failed:'فشل التنفيذ',confirmed:'بيتنفذ'};
async function call(body){
  const{data,error}=await sb.functions.invoke('assistant',{body});
  if(!error)return data;
  let code='';try{code=(await error.context.json()).error}catch{}
  throw new Error(ERR[code]||(code?'مقدرتش أنفذ: '+code:'مقدرناش نوصل للمساعد. اتأكد من النت.'));
}
const add=(html,cls)=>{const d=document.createElement('div');d.className='msg '+cls;d.innerHTML=html;$('#log').append(d);d.scrollIntoView({block:'end'});return d};
const message=(role,text)=>add(esc(text).replace(/\n/g,'<br>'),role);
function card(a){
  const d=add('','card box');
  const draw=()=>{d.innerHTML=`<p>${esc(a.summary).replace(/\n/g,'<br>')}</p>${a.status==='proposed'?`<button class="btn" data-do="confirm">أكّد</button> <button class="btn ghost" data-do="reject">لأ</button>`:`<span class="tag">${STATUS[a.status]||a.status}</span>${a.status==='applied'&&a.kind!=='notify'?' <button class="btn ghost small" data-do="revert">تراجع</button>':''}`}`};
  d.onclick=async e=>{
    const b=e.target.closest('[data-do]');if(!b)return;
    d.querySelectorAll('button').forEach(x=>x.disabled=true);
    try{a.status=(await call({mode:b.dataset.do,id:a.id})).status}catch(err){say(err.message);await load();return}
    draw();
  };
  draw();
}
async function load(){
  const h=await call({mode:'history'});
  $('#log').innerHTML='';
  if(!h.messages.length)add('أهلاً. اسألني عن الماتشات والترتيب والقوايم، أو اطلب تعديل وأنا أجهزلك كارت تأكده بنفسك.','assistant');
  h.messages.forEach(m=>message(m.role,m.content));
  h.actions.reverse().filter(a=>a.status==='proposed'||Date.now()-Date.parse(a.created_at)<864e5).forEach(card);
  const rows=[...h.memory.map(x=>['memory',x.id,x.content]),...h.lessons.map(x=>['lessons',x.id,x.lesson])];
  $('#memlist').innerHTML=rows.map(([t,id,text])=>`<div class="row"><span class="grow">${esc(text)}</span><button type="button" class="btn ghost small" data-forget="${t}" data-id="${id}">انسى</button></div>`).join('')||'<p class="meta">لسه مفيش حاجة.</p>';
}
async function send(){
  const text=$('#text').value.trim();if(!text||$('#send').disabled)return;
  $('#send').disabled=true;$('#text').value='';
  message('user',text);const wait=add('…','assistant');
  try{const r=await call({text});wait.remove();message('assistant',r.reply);r.proposals.forEach(card)}
  catch(err){wait.remove();say(err.message);$('#text').value=text}
  finally{$('#send').disabled=false}
}
$('#ask').onsubmit=e=>{e.preventDefault();send()};
$('#text').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}};
$('#memlist').onclick=async e=>{const b=e.target.closest('[data-forget]');if(!b)return;try{await call({mode:'forget',table:b.dataset.forget,id:b.dataset.id});b.closest('.row').remove()}catch(err){say(err.message)}};
$('#clear').onclick=async()=>{if(!confirm('تمسح المحادثة؟'))return;try{await call({mode:'clear'});await load()}catch(err){say(err.message)}};
const R=window.SpeechRecognition||window.webkitSpeechRecognition;
if(R){$('#mic').hidden=false;$('#mic').onclick=()=>{const r=new R();r.lang='ar-EG';r.onresult=e=>{$('#text').value=e.results[0][0].transcript;$('#text').focus()};r.onerror=()=>say('المتصفح مقدرش يسمع.');r.start();say('اتكلم دلوقتي')}}
(async()=>{
  const{data}=await sb.auth.getSession();
  if(!data.session){add('لازم تسجّل دخول من <a href="index.html#/me">حسابي</a> الأول.','assistant');$('#ask').hidden=true;$('#mem').hidden=true;return}
  try{await load()}catch(err){add(esc(err.message),'assistant')}
})();
})();
