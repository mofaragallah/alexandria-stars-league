'use strict';
/* Admin panel. Every write goes straight to Supabase with the signed-in user's own permissions (RLS decides). */
(()=>{
const A=window.App,{sb,esc,icon,store}=A;
const L=(ar,en)=>A.lang==='ar'?ar:en;
const D=()=>A.D;
const POS=['حارس','دفاع','وسط','هجوم'];
const TYPES=()=>({goal:L('هدف','Goal'),penalty:L('ضربة جزاء','Penalty'),own_goal:L('هدف عكسي','Own goal'),yellow:L('إنذار','Yellow'),red:L('طرد','Red')});
const STATUS=()=>({draft:L('مسودة','Draft'),submitted:L('مستني المراجعة','Waiting review'),approved:L('معتمد','Approved'),rejected:L('مرفوض','Rejected')});
const ROLE=()=>({owner:L('المالك','Owner'),organizer:L('منظم بطولة','Organizer'),manager:L('إداري','Team official'),player:L('لاعب','Player')});
const norm=s=>String(s||'').replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).toLowerCase().replace(/\s+/g,' ').trim();
const owner=()=>A.roles.some(r=>r.role==='owner');
const compAdmin=c=>owner()||A.roles.some(r=>r.role==='organizer'&&r.competition_id===c);
const myTeams=()=>D().teams.filter(t=>compAdmin(t.competition_id)||A.roles.some(r=>r.role==='manager'&&r.team_id===t.id));
/* The teams this user is official of, this season's first. */
const officialTeams=()=>{const all=D().teams.filter(t=>A.roles.some(r=>r.role==='manager'&&r.team_id===t.id)),now=all.filter(t=>!t.archived&&!D().comp.get(t.competition_id)?.ended_at);return now.length?now:all};
function teamBoard(t){
  const c=D().comp.get(t.competition_id),r=rules(t.competition_id),sq=roster(t.id);
  const games=D().matches.filter(m=>m.home_team_id===t.id||m.away_team_id===t.id);
  const snap=D().standings_snapshots.find(s=>s.competition_id===t.competition_id&&s.active&&s.is_override);
  const rows=snap?snap.rows:computeStandings(A.tableTeams(t.competition_id),D().matches.filter(m=>m.competition_id===t.competition_id),D().match_events,r);
  const i=rows.findIndex(x=>x.team_id===t.id),me=rows[i]||{p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0};
  const day=m=>A.day(m)||'';
  const done=games.filter(m=>m.status==='finished').sort((a,b)=>day(b).localeCompare(day(a))).slice(0,5);
  const next=games.filter(m=>['live','scheduled','postponed'].includes(m.status)).sort((a,b)=>(day(a)||'9999').localeCompare(day(b)||'9999')).slice(0,5);
  const line=(m,done)=>{const home=m.home_team_id===t.id,f=home?m.home_score:m.away_score,g=home?m.away_score:m.home_score,other=tname(home?m.away_team_id:m.home_team_id);
    const res=!done||f==null?'':f>g?L('فوز','Won'):f<g?L('خسارة','Lost'):L('تعادل','Drew');
    return`<a class="row" href="#/match/${m.id}"><span class="grow"><b>${esc(other)}</b><br><span class="meta">${esc(A.fmtDay(A.day(m)))}${res?'، '+res:''}</span></span><b dir="ltr">${done&&f!=null?`${f} - ${g}`:A.t('st_'+m.status)}</b></a>`};
  const ids=new Set(games.map(m=>m.id)),stats=new Map(),add=(p,k)=>{if(!p)return;if(!stats.has(p))stats.set(p,{g:0,a:0,y:0,r:0});stats.get(p)[k]++};
  for(const e of D().match_events)if(ids.has(e.match_id)&&e.team_id===t.id){
    if(e.type==='goal'||e.type==='penalty'){add(e.player_id,'g');add(e.assist_player_id,'a')}
    if(e.type==='yellow')add(e.player_id,'y');if(e.type==='red')add(e.player_id,'r')}
  const players=[...stats].sort((a,b)=>b[1].g-a[1].g||b[1].a-a[1].a);
  const from=Math.max(0,Math.min(i-2,rows.length-5));
  const tile=(v,l)=>`<div class="box tile"><b dir="ltr">${v}</b><span>${l}</span></div>`;
  return{header:`<div class="box row">${A.tlogo(t.id)}<span class="grow"><b>${esc(t.name_ar)}</b><br><span class="meta">${esc(c?.name_ar||'')}</span></span><span class="tag">${L('إداري','Official')} - ${esc(t.name_ar)}</span></div>`,
  latest:`<h2>${L('آخر النتايج','Latest results')}</h2><div class="box">${done.map(m=>line(m,true)).join('')||`<p class="empty">${L('لسه مفيش نتايج','No results yet')}</p>`}</div>
  <h2>${L('الماتشات الجاية','Coming matches')}</h2><div class="box">${next.map(m=>line(m,false)).join('')||`<p class="empty">${L('مفيش ماتشات جاية','Nothing scheduled')}</p>`}</div>`,
  stats:`<div class="tiles">${tile(i<0?'-':i+1,L('المركز','Position'))}${tile(me.pts,L('النقاط','Points'))}${tile(me.p,L('لعب','Played'))}${tile(me.w,L('فوز','Won'))}${tile(me.d,L('تعادل','Drawn'))}${tile(me.l,L('خسارة','Lost'))}${tile(`${me.gf}:${me.ga}`,L('له وعليه','Goals'))}${tile(sq.length,L('لاعبين','Players'))}</div>
  <h2>${L('الترتيب','Table')}</h2><table class="tbl"><thead><tr><th>#</th><th class="name">${L('الفريق','Team')}</th><th>${L('لعب','P')}</th><th>${L('فرق','GD')}</th><th>${L('نقط','Pts')}</th></tr></thead><tbody>${rows.slice(from,from+5).map((x,n)=>{const own=x.team_id===t.id,v=own?'b':'span';return`<tr${own?' aria-current="true"':''}><td>${from+n+1}</td><td class="name"><${v}>${esc(tname(x.team_id))}</${v}></td><td>${x.p}</td><td dir="ltr">${x.gf-x.ga}</td><td><${v}>${x.pts}</${v}></td></tr>`}).join('')}</tbody></table>
  <h2>${L('الهدافين وإحصائيات اللاعبين','Scorers and player stats')}</h2>${players.length?`<table class="tbl"><thead><tr><th class="name">${L('اللاعب','Player')}</th><th>${L('أهداف','Goals')}</th><th>${L('صناعة','Assists')}</th><th>${L('إنذار','Yellow')}</th><th>${L('طرد','Red')}</th></tr></thead><tbody>${players.map(([p,s])=>`<tr><td class="name">${esc(pn(p))}</td><td><b>${s.g}</b></td><td>${s.a}</td><td>${s.y}</td><td>${s.r}</td></tr>`).join('')}</tbody></table>`:`<p class="box empty">${L('لسه مفيش أهداف أو كروت','No goals or cards yet')}</p>`}`,
  coach:`<h2>${L('الجهاز الفني','Coaching staff')}</h2><form class="box" data-af="teamstaff" data-id="${t.id}">${field(L('المدير الفني','Head coach'),'head',t.head_coach||'','maxlength="60"')}${field(L('المدرب المساعد','Assistant coach'),'assistant',t.assistant_coach||'','maxlength="60"')}<button class="btn">${L('احفظ','Save')}</button></form>`};
}
/* Section buttons for the team official; each one is a link so Back works. */
const tabs=(label,cur,items)=>`<nav class="seg" aria-label="${label}">${items.map(([k,href,text])=>`<a href="${href}"${k===cur?' aria-current="page"':''}>${text}</a>`).join('')}</nav>`;
const upcoming=t=>D().matches.filter(m=>(m.home_team_id===t||m.away_team_id===t)&&['live','scheduled','postponed'].includes(m.status))
  .sort((a,b)=>(A.day(a)||'9999').localeCompare(A.day(b)||'9999')).slice(0,5);
const staff=()=>A.roles.some(r=>r.role==='owner'||r.role==='organizer');
const tname=id=>D().team.get(id)?.name_ar||'';
const pn=id=>D().player.get(id)?.full_name||'';
const rules=c=>D().competition_rules.filter(r=>r.competition_id===c).sort((a,b)=>b.version-a.version)[0];
const roster=team=>D().squad_members.filter(s=>s.team_id===team).sort((a,b)=>(a.shirt_number??999)-(b.shirt_number??999)||pn(a.player_id).localeCompare(pn(b.player_id),'ar'));
const opt=(v,l,cur)=>`<option value="${esc(v)}" ${String(v)===String(cur??'')?'selected':''}>${esc(l)}</option>`;
const waitingRequests=()=>D().requests.filter(q=>q.status==='pending'&&compAdmin(q.competition_id));
const FIELDS=()=>({name:L('الاسم','Name'),shirt:L('رقم القميص','Shirt'),position:L('المركز','Position'),birth_year:L('سنة الميلاد','Birth year'),photo_url:L('الصورة','Photo')});
const KIND=()=>({add:L('إضافة لاعب','Add player'),edit:L('تعديل بيانات','Edit'),remove:L('شيل من القايمة','Remove')});
const QSTATUS=()=>({pending:L('مستني الموافقة','Waiting approval'),approved:L('اتقبل','Approved'),rejected:L('اترفض','Rejected')});
/* One request as text; a waiting edit shows old and new values side by side. */
function requestText(q){
  const p=D().player.get(q.player_id),s=D().squad_members.find(x=>x.player_id===q.player_id&&x.team_id===q.team_id),d=q.data;
  const old={name:p?.full_name,shirt:s?.shirt_number,position:s?.position,birth_year:p?.birth_year};
  const lines=q.kind==='remove'?[]:Object.entries(FIELDS()).filter(([k])=>k in d&&(q.kind==='edit'||(k!=='name'&&d[k]!=null))).map(([k,l])=>k==='photo_url'
    ?(/^https:\/\//.test(d[k]||'')?`<a href="${esc(d[k])}" target="_blank" rel="noopener">${L('شوف الصورة الجديدة','View new photo')}</a>`:l)
    :`${l}: ${q.kind==='edit'&&q.status==='pending'?esc(old[k]??'-')+' ← ':''}<b>${esc(d[k]??'-')}</b>`);
  return`<b>${KIND()[q.kind]}: ${esc(p?.full_name||d.player||d.name||'')}</b>${lines.length?`<br><span class="meta">${lines.join('<br>')}</span>`:''}`;
}
const tag=c=>(c.ended_at?L(' (خلص)',' (ended)'):'')+(c.archived?L(' (مخفية)',' (hidden)'):'');
const mainComp=()=>(D().competitions.find(c=>!c.archived&&!c.ended_at&&compAdmin(c.id))||D().competitions.find(c=>compAdmin(c.id)))?.id;
const opened=new Set();
const teamOpts=(list,cur,blank)=>(blank?opt('',blank,cur):'')+D().competitions.map(c=>{const l=list.filter(t=>t.competition_id===c.id&&(!t.archived||t.id===cur));return l.length?`<optgroup label="${esc(c.name_ar+tag(c))}">${l.map(t=>opt(t.id,t.name_ar,cur)).join('')}</optgroup>`:''}).join('');
const compOpts=(cur,blank,list=D().competitions)=>(blank?opt('',blank,cur):'')+list.map(c=>opt(c.id,c.name_ar+tag(c),cur)).join('');
const field=(label,name,val='',attrs='')=>`<label>${label}<input name="${name}" value="${esc(val)}" ${attrs}></label>`;
const btn=(a,v,label,cls='ghost')=>`<button type="button" class="btn ${cls}" data-a="${a}" data-v="${esc(v)}">${label}</button>`;
const head=(title,back='#/admin')=>`<div class="ahead"><a class="iconbtn" href="${back}" aria-label="${L('رجوع','Back')}">${icon('back','flip')}</a><h2>${title}</h2></div>`;

class Stop extends Error{}
function fail(error){
  if(!error)return;
  const m=error.message||'';
  throw new Stop(error.code==='23505'?L('موجود قبل كده (اسم أو رقم قميص متكرر).','Already exists (duplicate name or shirt number).')
    :error.code==='23503'?L('مينفعش: فيه بيانات مربوطة بيه.','Not possible: other records depend on it.')
    :error.code==='42501'||/row-level security|permission denied/i.test(m)?L('معندكش صلاحية للعملية دي.','You do not have permission for this.')
    :m);
}
const ok=async q=>{const r=await q;fail(r.error);return r.data};
/* Optimistic concurrency: the update only applies to the version that was on screen. */
async function save(table,row,patch){
  const data=await ok(sb.from(table).update(patch).eq('id',row.id).eq('version',row.version).select());
  if(!data.length){await A.reload();throw new Stop(L('حد تاني عدّل البيانات دي (أو معندكش صلاحية). حمّلنا الأحدث، راجعه وحاول تاني.','Someone else changed this (or you lack permission). The latest data is loaded; check it and retry.'))}
  return data[0];
}
async function upload(file,path){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Stop(L('اختار صورة JPG أو PNG.','Choose a JPG or PNG image.'));
  const img=await createImageBitmap(file),k=Math.min(1,900/Math.max(img.width,img.height)),c=document.createElement('canvas');
  c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.82));
  const name=`${path}-${Date.now()}.jpg`;
  await ok(sb.storage.from('media').upload(name,blob,{contentType:'image/jpeg'}));
  return sb.storage.from('media').getPublicUrl(name).data.publicUrl;
}
/* A player photo: the full picture first, then the chosen square that photo_url points to. */
async function uploadPhoto(input,path){
  let f;try{f=await Photo.files(input)}catch{throw new Stop(L('مقدرناش نقرا الصورة. اختارها تاني.','Could not read the photo. Choose it again.'))}
  const stem=`${path}-${Date.now()}`,put=(name,blob)=>ok(sb.storage.from('media').upload(name,blob,{contentType:'image/jpeg'}));
  await put(`${stem}-full.jpg`,f.full);await put(`${stem}-crop.jpg`,f.crop);
  return sb.storage.from('media').getPublicUrl(`${stem}-crop.jpg`).data.publicUrl;
}
/* PNG keeps a transparent background; 256px is plenty for a logo. */
async function uploadLogo(file,path){
  let img;try{img=await createImageBitmap(file)}catch{throw new Stop(L('الملف ده مش صورة مقروءة.','This file is not a readable image.'))}
  const k=Math.min(1,256/Math.max(img.width,img.height)),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,'image/png')),name=`${path}-${Date.now()}.png`;
  await ok(sb.storage.from('media').upload(name,blob,{contentType:'image/png'}));
  return sb.storage.from('media').getPublicUrl(name).data.publicUrl;
}
async function findOrAddPlayer(team,name){
  const comp=D().team.get(team).competition_id,n=norm(name);
  const inTeam=roster(team).find(s=>norm(pn(s.player_id))===n);
  if(inTeam)return inTeam.player_id;
  const other=D().squad_members.find(s=>s.competition_id===comp&&norm(pn(s.player_id))===n);
  if(other&&!confirm(L(`فيه لاعب بنفس الاسم في ${tname(other.team_id)}. تضيف لاعب جديد؟`,`A player with this name is in ${tname(other.team_id)}. Add a new player?`)))throw new Stop(L('متضافش.','Not added.'));
  const p=await ok(sb.from('players').insert({full_name:name.trim(),name_confirmed:true}).select().single());
  await ok(sb.from('squad_members').insert({competition_id:comp,team_id:team,player_id:p.id}));
  D().player.set(p.id,p);D().squad_members.push({competition_id:comp,team_id:team,player_id:p.id});
  return p.id;
}
/* Sends a change for approval; nothing in the squad changes until management accepts it. */
async function ask(team,kind,player,data){
  const r=await sb.rpc('request_squad_change',{p_team:team,p_kind:kind,p_player:player,p_data:data});
  const m=r.error?.message||'';
  if(/no change/.test(m))throw new Stop(L('مفيش حاجة اتغيرت.','Nothing changed.'));
  if(/squad is full/.test(m))throw new Stop(L('القايمة كاملة (ومعاها الإضافات المستنية الموافقة).','Squad is full, counting waiting additions.'));
  fail(r.error);
  await A.reload();A.render();A.say(L('اتبعت لإدارة المسابقة للموافقة','Sent to competition management for approval'),4000);
  return false;
}

/* ---------- free text / voice to event fields ---------- */
function parseEvent(text,m){
  const s=norm(text),out={};
  if(/عكسي|في مرماه/.test(s))out.type='own_goal';
  else if(/احمر|طرد/.test(s))out.type='red';
  else if(/اصفر|انذار|yellow/.test(s))out.type='yellow';
  else if(/جزاء|بنلتي|penalty/.test(s))out.type='penalty';
  else out.type='goal';
  const min=s.match(/(?:دقيقه|الدقيقه|minute|د)\s*(\d{1,3})/)||s.match(/(\d{1,3})/);
  if(min&&+min[1]<=200)out.minute=+min[1];
  const found=[];
  for(const team of[m.home_team_id,m.away_team_id])for(const r of roster(team)){
    const full=norm(pn(r.player_id)),parts=full.split(' ');
    for(const key of[full,parts.slice(0,2).join(' '),parts.at(-1),parts[0]]){
      const at=key.length>2?s.indexOf(key):-1;
      if(at>=0){found.push({id:r.player_id,team,at,len:key.length});break}
    }
  }
  const assistAt=s.search(/صناعه|اسيست|صنعه|assist|من باصه/);
  found.sort((a,b)=>b.len-a.len||a.at-b.at);
  const main=found.find(f=>assistAt<0||f.at<assistAt)||found[0];
  if(main){out.player=main.id;out.team=out.type==='own_goal'?(main.team===m.home_team_id?m.away_team_id:m.home_team_id):main.team}
  const helper=found.find(f=>f!==main&&f.id!==main?.id&&assistAt>=0&&f.at>assistAt);
  if(helper)out.assist=helper.id;
  if(!out.team){const t=[m.home_team_id,m.away_team_id].find(id=>s.includes(norm(tname(id))));if(t)out.team=t}
  return out;
}

/* ---------- pages ---------- */
const pages={
brand(){
  if(!owner())return denied();
  return head(L('لوجو الموقع','Site logo'))+`<form class="box" data-af="brand">${D().logo?`<img class="logo-now" alt="${L('اللوجو الحالي','Current logo')}" src="${esc(D().logo)}">`:`<p class="meta">${L('دلوقتي ظاهر اللوجو الأصلي (الكورة).','The default ball logo is showing.')}</p>`}
  <label>${L('صورة جديدة (PNG أو JPG أو WebP)','New image (PNG, JPG or WebP)')}<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" required></label>
  <button class="btn">${L('احفظ اللوجو','Save logo')}</button> ${D().logo?btn('logoreset','1',L('رجّع اللوجو الأصلي','Use default logo')):''}</form>`;
},
home(){
  // A team official's admin area is the team page itself.
  if(!staff()&&officialTeams().length)return pages.squads();
  const today=A.today(),late=D().matches.filter(m=>m.status==='scheduled'&&A.day(m)&&A.day(m)<today&&compAdmin(m.competition_id));
  const waiting=D().lineups.filter(l=>l.status==='submitted');
  const tiles=[['matches','cal',L('الماتشات','Matches'),staff()],['squads','user',L('القوايم والفرق','Squads & teams'),true],['lineups','table',L('التشكيلات','Lineups'),true],
    ['news','news',L('الأخبار','News'),staff()],['regs','plus',L('طلبات التسجيل','Registrations'),staff()],['standings','chart',L('الترتيب الرسمي','Official table'),staff()],
    ['requests','user',L('طلبات القوايم','Squad requests')+(waitingRequests().length?` (${waitingRequests().length})`:''),staff()],
    ['comps','star',L('البطولات والقواعد','Competitions'),staff()],['roles','user',L('الصلاحيات','Roles'),owner()],['broadcast','bell',L('إشعار عام','Broadcast'),owner()],['brand','star',L('لوجو الموقع','Site logo'),owner()],['push','bell',L('إشعارات الموبايل','Push notifications'),owner()]].filter(x=>x[3]);
  const todo=waitingRequests().length||waiting.length||late.length;
  return`${todo?`<h2>${L('محتاج منك','Waiting for you')}</h2>`:''}
  ${waitingRequests().length?`<div class="box"><a class="row" href="#/admin/requests"><span class="grow">${L('طلبات تعديل القوايم','Squad change requests')}</span><span class="tag">${waitingRequests().length}</span>${icon('next','flip')}</a></div>`:''}
  ${waiting.length?`<h2>${L('تشكيلات مستنية المراجعة','Lineups to review')}</h2><div class="box">${waiting.map(l=>`<a class="row" href="#/admin/lineup/${l.match_id}~${l.team_id}"><span class="grow">${esc(tname(l.team_id))}</span>${icon('next','flip')}</a>`).join('')}</div>`:''}
  ${late.length?`<h2>${L('ماتشات فات ميعادها من غير نتيجة','Past matches with no result')}</h2><div class="box">${late.map(matchRow).join('')}</div>`:''}
  <h2>${L('أدوات الإدارة','Admin tools')}</h2><div class="tiles"><a class="box tile" href="#/live">${icon('play')}<span>${L('اللايف','Live')}</span></a>${tiles.map(([k,i,l])=>`<a class="box tile" href="#/admin/${k}">${icon(i)}<span>${l}</span></a>`).join('')}<a class="box tile" href="assistant.html">${icon('chat')}<span>${L('المساعد الذكي','Smart assistant')}</span></a></div>
  <div class="box">${btn('preview','1',L('شوف الموقع كزائر','Preview as guest'))}</div>`;
},
matches(){
  const comp=store.get('acomp','')||mainComp();
  const list=D().matches.filter(m=>m.competition_id===comp);
  return head(L('الماتشات','Matches'))+`<label>${L('البطولة','Competition')}<select data-pick="acomp">${compOpts(comp)}</select></label>
  ${compAdmin(comp)?`<a class="btn" href="#/admin/match/new">${L('ماتش جديد','New match')}</a>`:''}<div class="box">${list.map(matchRow).join('')||`<p class="empty">${L('مفيش ماتشات','No matches')}</p>`}</div>`;
},
match(id){
  const isNew=id==='new',m=isNew?{competition_id:[store.get('acomp',''),mainComp()].find(i=>D().comp.get(i)&&!D().comp.get(i).ended_at),status:'scheduled',venue:''}:D().matches.find(x=>x.id===id);
  if(!m||!D().comp.has(m.competition_id)||!compAdmin(m.competition_id))return denied();
  const teams=D().teams.filter(t=>t.competition_id===m.competition_id);
  const time=m.kickoff_at&&m.time_confirmed?new Date(m.kickoff_at).toTimeString().slice(0,5):'';
  const venue=m.venue||(isNew?D().comp.get(m.competition_id).venue:'');
  const details=`<form class="box" data-af="match" data-id="${isNew?'':m.id}">
  ${isNew?`<label>${L('البطولة','Competition')}<select data-pick="acomp" name="competition_id">${compOpts(m.competition_id,null,D().competitions.filter(c=>compAdmin(c.id)&&!c.ended_at))}</select></label>`:''}
  <div class="two"><label>${L('صاحب الأرض','Home')}<select name="home_team_id" required>${teamOpts(teams,m.home_team_id,'-')}</select></label>
  <label>${L('الضيف','Away')}<select name="away_team_id" required>${teamOpts(teams,m.away_team_id,'-')}</select></label>
  ${field(L('التاريخ','Date'),'date',A.day(m)||'','type="date"')}${field(L('الساعة','Time'),'time',time,'type="time"')}
  ${isNew?'':field(L('أهداف صاحب الأرض','Home score'),'home_score',m.home_score??'','type="number" min="0" inputmode="numeric"')+field(L('أهداف الضيف','Away score'),'away_score',m.away_score??'','type="number" min="0" inputmode="numeric"')}</div>
  ${field(L('الملعب','Venue'),'venue',venue||'')}
  <details><summary>${L('روابط البث والملخص والتسجيل','Stream, highlights and recording links')}</summary>
  ${[['stream_url',L('البث','Stream')],['highlights_url',L('الملخص','Highlights')],['recording_url',L('التسجيل','Recording')],['facebook_url','Facebook']].map(([k,l])=>field(l,k,m[k]||'','type="url" dir="ltr" placeholder="https://"')).join('')}</details>
  <button class="btn">${L('احفظ','Save')}</button></form>`;
  if(isNew)return head(L('ماتش جديد','New match'),'#/admin/matches')+details;
  const s=m.status,acts=[s!=='live'&&s!=='finished'&&['live',L('ابدأ اللايف','Start live'),''],s!=='finished'&&['finished',L('أنهِ الماتش','Finish'),''],
    s==='finished'&&m.estimated&&['confirm',L('اعتمد النتيجة','Confirm result'),''],s==='scheduled'&&['postponed',L('أجّل','Postpone'),'ghost'],s!=='cancelled'&&s!=='finished'&&['cancelled',L('الغِ','Cancel'),'ghost'],
    s!=='scheduled'&&['scheduled',L('رجّعه «لم يبدأ»','Back to scheduled'),'ghost'],['delete',L('امسح','Delete'),'danger']].filter(Boolean);
  const ev=D().events.get(m.id)||[];
  return head(esc(tname(m.home_team_id))+' × '+esc(tname(m.away_team_id)),'#/admin/matches')+A.card(m,false)+
  `<div class="acts">${acts.map(([v,l,c])=>btn('status',v+'~'+m.id,l,c)).join('')}</div>
  <h2>${L('أحداث الماتش','Events')}</h2><div class="box">${ev.map(e=>`<div class="row"><b>${e.minute!=null?e.minute+'′':'-'}${m.status==='live'||m.live_half===2?`<br><small>${e.half===2?L('الشوط التاني','2nd half'):L('الشوط الأول','1st half')}</small>`:''}</b><span class="grow">${TYPES()[e.type]}: ${esc(pn(e.player_id)||'-')}<br><span class="meta">${esc(tname(e.team_id))}${e.assist_player_id?'، '+L('صناعة ','assist ')+esc(pn(e.assist_player_id)):''}</span></span>${btn('delevent',e.id,L('امسح','Delete'),'danger small')}</div>`).join('')||`<p class="empty">${L('مفيش أحداث','No events yet')}</p>`}</div>
  <form class="box" data-af="event" data-id="${m.id}">
  <label>${L('اكتب أو قول اللي حصل','Type or say what happened')}<input name="text" placeholder="${L('هدف حوده ميسي دقيقة 12 صناعة اللمبي','goal, player, minute 12')}"></label>
  <div class="acts">${window.SpeechRecognition||window.webkitSpeechRecognition?btn('voice',m.id,L('سجّل بصوتك','Voice')):''}${btn('analyse',m.id,L('حلّل الجملة','Fill fields'))}</div>
  <div class="two"><label>${L('النوع','Type')}<select name="type" data-ev="${m.id}">${Object.entries(TYPES()).flatMap(([k,v])=>k==='yellow'?[[k,v],['second_yellow',L('إنذار تاني','Second yellow')]]:[[k,v]]).map(([k,v])=>opt(k,v,'goal')).join('')}</select></label>
  <label>${L('الفريق المستفيد / صاحب الكارت','Credited team')}<select name="team" data-ev="${m.id}">${[m.home_team_id,m.away_team_id].map(t=>opt(t,tname(t),m.home_team_id)).join('')}</select></label>
  <label>${L('اللاعب','Player')}<select name="player">${playerOpts(m.home_team_id)}</select></label>
  <label>${L('أو اسم جديد','Or a new name')}<input name="newname" maxlength="60"></label>
  <label>${L('صناعة','Assist')}<select name="assist">${playerOpts(m.home_team_id)}</select></label>
  <label>${L('الشوط','Half')}<select name="half"><option value="1">${L('الأول','First')}</option><option value="2" ${m.live_half===2?'selected':''}>${L('التاني','Second')}</option></select></label>
   ${field(L('الدقيقة','Minute'),'minute',liveMinute(m),'type="number" min="0" max="200" inputmode="numeric"')}</div>
  <button class="btn">${L('ضيف الحدث','Add event')}</button></form>
  <h2>${L('التشكيل','Lineups')}</h2><div class="box">${[m.home_team_id,m.away_team_id].map(t=>`<a class="row" href="#/admin/lineup/${m.id}~${t}"><span class="grow">${esc(tname(t))}</span><span class="meta">${STATUS()[D().lineups.find(l=>l.match_id===m.id&&l.team_id===t)?.status]||L('مفيش','None')}</span></a>`).join('')}</div>`+details;
},
squads(key){
  let[team,sec='results',sub='latest']=String(key||'').split('~');
  const teams=myTeams(),mine=officialTeams();
  // A team official lands straight on the team, with no picker when there is only one.
  if(!team&&!staff()&&mine.length)team=mine[0].id;
  const t=teams.find(x=>x.id===team),official=t&&mine.includes(t);
  const hub=!staff()&&mine.length>0;
  let h=(hub?`<h2>${L('صفحة إداري الفريق','Team official')}</h2>`:head(L('القوايم والفرق','Squads & teams')))+(!staff()&&mine.length===1?'':`<label>${L('الفريق','Team')}<select data-go="#/admin/squads/">${teamOpts(teams,team,L('اختار فريق','Pick a team'))}</select></label>`);
  if(!t){
    const comps=D().competitions.filter(c=>compAdmin(c.id)&&!c.ended_at);
    return h+(comps.length?`<form class="box" data-af="team"><label>${L('فريق جديد','New team')}<input name="name_ar" required maxlength="60"></label><label>${L('البطولة','Competition')}<select name="competition_id">${compOpts(null,null,comps)}</select></label><button class="btn">${L('ضيف الفريق','Add team')}</button></form>`:'');
  }
  const r=rules(t.competition_id),sq=roster(t.id);
  if(official){
    const board=teamBoard(t),to=(a,b)=>`#/admin/squads/${t.id}~${a}${b?'~'+b:''}`;
    const held=D().requests.filter(q=>q.team_id===t.id&&q.status==='pending').length;
    h+=board.header+tabs(L('أقسام الفريق','Team sections'),sec,[['results',to('results'),L('النتايج والإحصائيات','Results & stats')],['squad',to('squad'),L('القوايم','Squad')+(held?` (${held})`:'')],['attend',to('attend'),L('تأكيد الحضور','Attendance')]]);
    const more=hub?`<p class="acts"><a class="btn ghost" href="#/admin/lineups">${L('التشكيلات','Lineups')}</a><a class="btn ghost" href="assistant.html">${L('المساعد الذكي','Smart assistant')}</a>${btn('preview','1',L('شوف الموقع كزائر','Preview as guest'))}</p>`:'';
    if(sec==='results')return h+tabs(L('النتايج والإحصائيات','Results and stats'),sub,[['latest',to('results','latest'),L('النتايج','Results')],['stats',to('results','stats'),L('الإحصائيات','Statistics')]])+board[sub==='stats'?'stats':'latest']+more;
    if(sec==='attend'){
      const ids=upcoming(t.id).map(m=>m.id);
      return h+(ids.length?`<div id="rsvp" data-team="${t.id}" data-matches="${ids.join(',')}"></div>`:`<p class="box empty">${L('مفيش ماتشات جاية','Nothing scheduled')}</p>`)+more;
    }
    h+=board.coach;
  }
  if(compAdmin(t.competition_id))h+=`<form class="box" data-af="teamlogo" data-id="${t.id}">${t.logo_url?`<img class="logo-now" alt="${L('لوجو الفريق','Team logo')}" src="${esc(t.logo_url)}">`:`<p class="meta">${L('الفريق ملوش لوجو.','No logo yet.')}</p>`}
  <label>${L('لوجو الفريق (PNG أو JPG أو WebP)','Team logo (PNG, JPG or WebP)')}<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" required></label>
  <button class="btn">${L('احفظ اللوجو','Save logo')}</button> ${t.logo_url?btn('dellogo',t.id,L('شيل اللوجو','Remove logo')):''}</form>`;
  const direct=compAdmin(t.competition_id),view=store.get('squadview','list');
  const mineQ=direct?[]:D().requests.filter(q=>q.team_id===t.id),pend=mineQ.filter(q=>q.status==='pending'),rejected=mineQ.filter(q=>q.status==='rejected').slice(0,3);
  const toggle=(v,l)=>`<button type="button" data-a="squadview" data-v="${v}" aria-pressed="${view===v}">${l}</button>`;
  h+=`<p class="meta">${L(`${sq.length} لاعب. المسموح من ${r.squad_min} لـ ${r.squad_max}.`,`${sq.length} players. Allowed ${r.squad_min} to ${r.squad_max}.`)}</p>
  ${direct?'':`<p class="box meta">${L('أي إضافة أو تعديل أو مسح بيتبعت لإدارة المسابقة، ومش بيظهر غير بعد الموافقة.','Every change goes to competition management and appears only after approval.')}</p>`}
  ${pend.length||rejected.length?`<div class="box">${pend.map(q=>`<div class="row"><span class="grow">${requestText(q)}<br><span class="tag">${QSTATUS().pending}</span></span>${btn('squadcancel',q.id,L('الغِ الطلب','Cancel'),'ghost small')}</div>`).join('')}${rejected.map(q=>`<div class="row"><span class="grow">${requestText(q)}<br><span class="meta">${L('اترفض: ','Rejected: ')}${esc(q.note||'')}</span></span></div>`).join('')}</div>`:''}
  <form class="box" data-af="addplayer" data-id="${t.id}"><label>${L('لاعب جديد','New player')}<input name="name" required minlength="2" maxlength="60"></label><button class="btn">${direct?L('ضيف','Add'):L('ابعت للموافقة','Send for approval')}</button></form>
  <div class="seg" role="group" aria-label="${L('طريقة العرض','View')}">${toggle('list',L('قايمة','List'))}${toggle('grid',L('شبكة','Grid'))}</div>
  <div class="box${view==='grid'?' sqgrid':''}">${sq.map(s=>{const p=D().player.get(s.player_id),waiting=pend.find(q=>q.player_id===p.id),waits=!!waiting;
    // The form shows what is already waiting, so a second edit does not drop the first.
    const v={full_name:p.full_name,shirt:s.shirt_number,position:s.position,birth_year:p.birth_year};
    if(waiting?.kind==='edit')for(const[k,x]of Object.entries(waiting.data))v[k==='name'?'full_name':k]=x;
    const img=/^https:\/\//.test(p.photo_url||'')?`<img class="avatar" loading="lazy" alt="" src="${esc(p.photo_url)}">`:`<span class="avatar" aria-hidden="true">${esc((p.full_name||'؟')[0])}</span>`;
    return`<details class="prow"><summary>${view==='grid'?img:''}${s.shirt_number?`<b dir="ltr">${s.shirt_number}</b> `:''}<span class="pname">${esc(p.full_name)}</span> <span class="meta">${esc(s.position||'')}</span>${waits?` <span class="tag">${QSTATUS().pending}</span>`:''}</summary>
    <form data-af="player" data-id="${p.id}" data-team="${t.id}">${field(L('الاسم','Name'),'full_name',v.full_name,'required maxlength="60"')}
    <div class="two">${field(L('رقم القميص','Shirt'),'shirt',v.shirt??'','type="number" min="1" max="99"')}<label>${L('المركز','Position')}<select name="position">${opt('','-',v.position)}${POS.map(x=>opt(x,x,v.position)).join('')}</select></label>
    ${field(L('سنة الميلاد','Birth year'),'birth_year',v.birth_year??'','type="number" min="1940" max="2025"')}<label>${L('صورة','Photo')}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label></div>
    <button class="btn">${direct?L('احفظ','Save'):L('ابعت للموافقة','Send for approval')}</button> ${btn('unsquad',p.id+'~'+t.id,L('شيله من القايمة','Remove'),'danger')}</form></details>`}).join('')||`<p class="empty">${L('القايمة فاضية','Empty squad')}</p>`}</div>`;
  if(compAdmin(t.competition_id))h+=`<form class="box" data-af="team" data-id="${t.id}">${field(L('اسم الفريق','Team name'),'name_ar',t.name_ar,'required maxlength="60"')}${field(L('الاسم بالإنجليزي','English name'),'name_en',t.name_en||'','maxlength="60" dir="ltr"')}<button class="btn ghost">${L('احفظ اسم الفريق','Save team')}</button> ${t.archived?btn('restoreteam',t.id,L('رجّع الفريق','Restore team')):btn('delteam',t.id,L('احذف الفريق','Delete team'),'danger')}</form>`;
  return h;
},
requests(){
  if(!staff())return denied();
  const wait=waitingRequests().slice().reverse(),done=D().requests.filter(q=>q.status!=='pending'&&compAdmin(q.competition_id)).slice(0,20);
  const who=q=>`<span class="meta">${esc(tname(q.team_id))}، ${esc(A.fmtDay(q.created_at.slice(0,10)))}</span><br>`;
  return head(L('طلبات تعديل القوايم','Squad change requests'))+`<div class="box">${wait.map(q=>`<div class="row col"><span>${who(q)}${requestText(q)}</span><span class="acts">${btn('squadreview','1~'+q.id,L('وافق','Approve'),'')}${btn('squadreview','0~'+q.id,L('ارفض','Reject'),'danger')}</span></div>`).join('')||`<p class="empty">${L('مفيش طلبات مستنية','Nothing waiting')}</p>`}</div>
  ${done.length?`<h2>${L('آخر القرارات','Recent decisions')}</h2><div class="box">${done.map(q=>`<div class="row"><span class="grow">${who(q)}${requestText(q)}${q.note?`<br><span class="meta">${esc(q.note)}</span>`:''}</span><span class="tag">${QSTATUS()[q.status]}</span></div>`).join('')}</div>`:''}`;
},
attendance(key){
  const[mid,team]=String(key).split('~'),m=D().matches.find(x=>x.id===mid);
  if(!m||![m.home_team_id,m.away_team_id].includes(team)||!myTeams().some(t=>t.id===team))return denied();
  return head(L('تأكيد الحضور','Attendance'),`#/admin/squads/${team}~attend`)+`<div id="rsvp"></div><p class="acts"><a class="btn ghost" href="#/admin/lineup/${mid}~${team}">${L('التشكيل','Lineup')}</a>${compAdmin(m.competition_id)?`<a class="btn ghost" href="#/admin/match/${mid}">${L('إدارة الماتش','Manage match')}</a>`:''}</p>`;
},
lineups(){
  const mine=new Set(myTeams().map(t=>t.id)),rows=[];
  for(const m of D().matches.filter(x=>x.status==='scheduled'||x.status==='live').reverse())for(const t of[m.home_team_id,m.away_team_id])if(mine.has(t)){
    const l=D().lineups.find(x=>x.match_id===m.id&&x.team_id===t);
    rows.push(`<a class="row" href="#/admin/lineup/${m.id}~${t}"><span class="grow"><b>${esc(tname(t))}</b><br><span class="meta">${esc(tname(m.home_team_id))} × ${esc(tname(m.away_team_id))}، ${esc(A.fmtDay(A.day(m)))}</span></span><span class="meta">${STATUS()[l?.status]||L('مفيش','None')}</span></a>`);
  }
  return head(L('التشكيلات','Lineups'))+`<div class="box">${rows.join('')||`<p class="empty">${L('مفيش ماتشات جاية','No upcoming matches')}</p>`}</div>`;
},
lineup(key){
  const[mid,team]=String(key).split('~'),m=D().matches.find(x=>x.id===mid);
  if(!m||!myTeams().some(t=>t.id===team))return denied();
  const r=rules(m.competition_id),l=D().lineups.find(x=>x.match_id===mid&&x.team_id===team),admin=compAdmin(m.competition_id);
  const picked=new Map(D().lineup_players.filter(p=>p.lineup_id===l?.id).map(p=>[p.player_id,p.is_starter?'s':'b']));
  const locked=m.kickoff_at&&Date.now()>=Date.parse(m.kickoff_at)-r.lineup_lock_minutes*6e4,status=l?.status||'draft';
  const editable=(!locked||owner())&&(admin||status==='draft'||status==='rejected');
  return head(L('تشكيل ','Lineup: ')+esc(tname(team)),'#/admin/lineups')+
  `<p class="meta">${esc(tname(m.home_team_id))} × ${esc(tname(m.away_team_id))}، ${esc(A.fmtDay(A.day(m)))}. ${L(`المطلوب ${r.starters} أساسيين وأقصى ${r.max_subs} احتياطي.`,`${r.starters} starters, up to ${r.max_subs} subs.`)} ${L('الحالة: ','Status: ')}<b>${STATUS()[status]}</b></p>
  ${l?.review_note?`<p class="box">${L('ملاحظة المراجع: ','Reviewer note: ')}${esc(l.review_note)}</p>`:''}
  ${locked?`<p class="box">${owner()?L('التشكيل مقفول. بتعدّل بصلاحية المالك وكل تعديل بيتسجل.','Locked. Owner edit, fully logged.'):L('التشكيل اتقفل قبل الماتش.','Lineup is locked before kickoff.')}</p>`:''}
  <form class="box" data-af="lineup" data-id="${mid}~${team}">
  <div class="acts">${editable?btn('copylast',mid+'~'+team,L('انسخ آخر تشكيل','Copy last lineup')):''}</div>
  ${roster(team).map(s=>`<label class="pick"><span><b dir="ltr">${s.shirt_number??''}</b> ${esc(pn(s.player_id))} <em data-ban="${s.player_id}"></em></span><select name="p:${s.player_id}" ${editable?'':'disabled'}>${opt('','-',picked.get(s.player_id))}${opt('s',L('أساسي','Starter'),picked.get(s.player_id))}${opt('b',L('احتياطي','Sub'),picked.get(s.player_id))}</select></label>`).join('')||`<p class="empty">${L('القايمة فاضية. ضيف لعيبة الأول.','Squad is empty. Add players first.')}</p>`}
  <div class="two"><label>${L('الكابتن','Captain')}<select name="captain" ${editable?'':'disabled'}>${opt('','-',l?.captain_id)}${roster(team).map(s=>opt(s.player_id,pn(s.player_id),l?.captain_id)).join('')}</select></label>
  ${field(L('الخطة','Formation'),'formation',l?.formation||'',`dir="ltr" placeholder="4-3-3" maxlength="20" ${editable?'':'disabled'}`)}</div>
  ${editable?`<button class="btn ghost" value="draft">${L('احفظ مسودة','Save draft')}</button> ${admin?`<button class="btn" value="publish">${L('انشر للجمهور','Publish')}</button>`:`<button class="btn" value="submit">${L('ابعت للمراجعة','Submit')}</button>`}`:''}</form>
  ${admin&&l&&status==='submitted'?`<div class="box"><label>${L('ملاحظة','Note')}<input id="note" maxlength="200"></label>${btn('review','approved~'+l.id,L('اعتمد','Approve'),'')} ${btn('review','rejected~'+l.id,L('ارفض','Reject'),'danger')}</div>`:''}`;
},
news(id){
  const n=id&&id!=='new'?D().news.find(x=>x.id===id):null;
  const comps=D().competitions.filter(c=>compAdmin(c.id));
  if(!id)return head(L('الأخبار','News'))+`<a class="btn" href="#/admin/news/new">${L('خبر جديد','New post')}</a><div class="box">${D().news.map(x=>`<a class="row" href="#/admin/news/${x.id}"><span class="grow">${esc(x.title)}</span><span class="meta">${x.published?L('منشور','Published'):L('مسودة','Draft')}</span></a>`).join('')||`<p class="empty">${L('مفيش أخبار','No posts')}</p>`}</div>`;
  return head(n?L('تعديل خبر','Edit post'):L('خبر جديد','New post'),'#/admin/news')+`<form class="box" data-af="news" data-id="${n?.id||''}">
  ${field(L('العنوان','Title'),'title',n?.title||'','required maxlength="140"')}<label>${L('النص','Body')}<textarea name="body" rows="6" maxlength="4000">${esc(n?.body||'')}</textarea></label>
  <label>${L('البطولة','Competition')}<select name="competition_id">${compOpts(n?.competition_id,owner()?L('عام','General'):null,comps)}</select></label>
  <label>${L('فريق مرتبط','Related team')}<select name="team_id">${teamOpts(D().teams,n?.team_id,'-')}</select></label>
  <label>${L('ماتش مرتبط','Related match')}<select name="match_id">${opt('','-',n?.match_id)}${D().matches.slice(0,60).map(m=>opt(m.id,tname(m.home_team_id)+' × '+tname(m.away_team_id),n?.match_id)).join('')}</select></label>
  <label>${L('صورة','Image')}<input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>
  ${field('Facebook','facebook_url',n?.facebook_url||'','type="url" dir="ltr"')}
  <label class="check"><input type="checkbox" name="pinned" ${n?.pinned?'checked':''}> ${L('مثبّت فوق','Pinned')}</label>
  <label class="check"><input type="checkbox" name="published" ${n?.published?'checked':''}> ${L('منشور للجمهور','Published')}</label>
  <button class="btn">${L('احفظ','Save')}</button> ${n?btn('delnews',n.id,L('امسح','Delete'),'danger'):''}</form>`;
},
regs(){return head(L('طلبات التسجيل','Registrations'))+'<div data-load="regs" class="box">…</div>'},
roles(){
  if(!owner())return denied();
  return head(L('الصلاحيات','Roles'))+`<label>${L('بحث بالاسم أو الإيميل','Search by name or email')}<input type="search" data-usearch autocomplete="off"></label><div data-load="roles" class="box">…</div>`;
},
comps(){
  const list=D().competitions.filter(c=>compAdmin(c.id));
  const num=(l,k,v)=>field(l,k,v??'','type="number" min="0" inputmode="numeric"');
  return head(L('البطولات والقواعد','Competitions and rules'))+list.map(c=>{const r=rules(c.id)||{},pick=D().featured_picks.find(f=>f.competition_id===c.id)?.player_id,ids=D().squad_members.filter(s=>s.competition_id===c.id);
  const teams=D().teams.filter(t=>t.competition_id===c.id).sort((a,b)=>a.archived-b.archived||a.name_ar.localeCompare(b.name_ar,'ar'));
  const chip=(on,l)=>`<span class="chip${on?' on':''}">${l}</span>`;
  return`<details class="box comp" data-comp="${c.id}" ${opened.has(c.id)?'open':''}><summary><b>${esc(c.name_ar)}</b> ${chip(!c.archived,c.archived?L('مخفية','Hidden'):L('ظاهرة','Visible'))}${c.ended_at?chip(false,L('الموسم خلص','Season ended')):''}</summary>
  ${owner()?`<button type="button" class="switch" role="switch" aria-checked="${!c.archived}" data-a="visible" data-v="${c.id}"><i></i>${L('ظاهرة للجمهور','Visible to the public')}</button>`:''}
  <h2>${L('الفرق','Teams')} (${teams.filter(t=>!t.archived).length})</h2>
  <div>${teams.map(t=>`<div class="row teamrow">${A.tlogo(t.id)}<a class="grow" href="#/admin/squads/${t.id}">${esc(t.name_ar)}${t.archived?` <span class="meta">${L('(محذوف، ماتشاته محفوظة)','(removed, matches kept)')}</span>`:''}</a>${t.archived?btn('restoreteam',t.id,L('رجّعه','Restore'),'ghost small'):btn('delteam',t.id,L('احذف','Delete'),'danger small')}</div>`).join('')||`<p class="empty">${L('مفيش فرق لسه','No teams yet')}</p>`}</div>
  ${c.ended_at?'':`<form data-af="team"><input type="hidden" name="competition_id" value="${c.id}">${field(L('فريق جديد','New team'),'name_ar','','required maxlength="60"')}<button class="btn">${L('ضيف الفريق','Add team')}</button></form>`}
  <h2>${L('الإعدادات','Settings')}</h2>
  <label>${L('اختيار المدير','Manager’s pick')}<select data-feature="${c.id}">${opt('','-',pick)}${ids.map(s=>opt(s.player_id,pn(s.player_id)+' - '+tname(s.team_id),pick)).join('')}</select></label>
  ${owner()?`<form data-af="comp" data-id="${c.id}">${field(L('الاسم','Name'),'name_ar',c.name_ar,'required')}${field(L('بالإنجليزي','English'),'name_en',c.name_en,'required dir="ltr"')}${field(L('الملعب','Venue'),'venue',c.venue||'')}
  <button class="btn ghost">${L('احفظ البطولة','Save')}</button> ${btn('delcomp',c.id,L('امسح','Delete'),'danger')}</form>
  <form data-af="rules" data-id="${c.id}"><h2>${L('القواعد','Rules')} (${L('نسخة','version')} ${r.version||0})</h2><div class="two">
  ${num(L('أقل قايمة','Squad min'),'squad_min',r.squad_min)}${num(L('أقصى قايمة','Squad max'),'squad_max',r.squad_max)}${num(L('أقل سن','Min age'),'min_age',r.min_age)}${num(L('فئة تحت سن','Youth under'),'youth_under',r.youth_under)}
  ${num(L('أقصاهم بالقايمة','Youth in squad'),'youth_max_squad',r.youth_max_squad)}${num(L('أقصاهم أساسيين','Youth starters'),'youth_max_starters',r.youth_max_starters)}${num(L('نقط الفوز','Win points'),'points_win',r.points_win)}${num(L('نقط التعادل','Draw points'),'points_draw',r.points_draw)}
  ${num(L('إنذارات الإيقاف','Yellows per ban'),'yellows_per_ban',r.yellows_per_ban)}${num(L('ماتشات إيقاف الإنذارات','Yellow ban'),'yellow_ban_matches',r.yellow_ban_matches)}${num(L('ماتشات إيقاف الطرد','Red ban'),'red_ban_matches',r.red_ban_matches)}${num(L('قفل التشكيل (دقيقة)','Lock minutes'),'lineup_lock_minutes',r.lineup_lock_minutes)}
  ${num(L('الأساسيين','Starters'),'starters',r.starters)}${num(L('أقصى تغييرات','Max subs'),'max_subs',r.max_subs)}</div>
  ${field(L('ترتيب كسر التعادل','Tiebreakers'),'tiebreakers',(r.tiebreakers||[]).join(','),'dir="ltr"')}
  <label class="check"><input type="checkbox" name="registration_open" ${r.registration_open?'checked':''}> ${L('التسجيل مفتوح','Registration open')}</label><button class="btn">${L('احفظ نسخة جديدة من القواعد','Save new rules version')}</button></form>`:`<p class="meta">${L('القواعد بيعدّلها المالك بس.','Only the owner edits rules.')}</p>`}${owner()?`<h2>${L('الموسم','Season')}</h2>
  ${c.ended_at?btn('reopen',c.id,L('رجّع الموسم مفتوح','Reopen season')):btn('endseason',c.id,L('أنهي الموسم','End season'),'danger')}
  <details><summary>${L('ابدأ موسم جديد','Start a new season')}</summary><form data-af="newseason" data-id="${c.id}">
  <p class="meta">${L('بينهي الموسم ده ويفتح موسم جديد مخفي، تظهره لما تجهزه.','Ends this season and opens a new hidden one; show it when ready.')}</p>
  ${field(L('اسم الموسم الجديد','New season name'),'name_ar',c.name_ar,'required')}${field(L('بالإنجليزي','English name'),'name_en',c.name_en,'required dir="ltr"')}
  <label class="check"><input type="checkbox" name="teams" checked> ${L('انقل الفرق ولوجوهاتها','Copy teams and logos')}</label>
  <label class="check"><input type="checkbox" name="squads" checked> ${L('انقل قوايم اللاعبين','Copy squads')}</label>
  <button class="btn">${L('ابدأ الموسم الجديد','Start season')}</button></form></details>`:''}</details>`}).join('')
  +(owner()?`<form class="box" data-af="newcomp">${field(L('بطولة جديدة','New competition'),'name_ar','','required')}${field(L('بالإنجليزي','English name'),'name_en','','required dir="ltr"')}<button class="btn">${L('ضيف','Add')}</button></form>`:'');
},
standings(comp){
  comp=comp||mainComp();
  if(!compAdmin(comp))return denied();
  const snap=D().standings_snapshots.find(s=>s.competition_id===comp&&s.active&&s.is_override);
  const rows=snap?snap.rows:computeStandings(A.tableTeams(comp),D().matches.filter(m=>m.competition_id===comp),D().match_events,rules(comp));
  const cols={p:'ل',w:'ف',d:'ت',l:'ه',gf:'له',ga:'عليه',pts:'ن'};
  return head(L('الترتيب الرسمي','Official standings'))+`<label>${L('البطولة','Competition')}<select data-go="#/admin/standings/">${compOpts(comp,null,D().competitions.filter(c=>compAdmin(c.id)))}</select></label>
  <p class="meta">${snap?L('الظاهر للجمهور دلوقتي: الترتيب الرسمي ده.','Fans see this official table.'):L('الظاهر للجمهور دلوقتي: المحسوب تلقائي.','Fans see the computed table.')} ${L('رتّب الصفوف بخانة المركز.','Order rows with the position column.')}</p>
  <form data-af="standings" data-id="${comp}"><div class="scroll"><table class="tbl edit"><thead><tr><th>#</th><th class="name">${L('الفريق','Team')}</th>${Object.values(cols).map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((r,i)=>`<tr data-team="${r.team_id}"><td><input name="pos" type="number" value="${i+1}" aria-label="#"></td><td class="name">${esc(tname(r.team_id))}</td>${Object.keys(cols).map(k=>`<td><input name="${k}" type="number" value="${r[k]??0}" aria-label="${cols[k]}"></td>`).join('')}</tr>`).join('')}
  </tbody></table></div><button class="btn">${L('اعتمد كترتيب رسمي','Publish as official')}</button> ${snap?btn('clearsnap',snap.id,L('رجّع للحساب التلقائي','Back to computed')):''}</form>`;
},
broadcast(){
  if(!owner())return denied();
  return head(L('إشعار عام','Broadcast'))+`<form class="box" data-af="broadcast"><p class="meta">${L('بيظهر جوه التطبيق لكل اللي عامل حساب، وبيوصل للموبايلات لو مفعّل من «إشعارات الموبايل».','Shown in the app to signed-in users, and pushed to phones when enabled under Push notifications.')}</p>${field(L('العنوان','Title'),'title','','required maxlength="80"')}<label>${L('النص','Body')}<textarea name="body" rows="3" maxlength="300" required></textarea></label><button class="btn">${L('ابعت','Send')}</button></form>`;
},
push(){
  if(!owner())return denied();
  return head(L('إشعارات الموبايل','Push notifications'))+`<p class="meta">${L('الحدث المقفول مش هيوصل للموبايل، بس هيفضل ظاهر في الإشعارات جوه التطبيق.','A switched-off event sends no phone notification but still appears in the app.')}</p><div class="box" data-load="push"><p class="empty">${L('بنحمّل…','Loading…')}</p></div>`;
}};
const denied=()=>head(L('مش متاح','Not available'))+`<p class="box empty">${L('الصفحة دي محتاجة صلاحية.','This page needs permission.')}</p>`;
const matchRow=m=>`<a class="row" href="#/admin/match/${m.id}"><span class="grow"><b>${esc(tname(m.home_team_id))} × ${esc(tname(m.away_team_id))}</b><br><span class="meta">${esc(A.fmtDay(A.day(m)))}، ${A.t('st_'+m.status)}</span></span><b dir="ltr">${m.status==='finished'||m.status==='live'?`${m.home_score??0} - ${m.away_score??0}`:''}</b></a>`;
const playerOpts=team=>opt('','-')+roster(team).map(s=>opt(s.player_id,pn(s.player_id))).join('');
const liveMinute=m=>m.status==='live'&&m.live_started_at?Math.min(200,Math.floor((Date.now()-Date.parse(m.live_started_at))/6e4)+1):'';

/* Every kind of notification the system creates, in the order the switches are listed. */
const PUSH_EVENTS=[
  ['broadcast','إشعار عام (بث)','Broadcast'],
  ['match_scheduled','ماتش جديد','New match'],
  ['match_changed','تعديل ميعاد أو ملعب ماتش','Match time or venue changed'],
  ['match_postponed','تأجيل ماتش','Match postponed'],
  ['match_cancelled','إلغاء ماتش','Match cancelled'],
  ['match_result','نتيجة ماتش','Match result'],
  ['suspension','إيقاف لاعب','Player suspended'],
  ['restore','انتهاء إيقاف لاعب','Suspension served'],
  ['lineup_submitted','تشكيل مستني المراجعة','Lineup submitted'],
  ['lineup_approved','اعتماد تشكيل','Lineup approved'],
  ['lineup_rejected','رفض تشكيل','Lineup rejected'],
  ['lineup_reopened','فتح تشكيل من تاني','Lineup reopened'],
  ['registration_new','طلب تسجيل فريق جديد','New team registration'],
  ['squad_submitted','طلب قايمة جديد (إضافة أو تعديل أو حذف لاعب)','New squad request'],
  ['squad_request','قبول أو رفض طلب القايمة','Squad request reviewed']];

/* ---------- async parts ---------- */
async function after(){
  const push=document.querySelector('[data-load="push"]');
  if(push){
    const{data,error}=await sb.from('push_settings').select('kind,enabled');
    const on=new Map((data||[]).map(r=>[r.kind,r.enabled]));
    push.innerHTML=error?`<p class="empty">${esc(error.message)}</p>`:PUSH_EVENTS.filter(([k])=>on.has(k)).map(([k,ar,en])=>`<div class="row"><button type="button" class="switch" role="switch" aria-checked="${on.get(k)}" data-a="pushset" data-v="${k}"><i></i>${L(ar,en)}</button></div>`).join('');
  }
  const regs=document.querySelector('[data-load="regs"]');
  if(regs){
    const{data,error}=await sb.from('registrations').select('*').order('created_at',{ascending:false}).limit(100);
    regs.innerHTML=error?esc(error.message):data.map(r=>`<div class="row col"><span><b>${esc(r.team_name)}</b> <span class="meta">${esc(D().comp.get(r.competition_id)?.name_ar)}</span><br>${esc(r.contact_name)}، <a dir="ltr" href="tel:${esc(r.phone)}">${esc(r.phone)}</a>${r.squad_size?`، ${r.squad_size} ${L('لاعب','players')}`:''}<br><span class="meta">${esc(r.notes||'')}</span></span>${r.status==='pending'?`<span class="acts">${btn('reg','approved~'+r.id,L('اقبل وضيف الفريق','Approve and add team'),'')}${btn('reg','rejected~'+r.id,L('ارفض','Reject'),'danger')}</span>`:`<span class="tag">${r.status==='approved'?L('مقبول','Approved'):L('مرفوض','Rejected')}</span>`}</div>`).join('')||`<p class="empty">${L('مفيش طلبات','No requests')}</p>`;
    regs.rows=data;
  }
  const roles=document.querySelector('[data-load="roles"]');
  if(roles){
    const{data,error}=await sb.rpc('admin_list_users');
    const roleName=r=>`${ROLE()[r.role]} ${esc(r.role==='organizer'?D().comp.get(r.competition_id)?.name_ar||'':r.team_id?tname(r.team_id):'')}`;
    roles.innerHTML=error?esc(error.message):`<p class="meta">${data.length} ${L('حساب','accounts')}</p>`+data.map(u=>{
      const cur=u.roles[0]||{},me=u.id===A.user.id;
      return `<details data-user="${esc((u.name+' '+u.email).toLowerCase())}"><summary class="row"><span class="grow"><b>${esc(u.name||u.email)}</b><br><span class="meta" dir="ltr">${esc(u.email)}</span><br><span class="meta">${u.roles.map(roleName).join('، ')||L('عضو','Member')}${u.suspended?' · '+L('موقوف','Suspended'):''}</span></span></summary>
      ${me?`<p class="meta">${L('ده حسابك، مينفعش تغيّر دوره أو توقفه.','This is your account; it cannot be changed here.')}</p>`:`<form data-af="userrole" data-id="${u.id}">
      <label>${L('الدور','Role')}<select name="role">${opt('',L('عضو (من غير صلاحيات)','Member (no role)'),cur.role||'')}${Object.entries(ROLE()).map(([k,v])=>opt(k,v,cur.role)).join('')}</select></label>
      <label>${L('الفريق (لإداري الفريق أو اللاعب)','Team (manager or player)')}<select name="team">${teamOpts(D().teams,cur.team_id,'-')}</select></label>
      <label>${L('البطولة (للمنظم)','Competition (organizer)')}<select name="comp">${compOpts(cur.competition_id,'-')}</select></label>
      <button class="btn">${L('احفظ الدور','Save role')}</button> ${btn('suspend',u.id+'|'+(u.suspended?0:1),u.suspended?L('فعّل الحساب','Activate'):L('إيقاف الحساب','Suspend'),u.suspended?'ghost':'danger')}</form>`}</details>`}).join('');
  }
  const form=document.querySelector('form[data-af="lineup"]');
  if(form){
    const[mid,team]=form.dataset.id.split('~');
    const{data}=await sb.rpc('ban_state',{team,before_match:mid});
    for(const b of data||[]){const el=form.querySelector(`[data-ban="${b.player_id}"]`);if(el)el.textContent=L('موقوف','Suspended')}
  }
}

/* ---------- actions ---------- */
const actions={
async pushset(v,b){
  const enabled=b.getAttribute('aria-checked')!=='true';
  await ok(sb.from('push_settings').update({enabled,updated_at:new Date().toISOString()}).eq('kind',v).select().single());
  b.setAttribute('aria-checked',enabled);A.say(L('اتحفظ','Saved'),1500);
  return false;
},
async preview(v){A.preview=v==='1';location.hash='#/matches';A.render()},
async status(v){
  const[s,id]=v.split('~'),m=D().matches.find(x=>x.id===id);
  if(s==='delete'){if(!confirm(L('تمسح الماتش وكل أحداثه؟','Delete this match and its events?')))return false;await ok(sb.from('matches').delete().eq('id',id));await A.reload();location.hash='#/admin/matches';return}
  if(s==='confirm'){await save('matches',m,{estimated:false});return}
  if(s==='cancelled'&&!confirm(L('تلغي الماتش؟','Cancel this match?')))return false;
  if(s==='finished'&&!confirm(L(`تنهي الماتش على ${m.home_score??0} - ${m.away_score??0}؟`,`Finish at ${m.home_score??0} - ${m.away_score??0}?`)))return false;
  const patch={status:s};
  if(s==='live')Object.assign(patch,{live_started_at:new Date().toISOString(),home_score:m.home_score??0,away_score:m.away_score??0});
  if(s==='finished')Object.assign(patch,{home_score:m.home_score??0,away_score:m.away_score??0,estimated:false});
  if(s==='scheduled')Object.assign(patch,{live_started_at:null,home_score:null,away_score:null,estimated:false});
  await save('matches',m,patch);
},
async logoreset(){await ok(sb.from('site_settings').update({logo_url:null,updated_at:new Date().toISOString()}).eq('id',true).select().single())},
async delevent(id){if(!confirm(L('تمسح الحدث؟','Delete this event?')))return false;await ok(sb.from('match_events').delete().eq('id',id))},
async analyse(id,el){
  const f=el.closest('form'),m=D().matches.find(x=>x.id===id),text=f.elements.text.value.trim();
  if(!text)throw new Stop(L('اكتب الجملة الأول.','Type a sentence first.'));
  const r=(A.aiParse&&await A.aiParse(text,m).catch(()=>null))||parseEvent(text,m);
  f.elements.type.value=r.type||'goal';
  if(r.team){f.elements.team.value=r.team;fillPlayers(f,m)}
  if(r.player)f.elements.player.value=r.player;if(r.assist)f.elements.assist.value=r.assist;if(r.minute!=null)f.elements.minute.value=r.minute;
  A.say(r.player?L('راجع الخانات وبعدين اضغط «ضيف الحدث».','Check the fields, then add the event.'):L('ملقتش اسم اللاعب في القايمة. اختاره أو اكتبه.','Player not found in the squad. Pick or type the name.'));
  return false;
},
async voice(id,el){
  const R=window.SpeechRecognition||window.webkitSpeechRecognition,rec=new R(),f=el.closest('form');
  rec.lang='ar-EG';rec.interimResults=false;
  rec.onresult=e=>{f.elements.text.value=e.results[0][0].transcript;actions.analyse(id,el).catch(x=>A.say(x.message))};
  rec.onerror=()=>A.say(L('المتصفح مقدرش يسمع. اكتب الجملة.','Could not hear. Type it instead.'));
  rec.start();A.say(L('اتكلم دلوقتي','Speak now'));return false;
},
async unsquad(v){
  const[p,team]=v.split('~');
  if(!confirm(L(`تشيل ${pn(p)} من القايمة؟ أحداثه المتسجلة هتفضل.`,`Remove ${pn(p)}? Past events stay.`)))return false;
  if(!compAdmin(D().team.get(team).competition_id))return ask(team,'remove',p,{});
  await ok(sb.from('squad_members').delete().eq('player_id',p).eq('team_id',team));
},
async photoedit(id){
  const p=D().player.get(id),has=/^https:\/\//.test(p.photo_url||'');
  const d=Photo.sheet(`<form data-af="playerphoto" data-id="${id}"><h2>${L('صورة ','Photo of ')}${esc(p.full_name)}</h2>
  <div class="two"><label>${has?L('صورة تانية','Another photo'):L('اختار صورة','Choose a photo')}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label></div>
  <p class="acts">${has?btn('recrop',id,L('عدّل الجزء الظاهر والتكبير','Adjust crop and zoom')):''}${has?btn('delphoto',id,L('احذف الصورة','Delete photo'),'danger'):''}</p>
  <button class="btn wide">${L('احفظ','Save')}</button></form>`,'photo-edit',L('تعديل صورة اللاعب','Edit player photo'));
  return false;
},
/* Loads the whole stored picture back into the cropper. */
async recrop(id,el){
  const url=D().player.get(id).photo_url,input=el.closest('form').elements.photo;
  let blob;
  for(const u of[Photo.full(url),url]){const r=await fetch(u).catch(()=>null);if(r?.ok){blob=await r.blob();break}}
  if(!blob)throw new Stop(L('مقدرناش نفتح الصورة الحالية. ارفعها من جديد.','Could not open the current photo. Upload it again.'));
  const box=new DataTransfer();box.items.add(new File([blob],'photo.jpg',{type:blob.type||'image/jpeg'}));
  input.files=box.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  return false;
},
async delphoto(id,el){
  if(!confirm(L('تحذف صورة اللاعب؟','Delete this photo?')))return false;
  await save('players',D().player.get(id),{photo_url:null});
  el.closest('dialog').shut();
},
async squadview(v){store.set('squadview',v);A.render();return false},
async squadcancel(id){await ok(sb.rpc('cancel_squad_request',{p_id:id}))},
async squadreview(v){
  const[yes,id]=v.split('~');let note=null;
  if(yes==='0'){note=prompt(L('سبب الرفض','Reason for rejecting'))?.trim();if(!note)return false}
  const r=await sb.rpc('review_squad_request',{p_id:id,p_approve:yes==='1',p_note:note});
  const m=r.error?.message||'';
  if(/squad is full/.test(m))throw new Stop(L('القايمة كاملة. ارفض الطلب أو شيل لاعب الأول.','Squad is full.'));
  if(/already reviewed|not in this squad/.test(m)){await A.reload();A.render();throw new Stop(L('الطلب ده اتراجع أو اللاعب مبقاش في القايمة.','Already reviewed, or the player left the squad.'))}
  fail(r.error);
},
async copylast(v,el){
  const[mid,team]=v.split('~');
  const prev=D().matches.filter(m=>m.id!==mid).map(m=>D().lineups.find(l=>l.match_id===m.id&&l.team_id===team)).find(Boolean);
  if(!prev)throw new Stop(L('مفيش تشكيل قبل كده.','No earlier lineup.'));
  const f=el.closest('form');
  for(const s of roster(team)){const x=D().lineup_players.find(p=>p.lineup_id===prev.id&&p.player_id===s.player_id);f.elements['p:'+s.player_id].value=x?(x.is_starter?'s':'b'):''}
  f.elements.captain.value=prev.captain_id||'';f.elements.formation.value=prev.formation||'';
  return false;
},
async review(v){
  const[status,id]=v.split('~'),l=D().lineups.find(x=>x.id===id),note=document.querySelector('#note').value.trim();
  if(status==='rejected'&&!note)throw new Stop(L('اكتب سبب الرفض.','Write the reason.'));
  await save('lineups',l,{status,review_note:note||null});
},
async delnews(id){if(!confirm(L('تمسح الخبر؟','Delete this post?')))return false;await ok(sb.from('news').delete().eq('id',id));await A.reload();location.hash='#/admin/news'},
async reg(v,el){
  const[status,id]=v.split('~'),r=el.closest('[data-load]').rows.find(x=>x.id===id);
  if(status==='approved'&&!D().teams.some(t=>t.competition_id===r.competition_id&&norm(t.name_ar)===norm(r.team_name)))await ok(sb.rpc('add_team',{p_comp:r.competition_id,p_name:r.team_name}));
  await ok(sb.from('registrations').update({status,reviewed_by:A.user.id}).eq('id',id));
},
async suspend(v){const[id,on]=v.split('|');if(on==='1'&&!confirm(L('توقف الحساب ده؟ هيخرج من الموقع ومش هيقدر يدخل.','Suspend this account?')))return false;await ok(sb.rpc('admin_set_suspended',{target:id,suspended:on==='1'}))},
async delcomp(id){if(!confirm(L('تمسح البطولة؟ مينفعش لو فيها فرق، أرشفها بدل المسح.','Delete? Not possible if it has teams; archive instead.')))return false;await ok(sb.from('competitions').delete().eq('id',id))},
async visible(id){const c=D().allComps.find(c=>c.id===id);await save('competitions',c,{archived:!c.archived})},
async endseason(id){if(!confirm(L('تنهي الموسم؟ مش هتقدر تضيف ماتشات أو فرق جديدة فيه، والتسجيل هيتقفل. تقدر ترجعه بعدين.','End the season? No new matches or teams, and registration closes. You can reopen it.')))return false;await save('competitions',D().allComps.find(c=>c.id===id),{ended_at:new Date().toISOString()})},
async reopen(id){await save('competitions',D().allComps.find(c=>c.id===id),{ended_at:null})},
async delteam(id){
  if(!confirm(L(`تحذف فريق «${tname(id)}»؟ لو ليه ماتشات، نتايجها هتفضل محفوظة. ولو ملوش، هيتمسح هو وقايمته.`,`Delete “${tname(id)}”? If it has matches, results are kept. If not, the team and its squad are erased.`)))return false;
  await ok(sb.rpc('remove_team',{p_team:id}));
  if(location.hash.startsWith('#/admin/squads'))location.hash='#/admin/squads';
},
async restoreteam(id){await ok(sb.from('teams').update({archived:false}).eq('id',id).select().single())},
async dellogo(id){await save('teams',D().team.get(id),{logo_url:null})},
async clearsnap(id){await ok(sb.from('standings_snapshots').update({active:false}).eq('id',id))}
};
const nul=v=>v===''||v==null?null:v;
const num=v=>v===''||v==null?null:+v;
const forms={
async match(x,id){
  if(x.home_team_id===x.away_team_id)throw new Stop(L('اختار فريقين مختلفين.','Pick two different teams.'));
  const patch={home_team_id:x.home_team_id,away_team_id:x.away_team_id,match_date:nul(x.date),venue:nul(x.venue),
    kickoff_at:x.date&&x.time?new Date(`${x.date}T${x.time}`).toISOString():null,time_confirmed:!!(x.date&&x.time),
    ...Object.fromEntries(['stream_url','highlights_url','recording_url','facebook_url'].map(k=>[k,nul(x[k])]))};
  if(!id){const m=await ok(sb.from('matches').insert({...patch,competition_id:x.competition_id}).select().single());await A.reload();location.hash='#/admin/match/'+m.id;return}
  const m=D().matches.find(z=>z.id===id),h=num(x.home_score),a=num(x.away_score);
  if(h!==m.home_score||a!==m.away_score)Object.assign(patch,{home_score:h,away_score:a,estimated:false});
  await save('matches',m,patch);
},
async brand(x){
  const logo_url=await uploadLogo(x.logo,'brand/logo');
  await ok(sb.from('site_settings').update({logo_url,updated_at:new Date().toISOString()}).eq('id',true).select().single());
},
async playerphoto(x,id,f){
  if(!x.photo?.size)throw new Stop(L('اختار صورة أو عدّل الحالية الأول.','Choose or adjust a photo first.'));
  const team=D().squad_members.find(s=>s.player_id===id)?.team_id;
  await save('players',D().player.get(id),{photo_url:await uploadPhoto(f.elements.photo,`teams/${team}/${id}`)});
  f.closest('dialog').shut();
},
async teamstaff(x,id){await ok(sb.rpc('set_team_staff',{p_team:id,p_head:x.head,p_assistant:x.assistant}))},
async teamlogo(x,id){await save('teams',D().team.get(id),{logo_url:await uploadLogo(x.logo,`teams/${id}/logo`)})},
async newseason(x,id){
  const n=await ok(sb.rpc('new_season',{p_comp:id,p_name_ar:x.name_ar.trim(),p_name_en:x.name_en.trim(),p_teams:!!x.teams,p_squads:!!x.squads}));
  opened.delete(id);opened.add(n);
},
async event(x,id){
  const m=D().matches.find(z=>z.id===id),side=x.type==='own_goal'?(x.team===m.home_team_id?m.away_team_id:m.home_team_id):x.team;
  const player=x.newname.trim()?await findOrAddPlayer(side,x.newname):nul(x.player);
  if(!player&&['yellow','second_yellow','red'].includes(x.type))throw new Stop(L('اختار اللاعب صاحب الكارت.','Pick the carded player.'));
  if(x.type==='second_yellow'){
    // Yellow and red go in one insert, so both are saved or neither; a player already sent off is refused.
    const sent=await ok(sb.from('match_events').select('id').eq('match_id',id).eq('player_id',player).eq('type','red'));
    if(sent.length)throw new Stop(L('اللاعب ده متسجل له طرد في الماتش قبل كده.','This player is already sent off in this match.'));
    const card={match_id:id,team_id:x.team,player_id:player,minute:num(x.minute),half:num(x.half)||1};
    await ok(sb.from('match_events').insert([{...card,type:'yellow'},{...card,type:'red'}]));
    return;
  }
  const goal=['goal','penalty'].includes(x.type);
  await ok(sb.from('match_events').insert({match_id:id,team_id:x.team,type:x.type,player_id:player,assist_player_id:goal&&x.assist&&x.assist!==player?x.assist:null,minute:num(x.minute),half:num(x.half)||1}));
},
async team(x,id){
  if(id)await save('teams',D().team.get(id),{name_ar:x.name_ar.trim(),name_en:nul(x.name_en.trim())});
  else{const t=await ok(sb.rpc('add_team',{p_comp:x.competition_id,p_name:x.name_ar.trim()}));if(location.hash.startsWith('#/admin/squads')){await A.reload();location.hash='#/admin/squads/'+t}}
},
async addplayer(x,team){
  if(!compAdmin(D().team.get(team).competition_id))return ask(team,'add',null,{name:x.name});
  const r=rules(D().team.get(team).competition_id);
  if(roster(team).length>=r.squad_max)throw new Stop(L(`القايمة كاملة (${r.squad_max}).`,`Squad is full (${r.squad_max}).`));
  if(roster(team).some(s=>norm(pn(s.player_id))===norm(x.name)))throw new Stop(L('اللاعب ده في القايمة أصلاً.','Already in the squad.'));
  await findOrAddPlayer(team,x.name);
},
async player(x,id,f){
  const team=f.dataset.team,p=D().player.get(id),by=num(x.birth_year);
  if(!compAdmin(D().team.get(team).competition_id)){
    const data={name:x.full_name,shirt:x.shirt,position:x.position,birth_year:x.birth_year};
    const held=D().requests.find(q=>q.status==='pending'&&q.kind==='edit'&&q.player_id===id&&q.team_id===team)?.data.photo_url;
    if(x.photo?.size)data.photo_url=await uploadPhoto(f.elements.photo,`teams/${team}/${id}`);else if(held)data.photo_url=held;
    return ask(team,'edit',id,data);
  }
  const patch={full_name:x.full_name.trim(),birth_year:by,name_confirmed:true,details_confirmed:by!=null};
  if(x.photo?.size)patch.photo_url=await uploadPhoto(f.elements.photo,`teams/${team}/${id}`);
  await save('players',p,patch);
  await ok(sb.from('squad_members').update({shirt_number:num(x.shirt),position:nul(x.position)}).eq('player_id',id).eq('team_id',team));
},
async lineup(x,key,f,by){
  const[mid,team]=key.split('~');
  let l=D().lineups.find(z=>z.match_id===mid&&z.team_id===team);
  const players=Object.entries(x).filter(([k,v])=>k.startsWith('p:')&&v).map(([k,v])=>({player_id:k.slice(2),is_starter:v==='s'}));
  if(!l)l=await ok(sb.from('lineups').insert({match_id:mid,team_id:team}).select().single());
  else if(l.status!=='draft')l=await save('lineups',l,{status:'draft'});
  await ok(sb.from('lineup_players').delete().eq('lineup_id',l.id));
  if(players.length)await ok(sb.from('lineup_players').insert(players.map(p=>({...p,lineup_id:l.id}))));
  l=await save('lineups',l,{captain_id:nul(x.captain),formation:nul(x.formation),review_note:null});
  if(by==='submit')await save('lineups',l,{status:'submitted'});
  if(by==='publish')await save('lineups',l,{status:'approved'});
},
async news(x,id){
  const old=D().news.find(n=>n.id===id),patch={title:x.title.trim(),body:x.body,competition_id:nul(x.competition_id),team_id:nul(x.team_id),match_id:nul(x.match_id),
    facebook_url:nul(x.facebook_url),pinned:!!x.pinned,published:!!x.published};
  if(patch.published&&!old?.published_at)patch.published_at=new Date().toISOString();
  if(x.image?.size)patch.image_url=await upload(x.image,'news/post');
  if(old)await save('news',old,patch);else await ok(sb.from('news').insert(patch));
  await A.reload();location.hash='#/admin/news';
},
async userrole(x,id){
  if(x.role==='organizer'&&!x.comp)throw new Stop(L('اختار البطولة.','Pick the competition.'));
  if(['manager','player'].includes(x.role)&&!x.team)throw new Stop(L('اختار الفريق.','Pick the team.'));
  await ok(sb.rpc('admin_set_role',{target:id,new_role:x.role||null,comp:x.role==='organizer'?x.comp:null,team:['manager','player'].includes(x.role)?x.team:null}));
},
async comp(x,id){await save('competitions',D().allComps.find(c=>c.id===id),{name_ar:x.name_ar,name_en:x.name_en,venue:nul(x.venue)})},
async newcomp(x){
  const c=await ok(sb.from('competitions').insert({slug:'c-'+Date.now(),name_ar:x.name_ar,name_en:x.name_en,sort:D().competitions.length+1,archived:true}).select().single());
  await ok(sb.from('competition_rules').insert({competition_id:c.id,version:1,squad_min:7,squad_max:25,max_subs:7,tiebreakers:['head_to_head','goal_difference','goals_for','fair_play'],created_by:A.user.id}));
},
async rules(x,id){
  const old=rules(id),row={competition_id:id,version:(old?.version||0)+1,created_by:A.user.id,registration_open:!!x.registration_open,
    tiebreakers:x.tiebreakers.split(',').map(s=>s.trim()).filter(Boolean)};
  for(const k of['squad_min','squad_max','min_age','youth_under','youth_max_squad','youth_max_starters','points_win','points_draw','yellows_per_ban','yellow_ban_matches','red_ban_matches','lineup_lock_minutes','max_subs','starters'])row[k]=num(x[k]);
  const allowed=new Set((old?.tiebreakers||[]).concat(['head_to_head','goal_difference','goals_for','fair_play']));
  if(row.tiebreakers.some(k=>!allowed.has(k)))throw new Stop(L('قيم كسر التعادل: ','Allowed tiebreakers: ')+[...allowed].join(', '));
  await ok(sb.from('competition_rules').insert(row));
},
async standings(x,comp,f){
  const rows=[...f.querySelectorAll('tbody tr')].map(tr=>{const r={team_id:tr.dataset.team};for(const i of tr.querySelectorAll('input'))r[i.name]=+i.value||0;return r})
    .sort((a,b)=>a.pos-b.pos).map(({pos,...r})=>r);
  const snap=D().standings_snapshots.find(s=>s.competition_id===comp&&s.active&&s.is_override);
  if(snap)await save('standings_snapshots',snap,{rows,as_of:A.today()});
  else await ok(sb.from('standings_snapshots').insert({competition_id:comp,rows,as_of:A.today(),is_override:true,active:true}));
},
/* One row in notifications per send; the database pushes it when «broadcast» is switched on. */
async broadcast(x,id,f){
  const title=x.title.trim(),body=x.body.trim();
  if(!title||!body)throw new Stop(L('اكتب العنوان والنص.','Enter a title and a message.'));
  if(!confirm(L(`تبعت «${title}» للكل؟`,`Send "${title}" to everyone?`)))return false;
  await ok(sb.from('notifications').insert({kind:'broadcast',title,body}));
  f.reset();window.Account.refresh();
  const{data}=await sb.from('push_settings').select('enabled').eq('kind','broadcast').maybeSingle();
  A.say(data?.enabled===false?L('اتسجل وظاهر في التطبيق. إشعار الموبايل مقفول من «إشعارات الموبايل».','Saved and shown in the app. The phone notification is switched off.')
    :L('اتسجل، وإشعار الموبايل في الطريق.','Saved. The phone notification is on its way.'),6000);
  return false;
}};

async function run(fn,el){
  if(el)el.disabled=true;
  try{
    const r=await fn();
    if(r===false)return;
    await A.reload();A.render();A.say(L('اتحفظ','Saved'),1500);
  }catch(e){console.error(e);A.say(e instanceof Stop?e.message:L('حصلت مشكلة. جرّب تاني.','Something went wrong. Try again.'))}
  finally{if(el)el.disabled=false}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)run(()=>actions[b.dataset.a](b.dataset.v,b),b)});
document.addEventListener('submit',e=>{
  const f=e.target,kind=f.dataset.af;if(!kind)return;
  e.preventDefault();
  run(()=>forms[kind](Object.fromEntries(new FormData(f)),f.dataset.id,f,e.submitter?.value),e.submitter);
});
function fillPlayers(f,m){
  const team=f.elements.team.value,side=f.elements.type.value==='own_goal'?(team===m.home_team_id?m.away_team_id:m.home_team_id):team;
  f.elements.player.innerHTML=playerOpts(side);f.elements.assist.innerHTML=playerOpts(side);
}
document.addEventListener('toggle',e=>{const id=e.target.dataset?.comp;if(id)e.target.open?opened.add(id):opened.delete(id)},true);
document.addEventListener('input',e=>{if(!e.target.matches('[data-usearch]'))return;
  const q=e.target.value.trim().toLowerCase();document.querySelectorAll('[data-user]').forEach(d=>d.hidden=!d.dataset.user.includes(q))});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset.pick){store.set(el.dataset.pick,el.value);A.render()}
  if(el.dataset.go)location.hash=el.dataset.go+el.value;
  if(el.dataset.ev)fillPlayers(el.form,D().matches.find(m=>m.id===el.dataset.ev));
  if(el.dataset.feature)run(async()=>{
    if(el.value)await ok(sb.from('featured_picks').upsert({competition_id:el.dataset.feature,kind:'manager_choice',player_id:el.value}));
    else await ok(sb.from('featured_picks').delete().eq('competition_id',el.dataset.feature));
  });
});
/* The landing page: who you are, the tools your role gives you, then your own account. */
function view(page='home',id){
  const body=(pages[page]||pages.home)(id),hub=!staff()&&officialTeams().length>0;
  if(!(page==='home'||!pages[page]||(page==='squads'&&hub)))return body;
  const name=A.profile?.display_name?.trim()||A.user.email||'';
  const role=owner()?L('المالك','Owner'):staff()?L('مدير المسابقة','Competition manager'):L('إداري فريق','Team official');
  const link=(href,i,label,extra='')=>`<a class="row" href="${href}">${icon(i)}<span class="grow"><b>${label}</b></span>${extra}${icon('next','flip')}</a>`;
  const n=window.Account.unread();
  return`<div class="box row"><span class="avatar" aria-hidden="true">${esc(name[0]||'؟')}</span><span class="grow"><b>${esc(name)}</b><br><span class="meta" dir="ltr">${esc(A.user.email||'')}</span></span><span class="tag">${role}</span></div>
  ${body}
  <h2>${L('حسابي','My account')}</h2><div class="box">${link('#/notifications','bell',L('الإشعارات','Notifications'),`<span class="tag" data-unread ${n?'':'hidden'}>${n}</span>`)}${link('#/settings','gear',L('الإعدادات','Settings'))}</div>`;
}
A.admin={view,after,parseEvent};
})();
