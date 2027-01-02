'use strict';
/* Live match management: #/live (list) and #/live/<match>. Tap cards only. */
(()=>{
const{esc,say}=App,sb=App.sb;
const S={mine:new Set(),step:null,other:false,ops:null,opsFor:null,busy:false};
const D=()=>App.D,tn=id=>D().team.get(id)?.name_ar||'',pn=id=>D().player.get(id)?.full_name||'';
const admin=m=>!App.preview&&App.roles.some(r=>r.role==='owner'||(r.role==='organizer'&&r.competition_id===m.competition_id));
const can=m=>admin(m)||(!App.preview&&S.mine.has(m.id));
const NAME={goal:'هدف',penalty:'هدف من ضربة جزاء',own_goal:'هدف عكسي',yellow:'إنذار',red:'طرد'};
const isGoal=t=>['goal','penalty','own_goal'].includes(t);
const now=m=>m.live_paused_minute??Math.max(1,Math.floor((Date.now()-Date.parse(m.live_started_at))/6e4)+1);
const events=m=>D().events.get(m.id)||[];
const btn=(act,val,label,cls='')=>`<button type="button" class="lcard ${cls}" data-live="${act}" data-v="${val??''}">${label}</button>`;
const players=team=>D().squad_members.filter(s=>s.team_id===team).sort((a,b)=>(a.shirt_number??999)-(b.shirt_number??999));
const pick=(team,act,not)=>players(team).filter(s=>s.player_id!==not).map(s=>btn(act,s.player_id,`<b>${s.shirt_number??'-'}</b>${esc(pn(s.player_id))}`)).join('');

function wizard(m){
  const s=S.step,teams=[m.home_team_id,m.away_team_id],other=t=>teams.find(x=>x!==t);
  const head=(q,body)=>`<div class="box"><h2>${q}</h2><div class="lgrid">${body}</div><p class="acts">${s.id?btn('later','','كمّل بعدين','small'):btn('cancel','','إلغاء','small')}</p></div>`;
  if(!s.team)return head('أنهي فريق؟',teams.map(t=>btn('team',t,esc(tn(t)),'big')).join(''))+timing(m);
  if(s.at==='type')return head('نوع الهدف؟',['goal','penalty','own_goal'].map(t=>btn('type',t,t==='goal'?'عادي':NAME[t],'big')).join(''));
  if(s.at==='player')return head(s.type==='own_goal'?'مين سجل في مرماه؟':isGoal(s.type)?'مين المسجل؟':'أنهي لاعب؟',pick(s.type==='own_goal'?other(s.team):s.team,'player')+btn('player','','لاعب غير معروف'));
  if(s.at==='ask')return head('فيه أسيست؟',btn('ask','1','أيوه','big')+btn('ask','','لأ','big'));
  return head('مين صاحب الأسيست؟',pick(s.team,'assist',s.player));
}
const timing=m=>`${S.other&&m.live_half===2?`<div class="lgrid">${[1,2].map(h=>btn('half',h,h===1?'الشوط الأول':'الشوط التاني',(S.step.half||2)===h?'on':'')).join('')}</div>`:''}<div class="lgrid">${btn('now','','دلوقتي',S.other?'':'on')}${btn('other','','دقيقة تانية',S.other?'on':'')}</div>${S.other?`<label>الدقيقة<input id="lmin" type="number" min="0" max="200" inputmode="numeric" value="${S.step.minute}"></label>`:''}`;

function screen(m){
  const live=m.status==='live',paused=m.live_paused_minute!=null;
  let h=`<div class="box lscore"><span>${esc(tn(m.home_team_id))}</span><b dir="ltr">${m.away_score??0} - ${m.home_score??0}</b><span>${esc(tn(m.away_team_id))}</span><small>${live?(paused?'انتهى الشوط الأول':`الشوط ${m.live_half===2?'التاني':'الأول'}، الدقيقة ${now(m)}`):m.status==='finished'?'انتهى':'لسه ما بدأش'}</small></div>`;
  if(m.status==='scheduled'||m.status==='postponed')h+=btn('phase','start','ابدأ الماتش','red');
  if(live){
    h+=S.step?wizard(m):`<div class="lgrid">${['goal','yellow','red'].map(t=>btn('event',t,NAME[t],'big '+t)).join('')}</div><div class="lgrid">${paused?btn('phase','resume','ابدأ الشوط التاني'):m.live_half===2?btn('phase','finish','إنهاء الماتش'):btn('phase','half','إنهاء الشوط الأول')}</div>`;
    h+=`<h2>الأحداث</h2><div class="box">${[...events(m)].reverse().map(e=>`<div class="row"><b>${e.minute??'-'}′ <br><small>${e.half===2?'الشوط التاني':'الشوط الأول'}</small></b><span class="grow">${NAME[e.type]}، ${esc(tn(e.team_id))}<br>${esc(pn(e.player_id))||'<em>ناقص بيانات</em>'}${e.assist_player_id?`، أسيست ${esc(pn(e.assist_player_id))}`:''}</span>${btn('edit',e.id,'عدّل','small')}${btn('del',e.id,'امسح','small')}</div>`).join('')||'<p>لسه مفيش أحداث</p>'}</div>`;
  }
  if(admin(m))h+=`<h2>مين يدير الماتش</h2><div class="box">${(S.opsFor===m.id&&S.ops||[]).map(o=>`<div class="row"><span class="grow" dir="ltr">${esc(o.email)}<br>${esc(o.phone||'')}</span>${o.phone?`<a class="btn ghost" target="_blank" rel="noopener" href="${wa(m,o.phone)}">واتساب</a>`:''}${btn('unassign',o.user_id,'شيل','small')}</div>`).join('')}<label>إيميل الحساب<input id="lmail" type="email" dir="ltr"></label><label>رقم الواتساب (لو متسجل قبل كده سيبه فاضي)<input id="lphone" type="tel" inputmode="numeric" dir="ltr" maxlength="11"></label>${btn('assign','','عيّنه','small')}</div>`;
  return h;
}
const when=m=>m.kickoff_at?new Intl.DateTimeFormat('ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}).format(new Date(m.kickoff_at)):App.day(m)||'الميعاد لسه ما اتحددش';
const title=m=>`${tn(m.home_team_id)} × ${tn(m.away_team_id)}`;
const wa=(m,p)=>`https://wa.me/2${p}?text=${encodeURIComponent(`تم إسناد إدارة ماتش ليك\n${title(m)}\n${when(m)}${m.venue?'\n'+m.venue:''}\nسجّل دخولك وافتح اللينك:\n${location.origin}/#/live/${m.id}`)}`;
const row=x=>`<a class="row" href="#/live/${x.id}"><span class="grow">${esc(title(x))}</span><span class="meta">${x.status==='live'?'شغال دلوقتي':esc(when(x))}</span></a>`;
const open_=m=>m.status!=='finished'&&m.status!=='cancelled';
const me=App.views.me;
App.views.me=(...a)=>{const list=App.preview?[]:D().matches.filter(x=>S.mine.has(x.id)&&open_(x));return me(...a)+(list.length?`<h2>اللايف</h2><div class="box">${list.map(row).join('')}</div>`:'')};
/* Assignment notice: ignore = never again, later = after an hour. */
const key=id=>`live-ask:${App.user?.id}:${id}`;
const seen=id=>{try{const v=localStorage.getItem(key(id));return v==='x'||+v>Date.now()}catch{return false}};
const keep=(id,v)=>{try{localStorage.setItem(key(id),v)}catch{}};
function ask(){
  if(!D()||!App.user||App.preview||document.querySelector('#liveask'))return;
  const m=D().matches.find(x=>S.mine.has(x.id)&&open_(x)&&!seen(x.id));
  if(!m||location.hash==='#/live/'+m.id)return;
  const d=document.createElement('dialog');d.id='liveask';
  d.innerHTML=`<h2>تم إسناد إدارة مباراة ليك</h2><p><b>${esc(title(m))}</b><br>${esc(when(m))}</p><button class="btn livebtn" value="go">روح لصفحة اللايف</button><button class="btn ghost" value="later">ذكّرني بعدين</button><button class="btn ghost" value="skip">تجاهل</button>`;
  d.addEventListener('click',e=>{const v=e.target.value;if(!v)return;keep(m.id,v==='later'?Date.now()+36e5:'x');d.remove();if(v==='go')location.hash='#/live/'+m.id;else ask()});
  d.addEventListener('cancel',()=>{keep(m.id,Date.now()+36e5);d.remove()});
  document.body.append(d);d.showModal();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
App.views.live=id=>{
  const m=id&&D().matches.find(x=>x.id===id);
  if(m&&can(m)){if(admin(m)&&S.opsFor!==id){S.opsFor=id;S.ops=null;ops(id)}return screen(m)}
  const today=App.today(),list=D().matches.filter(x=>can(x)&&(x.status==='live'||(['scheduled','postponed'].includes(x.status)&&(App.day(x)===today||S.mine.has(x.id)||admin(x)))));
  list.sort((a,b)=>(b.status==='live')-(a.status==='live')||(App.day(a)||'9').localeCompare(App.day(b)||'9'));
  return`<h1>اللايف</h1><div class="box">${list.slice(0,20).map(row).join('')||'<p>مفيش ماتشات ليك دلوقتي</p>'}</div>`;
};
async function rpc(fn,args){const{data,error}=await sb.rpc(fn,args);if(error){say(error.code==='42501'?'معندكش صلاحية':error.message);throw error}return data}
async function ops(id,extra){S.ops=await rpc('live_operator',{p_match:id,...extra});App.render()}
const write=(m,e,del)=>rpc('live_event',{p_match:m.id,p_id:e.id||null,p_team:e.team,p_type:e.type,p_player:e.player||null,p_assist:e.assist||null,p_minute:e.minute,p_delete:!!del,p_half:e.half||null});
const fromRow=e=>({id:e.id,team:e.team_id,type:e.type,player:e.player_id,assist:e.assist_player_id,minute:e.minute,half:e.half});
async function tap(act,v,m){
  let s=S.step;
  if(act==='phase'){if(v==='finish'&&!confirm('تنهي الماتش؟'))return;await rpc('live_phase',{p_match:m.id,p_action:v});S.step=null;return App.reload()}
  if(act==='assign')return ops(m.id,{p_email:document.querySelector('#lmail').value,p_phone:document.querySelector('#lphone').value.trim()||null});
  if(act==='unassign')return ops(m.id,{p_remove:v});
  if(act==='event'){S.other=false;S.step={type:v,minute:now(m)};return}
  if(act==='cancel'||act==='later'){S.step=null;return}
  if(act==='half'){s.half=+v;return}
  if(act==='now'){S.other=false;s.half=null;s.minute=now(m);return}
  if(act==='other'){S.other=true;return}
  if(act==='edit'){const e=fromRow(events(m).find(x=>x.id===v));S.step={...e,player:null,assist:null,at:isGoal(e.type)?'type':'player'};return}
  if(act==='del'){if(!confirm('تمسح الحدث؟'))return;await write(m,fromRow(events(m).find(x=>x.id===v)),true);return App.reload()}
  if(act==='team'){
    s.team=v;
    if(!isGoal(s.type)){s.at='player';return}
    if(events(m).some(e=>isGoal(e.type)&&e.team_id===v&&e.half===(s.half||m.live_half)&&Math.abs((e.minute??-9)-s.minute)<1)&&!confirm('فيه هدف متسجل لنفس الفريق في نفس الدقيقة. تسجل تاني؟')){S.step=null;return}
    s.id=await write(m,s);s.at='type';say('الهدف اتسجل',1500);return App.reload();
  }
  if(act==='type'){s.type=v;s.assist=null;s.at='player';await write(m,s);return App.reload()}
  if(act==='player'){
    s.player=v||null;
    if(s.type==='yellow'&&v&&events(m).some(e=>e.type==='yellow'&&e.player_id===v&&e.id!==s.id)){if(!confirm('ده الإنذار التاني. يتسجل طرد؟')){S.step=null;return}s.type='red'}
    s.id=await write(m,s);
    if(s.type==='goal'&&v)s.at='ask';else S.step=null;
    return App.reload();
  }
  if(act==='ask'){if(v)s.at='assist';else S.step=null;return}
  if(act==='assist'){s.assist=v;await write(m,s);S.step=null;return App.reload()}
}
document.addEventListener('input',e=>{if(e.target.id==='lmin'&&S.step&&e.target.value!=='')S.step.minute=Math.min(200,Math.max(0,+e.target.value|0))});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-live]');if(!b||S.busy)return;
  const m=D().matches.find(x=>x.id===location.hash.split('/')[2]);if(!m)return;
  S.busy=true;b.disabled=true;
  try{await tap(b.dataset.live,b.dataset.v,m)}catch(x){console.warn(x)}
  finally{S.busy=false;b.disabled=false;App.render()}
});
let uid=null;
async function load(){
  const{data,error}=uid?await sb.from('match_operators').select('match_id').eq('user_id',uid):{data:[]};
  if(error)return;
  S.mine=new Set(data.map(r=>r.match_id));S.opsFor=null;
  (function wait(){if(!D()||(uid&&!App.user))return setTimeout(wait,500);if(!document.activeElement?.matches('input,textarea,select'))App.render();ask()})();
}
sb.auth.onAuthStateChange((e,s)=>{const id=s?.user?.id||null;if(id===uid)return;uid=id;document.querySelector('#liveask')?.remove();setTimeout(load,0)});
window.LiveOps={button:m=>can(m)&&m.status!=='finished'&&m.status!=='cancelled'?`<a class="btn livebtn" href="#/live/${m.id}">إدارة اللايف</a> `:''};
})();
