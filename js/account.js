'use strict';
/* Header account button, its menu, and the signed-in user's notifications. */
window.Account=(()=>{
const $=s=>document.querySelector(s);
let owner=null,items=[],seen=new Set(),state='loading',seq=0;
const pending=new Set();
const t=(k,...a)=>App.t(k,...a);
const unread=()=>items.filter(n=>!seen.has(n.id)).length;
const badge=n=>n?`<span class="badge" aria-hidden="true">${n>99?'99+':n}</span>`:'';
// Writes only when the markup changes, so background refreshes never steal focus.
const put=(el,html)=>{if(!el||el._html===html)return false;el._html=html;el.innerHTML=html;return true};

const displayName=()=>{const m=App.user.user_metadata||{};return App.profile?.display_name?.trim()||m.display_name||m.full_name||m.name||App.user.email||''};
// Arabic initials get a dot between them, so two isolated letters never read as a word or a number.
const initials=n=>n.trim().split(/\s+/).slice(0,2).map(w=>[...w][0]||'').join(/[\u0600-\u06ff]/.test(n)?'.':'').toUpperCase()||'؟';
const photo=()=>{const m=App.user.user_metadata||{},u=m.avatar_url||m.picture||'';return /^https:\/\//i.test(u)?u:''};
const face=()=>`<span class="avatar" aria-hidden="true">${App.esc(initials(displayName()))}</span>`;
const picture=()=>photo()?`<img class="avatar" alt="" referrerpolicy="no-referrer" src="${App.esc(photo())}">`:face();
/* A team official is shown with the team: «إداري - <الفريق>». */
const roleName=r=>{const team=r.role==='manager'&&App.D?.team?.get(r.team_id)?.name_ar;return t('role_'+r.role)+(team?' - '+team:'')};
const roleNames=()=>[...new Set(App.roles.map(roleName))].join(t('sep'))||t('role_member');

function paintButton(){
  const el=$('#acct');if(!el)return;
  if(App.needName)return void put(el,'');
  if(!App.user)return void put(el,`<a class="iconbtn" href="#/me" aria-label="${t('signin')}">${App.icon('user')}</a>`);
  const n=unread(),label=n?`${t('me')}${t('sep')}${t('unreadCount',n)}`:t('me');
  const focused=document.activeElement?.id==='avbtn';
  if(put(el,`<button type="button" class="avbtn" id="avbtn" aria-haspopup="menu" aria-controls="menu" aria-label="${App.esc(label)}">${picture()}${badge(n)}</button>`)){
    const button=el.firstElementChild;button.setAttribute('aria-expanded',!$('#menu').hidden);if(focused)button.focus();
    const img=el.querySelector('img');if(img)img.onerror=()=>img.outerHTML=face();
  }
}
function paintMenu(){
  const menu=$('#menu');if(!App.user||App.needName){close();return void put(menu,'')}
  const n=unread(),item=(href,icon,label,extra='')=>`<a role="menuitem" tabindex="-1" href="${href}">${App.icon(icon)}<span class="grow">${label}</span>${extra}</a>`;
  const at=[...menu.querySelectorAll('[role=menuitem]')].indexOf(document.activeElement);
  if(put(menu,`<div class="who"><b>${App.esc(displayName())}</b><span class="meta" dir="ltr">${App.esc(App.user.email||'')}</span><span class="tag">${App.esc(roleNames())}</span></div>
  <div role="menu" aria-label="${t('me')}">${item('#/notifications','bell',t('notifs'),badge(n))}${item('#/settings','gear',t('settings'))}${App.staff?item('assistant.html','chat',t('assistant')):''}${item('#/help','news',t('help'))}<button type="button" role="menuitem" tabindex="-1" data-act="signout">${App.icon('back')}<span class="grow">${t('signout')}</span></button></div>`)&&at>=0)menu.querySelectorAll('[role=menuitem]')[at]?.focus();
}
function list(){
  if(state==='loading')return`<div class="box empty" role="status">${t('loading')}</div>`;
  if(state==='error')return`<div class="box empty" role="alert">${t('notifsFail')}<p><button type="button" class="btn" data-acc="retry">${t('retry')}</button></p></div>`;
  if(!items.length)return`<div class="box empty">${t('noNotifs')}</div>`;
  // The latest 30, plus any older one that is still unread, so the count can always be cleared.
  const rows=items.filter((n,i)=>i<30||!seen.has(n.id));
  return(unread()?`<div class="acts"><button type="button" class="btn ghost small" data-acc="all">${t('markAll')}</button></div>`:'')
  +`<div class="box">${rows.map(n=>{const fresh=!seen.has(n.id);return`<div class="row notif${fresh?' unread':''}"><span class="grow">${fresh?`<span class="sr">${t('unread')}: </span>`:''}<b>${App.esc(n.title)}</b><br><span class="meta">${App.esc(n.body)}</span></span>${fresh?`<button type="button" class="btn ghost small" data-acc="read" data-id="${App.esc(n.id)}">${t('markRead')}</button>`:''}</div>`}).join('')}</div>`;
}
function paint(){
  const id=App.user?.id||null;
  if(id!==owner){owner=id;seq++;items=[];seen=new Set();pending.clear();state='loading';if(id)refresh()}
  paintButton();paintMenu();put($('#notifs'),list());
  for(const el of document.querySelectorAll('[data-unread]')){el.textContent=unread();el.hidden=!unread()}
}

async function page(table,columns,order){
  let out=[];
  for(let i=0;;i+=1000){
    let q=App.sb.from(table).select(columns);
    for(const[c,asc]of order)q=q.order(c,{ascending:asc});
    const{data,error}=await q.range(i,i+999);if(error)throw error;
    out=out.concat(data);if(data.length<1000)return out;
  }
}
async function refresh(){
  if(!owner||owner!==App.user?.id)return;
  const mine=++seq;
  try{
    const[all,reads]=await Promise.all([
      page('notifications','id,title,body,created_at',[['created_at',false],['id',true]]),
      page('notification_reads','notification_id',[['notification_id',true]])]);
    if(mine!==seq)return; // a newer request, a mark-as-read or another user took over
    items=all;seen=new Set([...reads.map(r=>r.notification_id),...pending]);state='ready';
  }catch(e){
    if(mine!==seq)return;
    console.error(e);if(state!=='ready')state='error';
  }
  paint();
}
async function markRead(ids){
  const user=owner;
  ids=ids.filter(id=>!seen.has(id));if(!ids.length)return;
  seq++;ids.forEach(id=>{seen.add(id);pending.add(id)});paint();
  ($('#notifs [data-acc]')||$('#main')).focus();
  let error;
  try{({error}=await App.sb.from('notification_reads').upsert(ids.map(id=>({notification_id:id,user_id:user})),{onConflict:'notification_id,user_id',ignoreDuplicates:true}))}catch(e){error=e}
  if(user!==owner)return;
  seq++;ids.forEach(id=>{pending.delete(id);if(error)seen.delete(id)});
  if(error)App.say(t('fail'));
  paint();refresh();
}

const entries=()=>[...document.querySelectorAll('#menu [role=menuitem]')];
function toggle(on){
  $('#menu').hidden=!on;$('#avbtn')?.setAttribute('aria-expanded',on);
}
function open(){toggle(true);entries()[0]?.focus();refresh()}
function close(focus){
  if($('#menu').hidden)return;
  toggle(false);if(focus)$('#avbtn')?.focus();
}
document.addEventListener('click',e=>{
  if(e.target.closest('#avbtn'))return $('#menu').hidden?open():close(true);
  if(e.target.closest('#menu [role=menuitem]')||!e.target.closest('#menu'))close();
  const b=e.target.closest('[data-acc]');if(!b)return;
  if(b.dataset.acc==='read')markRead([b.dataset.id]);
  if(b.dataset.acc==='all')markRead(items.map(n=>n.id));
  if(b.dataset.acc==='retry'){state='loading';paint();refresh()}
});
document.addEventListener('keydown',e=>{
  if(e.target.id==='avbtn'&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();open();if(e.key==='ArrowUp')entries().at(-1)?.focus();return}
  if($('#menu').hidden)return;
  if(e.key==='Escape'){e.preventDefault();return close(true)}
  if(e.key==='Tab')return close(true); // focus returns to the button, then Tab moves on from there
  const all=entries(),i=all.indexOf(document.activeElement);
  if(e.key===' '&&all[i]?.tagName==='A'){e.preventDefault();return all[i].click()}
  const next={ArrowDown:i+1,ArrowUp:i<0?-1:i-1,Home:0,End:-1}[e.key];
  if(next!==undefined){e.preventDefault();all.at(next%all.length)?.focus()}
});
addEventListener('hashchange',()=>{close();refresh()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
setInterval(()=>{if(!document.hidden)refresh()},60000);
return{unread,paint,refresh,list};
})();
