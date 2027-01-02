'use strict';
(()=>{
const $=s=>document.querySelector(s);
const store={get(k,d){try{return localStorage.getItem(k)??d}catch{return d}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
// Read before the client starts: it silently drops an unreadable or expired session.
const saved=store.get('sb-'+new URL(CONFIG.url).hostname.split('.')[0]+'-auth-token','');
const sb=window.supabase.createClient(CONFIG.url,CONFIG.key);
let header,lang=store.get('lang','ar'),user=null,profile=null,D=null,roles=[],preview=false,uid,needName=false;
let favs=new Set((()=>{try{return JSON.parse(store.get('favs','[]'))}catch{return[]}})());
const ui={favOnly:false,day:'',filter:'upcoming',comp:null,stat:'goals',cal:false,month:null,name:null};
const t=(k,...a)=>{const v=I18N[lang][k]??k;return typeof v==='function'?v(...a):v};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url=u=>/^https:\/\//i.test(u||'')?esc(u):'';
const icon=(n,c='')=>`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const ball=`<svg class="ball" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#fff"/><path fill="#0c2340" d="M24 15.5l8.1 5.9-3.1 9.5H19l-3.1-9.5zM24 2.5l6 4.3-2.3 4.2h-7.4L18 6.8zM44.5 18l.9 7.3-4.6 1.4-4.3-6 1.4-4.6zM36.6 42l-7 2.6-2.8-3.9 4.3-6h4.8zM11.4 42l.7-7.3h4.8l4.3 6-2.8 3.9zM3.5 18l6.600-1.900L11.500 20.7l-4.300 6-4.600-1.4z"/><path stroke="#0c2340" stroke-width="1.6" d="M24 15.5V11M32.1 21.4l5.8-3.3M29 30.9l2.4 3.8M19 30.9l-2.400 3.8M15.900 21.4l-5.8-3.3"/></svg>`;

const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const shift=n=>{const d=new Date();d.setDate(d.getDate()+n);return iso(d)};
const day=m=>m.match_date||(m.kickoff_at?iso(new Date(m.kickoff_at)):null);
const loc=()=>lang==='ar'?'ar-EG-u-nu-latn':'en-GB';
const fmtDay=d=>d?new Intl.DateTimeFormat(loc(),{weekday:'long',day:'numeric',month:'long'}).format(new Date(d+'T12:00')):t('noDate');
const fmtTime=m=>m.kickoff_at&&m.time_confirmed?new Intl.DateTimeFormat(loc(),{hour:'numeric',minute:'2-digit'}).format(new Date(m.kickoff_at)):'';

async function all(table){let out=[];for(let i=0;;i+=1000){const{data,error}=await sb.from(table).select('*').range(i,i+999);if(error)throw error;out=out.concat(data);if(data.length<1000)return out}}
async function load(){
  const names=['competitions','competition_rules','teams','players','squad_members','matches','match_events','standings_snapshots','featured_picks','news','lineups','lineup_players'];
  const res=await Promise.all(names.map(all));
  D=Object.fromEntries(names.map((n,i)=>[n,res[i]]));
  D.allComps=[...D.competitions].sort((a,b)=>a.sort-b.sort);
  D.team=new Map(D.teams.map(x=>[x.id,x]));D.player=new Map(D.players.map(x=>[x.id,x]));
  D.allMatches=D.matches.sort((a,b)=>(day(b)||'').localeCompare(day(a)||''));
  D.events=new Map();for(const e of D.match_events){if(!D.events.has(e.match_id))D.events.set(e.match_id,[]);D.events.get(e.match_id).push(e)}
  for(const l of D.events.values())l.sort((a,b)=>(a.half||1)-(b.half||1)||(a.minute??999)-(b.minute??999));
  scope(false);
  // Squad change requests are private to team officials and management; guests never ask for them.
  const signed=(await sb.auth.getSession()).data.session;
  D.requests=signed?(await sb.from('squad_requests').select('*').order('created_at',{ascending:false}).limit(200)).data||[]:[];
  const s=await sb.from('site_settings').select('logo_url').maybeSingle();
  D.logo=s.error?store.get('logo',''):s.data?.logo_url||'';store.set('logo',D.logo);
}
/* The public sees visible competitions only; the admin panel works on all of them. */
function scope(all){
  D.competitions=all?D.allComps:D.allComps.filter(c=>!c.archived);
  D.comp=new Map(D.competitions.map(x=>[x.id,x]));
  D.matches=D.allMatches.filter(m=>D.comp.has(m.competition_id));
  if(!all&&!D.comp.has(ui.comp))ui.comp=(D.competitions.filter(c=>!c.ended_at).at(-1)||D.competitions.at(-1))?.id;
}
const cname=c=>(lang==='ar'?c.name_ar:c.name_en)+(c.ended_at?(lang==='ar'?' (موسم منتهي)':' (ended)'):'');
/* A removed team stays in the table while it has played matches. */
const tableTeams=c=>D.teams.filter(x=>x.competition_id===c&&(!x.archived||D.allMatches.some(m=>m.status==='finished'&&(m.home_team_id===x.id||m.away_team_id===x.id))));
const tlogo=id=>{const u=url(D.team.get(id)?.logo_url);return u?`<span class="tlogo"><img loading="lazy" alt="" src="${u}"></span>`:''};
const tname=id=>{const x=D.team.get(id);return x?(lang==='en'&&x.name_en)||x.name_ar:''};
const pname=e=>e.type==='own_goal'?t('og'):D.player.get(e.player_id)?.full_name||'';
const rules=c=>D.competition_rules.filter(r=>r.competition_id===c).sort((a,b)=>b.version-a.version)[0];

function scorers(m,team){
  const g=new Map();
  for(const e of D.events.get(m.id)||[])if(e.team_id===team&&['goal','penalty','own_goal'].includes(e.type)){
    const n=pname(e);if(!g.has(n))g.set(n,{c:0,mins:[]});const x=g.get(n);x.c++;if(e.minute!=null)x.mins.push(e.minute+'′'+(hasHalves(m)?(lang==='ar'?(e.half===2?' ش2':' ش1'):(e.half===2?' 2H':' 1H')):''))}
  return[...g].map(([n,x])=>`<div>${esc(n)}${x.mins.length?` <span>${x.mins.map(v=>`<bdi>${v}</bdi>`).join('، ')}</span>`:x.c>1?` <span dir="ltr">×${x.c}</span>`:''}</div>`).join('');
}
const halfName=h=>h===2?(lang==='ar'?'الشوط التاني':'2nd half'):(lang==='ar'?'الشوط الأول':'1st half');
  const hasHalves=m=>m.status==='live'||m.live_half===2;
  function minute(m){if(m.status==='live'&&m.live_paused_minute!=null)return `<br><b>${lang==='ar'?'بين الشوطين':'Half time'}</b>`;if(m.status!=='live'||!m.live_started_at)return'';const n=Math.floor((Date.now()-Date.parse(m.live_started_at))/6e4)+1;return n>0&&n<200?`<br><b>${halfName(m.live_half)}</b> ${n}′`:''}
/* A card that is not itself a link lets each team open its own page. */
const side=(id,inCard)=>inCard?`<div class="side">${tlogo(id)}${esc(tname(id))}</div>`:`<a class="side" href="#/team/${id}">${tlogo(id)}${esc(tname(id))}</a>`;
function card(m,link=true){
  const c=D.comp.get(m.competition_id),played=m.status==='finished'||m.status==='live';
  const meta=[fmtDay(day(m)),fmtTime(m),m.venue].filter(Boolean).map(esc).join('، ');
  return`<${link?`a href="#/match/${m.id}"`:'div'} class="match"><div class="league">${esc(cname(c))}</div><div class="meta">${meta}</div>
  <div class="board">${side(m.home_team_id,link)}
  <div class="mid"><div class="status ${m.status}">${t('st_'+m.status)}${minute(m)}</div><div class="score">${played?`<span>${m.home_score??0}</span><span aria-hidden="true">:</span><span>${m.away_score??0}</span>`:'<span>-</span>'}</div></div>
  ${side(m.away_team_id,link)}
  <div class="scorers">${scorers(m,m.home_team_id)}</div><div></div><div class="scorers">${scorers(m,m.away_team_id)}</div></div>
  ${played&&m.estimated?`<span class="tag">${t('unconfirmed')}</span>`:''}</${link?'a':'div'}>`;
}
const grouped=list=>D.competitions.map(c=>{const l=list.filter(m=>m.competition_id===c.id);return l.length?`<h2>${esc(cname(c))}</h2>${l.map(m=>card(m)).join('')}`:''}).join('');
const empty=k=>`<div class="box empty">${t(k)}</div>`;
const seg=(act,items,cur)=>`<div class="seg">${items.map(([v,l])=>`<button data-act="${act}" data-v="${v}" aria-pressed="${v===cur}">${l}</button>`).join('')}</div>`;

function calendar(){
  const days=new Set(D.matches.filter(m=>m.competition_id===ui.comp).map(day).filter(Boolean));
  const base=new Date((ui.month||(ui.day||shift(0)).slice(0,7))+'-01T12:00');
  const y=base.getFullYear(),mo=base.getMonth(),key=n=>iso(new Date(y,mo+n,1)).slice(0,7);
  let cells='<span></span>'.repeat((new Date(y,mo,1).getDay()+1)%7);
  for(let d=1;d<=new Date(y,mo+1,0).getDate();d++){const k=iso(new Date(y,mo,d));cells+=`<button data-act="day" data-v="${k}" class="${days.has(k)?'has':''}" aria-pressed="${k===ui.day}" aria-label="${fmtDay(k)}">${d}</button>`}
  return`<div class="cal"><header><button class="iconbtn" data-act="month" data-v="${key(-1)}" aria-label="-1">${icon('back','flip')}</button><span>${new Intl.DateTimeFormat(loc(),{month:'long',year:'numeric'}).format(base)}</span><button class="iconbtn" data-act="month" data-v="${key(1)}" aria-label="+1">${icon('next','flip')}</button></header><div class="grid">${cells}</div></div>`;
}
/* Matches page order: live, then the nearest coming match first, then past ones newest first. */
// Upcoming: live first, then by date, undated and postponed last. Results: newest first. A picked day shows everything on it.
function byDate(list,results){
  const when=m=>(day(m)||'')+(m.kickoff_at&&m.time_confirmed?new Date(m.kickoff_at).toTimeString().slice(0,5):'99:99');
  const rank=m=>m.status==='live'?0:m.status==='postponed'||!day(m)?2:1;
  const sorted=[...list].sort((a,b)=>rank(a)-rank(b)||(results?when(b).localeCompare(when(a)):when(a).localeCompare(when(b))));
  const rel=d=>d===shift(0)?t('today'):d===shift(1)?t('tomorrow'):d===shift(-1)?t('yesterday'):'';
  const title=m=>m.status==='live'?t('live'):m.status==='postponed'?(lang==='ar'?'مؤجلة':'Postponed'):[rel(day(m)),fmtDay(day(m))].filter(Boolean).join('، ');
  let last;
  return sorted.map(m=>{const h=title(m),head=h===last?'':`<h2 class="dayhead">${esc(h)}</h2>`;last=h;return head+card(m)}).join('');
}
const isResult=m=>!['live','scheduled','postponed'].includes(m.status)||(m.status==='scheduled'&&!!day(m)&&day(m)<shift(0));
function compSwitch(c){
  const comps=D.competitions.filter(x=>!/السن المفتوح/.test(x.name_ar||'')),one=comps.length===1;
  return`<div class="compsw" role="group" aria-label="${t('pick')}">${comps.map(x=>`<button type="button" data-act="pickcomp" data-v="${x.id}" aria-pressed="${x.id===c.id}">${one?(lang==='ar'?'دوري النخبة':'Elite League'):esc(cname(x))}</button>`).join('')}<button type="button" disabled>${lang==='ar'?'السن المفتوح':'Open Age'} <small>${lang==='ar'?'قريباً':'Soon'}</small></button></div>`;
}
const SKINS=[['pitch','الملعب','Pitch','#0c2340','#0d6e47'],['nile','النيل','Nile','#06303a','#0b7285'],['royal','الملكي','Royal','#241046','#6b3fd1'],['sunset','الغروب','Sunset','#2a1710','#b45309']];
const curSkin=()=>{const k=store.get('skin','pitch');return SKINS.some(x=>x[0]===k)?k:'pitch'};
const skinPicker=()=>`<h2 class="skinhead">${icon('palette')}${lang==='ar'?'ألوان الموقع':'Site colours'}</h2><div class="skins">${SKINS.map(([k,ar,en,a,b])=>`<button type="button" data-act="skin" data-v="${k}" aria-pressed="${k===curSkin()}"><i style="background:linear-gradient(135deg,${a} 50%,${b} 50%)"></i>${lang==='ar'?ar:en}</button>`).join('')}</div>`;
function applySkin(k){
  if(k==='pitch')delete document.documentElement.dataset.skin;else document.documentElement.dataset.skin=k;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',SKINS.find(x=>x[0]===k)[3]);
}
applySkin(curSkin());
const views={
matches(){
  // same competition buttons as the statistics page
  const c=D.comp.get(ui.comp);if(!c)return empty('noData');
  let html='<div class="filters">'+compSwitch(c);
  const ar=lang==='ar';
  html+=seg('filter',[['upcoming',ar?'الجاية':'Upcoming'],['results',ar?'النتايج':'Results'],['live',t('live')]],ui.day?'':ui.filter);
  html+=`<div class="daybar"><button class="chip" data-act="cal" aria-expanded="${ui.cal}">${icon('cal')} ${ui.day?esc(fmtDay(ui.day)):t('pickDate')}</button><button class="chip ${ui.day?'':'on'}" data-act="day" data-v="" aria-pressed="${!ui.day}">${t('allDays')}</button><button class="chip ${ui.favOnly?'on':''}" data-act="favonly" aria-pressed="${ui.favOnly}">★ ${t('favs')}</button></div>`;
  if(ui.cal)html+=calendar();
  html+='</div>';
  let l=D.matches.filter(m=>m.competition_id===c.id).filter(m=>ui.day?day(m)===ui.day:ui.filter==='live'?m.status==='live':ui.filter==='results'?isResult(m):!isResult(m));
  if(ui.favOnly){if(!favs.size)return html+empty('noFavs');l=l.filter(m=>favs.has(m.home_team_id)||favs.has(m.away_team_id))}
  return html+(byDate(l,!ui.day&&ui.filter==='results')||empty('noMatches'));
},
table(){
  const c=D.comp.get(ui.comp);if(!c)return empty('noData');
  const r=rules(c.id),teams=tableTeams(c.id),ms=D.matches.filter(m=>m.competition_id===c.id);
  const snap=D.standings_snapshots.find(s=>s.competition_id===c.id&&s.active&&s.is_override);
  // A live match counts as if it ended on its current score; while one is on, it also replaces a manual table.
  const live=ms.filter(m=>m.status==='live'),playing=new Set(live.flatMap(m=>[m.home_team_id,m.away_team_id])),official=snap&&!live.length;
  const counted=ms.map(m=>m.status==='live'?{...m,status:'finished',home_score:m.home_score??0,away_score:m.away_score??0}:m);
  const rows=official?snap.rows:computeStandings(teams,counted,D.match_events,r);
  const before=computeStandings(teams,ms.filter(m=>!day(m)||day(m)<=shift(-7)),D.match_events,r);
  const old=before.some(x=>x.p)?new Map(before.map((x,i)=>[x.team_id,i])):null;
  return compSwitch(c)+`<p class="meta compnote">${live.length?`<b class="livenote">${lang==='ar'?'ترتيب لايف مؤقت، وبيتغير مع نتيجة الماتشات اللي شغالة':'Provisional live table, changing with the matches in play'}</b>`:official?t('official'):''}</p>
  <table class="tbl"><thead><tr><th>#</th><th class="name">${t('team')}</th>${['P','W','D','L','G','GD','Pts'].map(k=>`<th>${t(k)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((x,i)=>{const gd=x.gf-x.ga,mv=old&&x.p&&!official?old.get(x.team_id)-i:0;return`<tr${playing.has(x.team_id)?' class="inplay"':''}><td>${i+1}${mv?`<span class="${mv>0?'up':'down'}" title="${Math.abs(mv)}">${icon(mv>0?'up':'down')}</span>`:''}</td><td class="name"><a href="#/team/${x.team_id}">${tlogo(x.team_id)}${esc(tname(x.team_id))}</a>${playing.has(x.team_id)?`<span class="livemark">${t('live')}</span>`:''}</td><td>${x.p}</td><td>${x.w}</td><td>${x.d}</td><td>${x.l}</td><td dir="ltr">${x.gf}:${x.ga}</td><td dir="ltr">${gd>0?'+':''}${gd}</td><td><b>${x.pts}</b></td></tr>`}).join('')}
  </tbody></table><p class="meta">${t('legend')}</p><p><a class="btn ghost small" href="#/competition/${c.id}">${t('rules')}</a></p>`;
},
stats(){
  const type={goals:['goal','penalty'],assists:null,yellows:['yellow'],reds:['red']}[ui.stat];
  const c=D.comp.get(ui.comp);if(!c)return empty('noData');
  return compSwitch(c)
  +seg('stat',['goals','assists','yellows','reds'].map(k=>[k,t(k)]),ui.stat)+leaderList(leaders(ui.comp,type));
},
competition(id){
  const c=D.comp.get(id);if(!c)return views.matches();
  const r=rules(id),g=leaders(id,['goal','penalty'])[0],a=leaders(id,null)[0],pick=D.featured_picks.find(f=>f.competition_id===id);
  const feat=[[t('topScorer'),g&&g[0],g&&g[1]],[t('playmaker'),a&&a[0],a&&a[1]],[t('managerPick'),pick?.player_id,'']].filter(x=>x[1]);
  const lines=r?[t('r_squad',r.squad_min,r.squad_max),r.min_age&&t('r_age',r.min_age),r.youth_under&&t('r_youth',r.youth_under,r.youth_max_squad,r.youth_max_starters),t('r_reg',r.registration_open),t('r_pts',r.points_win,r.points_draw),t('r_tie',r.tiebreakers.map(k=>t(k)).join(lang==='ar'?'، ثم ':', then ')),t('r_y',r.yellows_per_ban,r.yellow_ban_matches),t('r_r',r.red_ban_matches),t('r_play',r.starters,r.max_subs),t('r_lock',r.lineup_lock_minutes)].filter(Boolean):[];
  return`<h2>${esc(cname(c))}</h2>${feat.length?`<div class="box">${feat.map(([l,p,n])=>`<a class="row" href="#/player/${p}">${avatar(p)}<span class="grow"><span class="meta">${l}</span><br><b>${esc(D.player.get(p)?.full_name)}</b></span><b>${n}</b></a>`).join('')}</div>`:''}
  <h2>${t('rules')}</h2><div class="box">${lines.map(x=>`<div class="row">${esc(x)}</div>`).join('')}</div>
  <button class="btn" data-act="gotable" data-v="${id}">${icon('table')}${t('table')}</button>`;
},
match(id){
  const m=D.matches.find(x=>x.id===id);if(!m)return views.matches();
  const ev=D.events.get(id)||[];
  const links=[['stream_url','stream','play'],['highlights_url','highlights','play'],['recording_url','recording','play'],['facebook_url','fb','ext']].filter(([k])=>url(m[k])).map(([k,l,i])=>`<a class="btn ghost" href="${url(m[k])}" target="_blank" rel="noopener">${icon(i)}${t(l)}</a>`).join(' ');
  const timeline=ev.length?ev.map((e,i)=>(hasHalves(m)&&(!i||ev[i-1].half!==e.half)?`<h3>${halfName(e.half)}</h3>`:'')+`<div class="row"><b dir="ltr">${e.minute!=null?e.minute+'′':'-'}</b>${e.type==='yellow'?`<span class="card-y" role="img" aria-label="${t('yellows')}"></span>`:e.type==='red'?`<span class="card-r" role="img" aria-label="${t('reds')}"></span>`:ball.replace('class="ball"','class="i"')}<span class="grow">${esc(pname(e))}${e.type==='penalty'?` (${t('pen')})`:''}${e.assist_player_id?` <span class="meta">${esc(D.player.get(e.assist_player_id)?.full_name)}</span>`:''}</span><span class="meta">${esc(tname(e.team_id))}</span></div>`).join(''):`<p class="empty">${t('noEvents')}</p>`;
  const lineup=team=>{const l=D.lineups.find(x=>x.match_id===id&&x.team_id===team&&x.status==='approved');
    return`<div class="box"><b>${esc(tname(team))}</b>${l?D.lineup_players.filter(p=>p.lineup_id===l.id).sort((a,b)=>b.is_starter-a.is_starter).map(p=>`<a class="row" href="#/player/${p.player_id}"><span class="grow">${esc(D.player.get(p.player_id)?.full_name)}</span><span class="meta">${t(p.is_starter?'starters':'subs')}</span></a>`).join(''):`<p class="meta">${t('noLineup')}</p>`}</div>`};
  const count=(team,types)=>ev.filter(e=>e.team_id===team&&types.includes(e.type)).length;
  return card(m,false)+(window.LiveOps?.button(m)||'')+(isStaff()&&roles.some(r=>r.role==='owner'||r.competition_id===m.competition_id)?`<a class="btn ghost" href="#/admin/match/${m.id}">${t('edit')}</a> `:'')+links+`<h2>${t('timeline')}</h2><div class="box">${timeline}</div><h2>${t('lineups')}</h2>${lineup(m.home_team_id)}${lineup(m.away_team_id)}
  <h2>${t('mstats')}</h2><div class="box">${[['goals',['goal','penalty','own_goal']],['yellows',['yellow']],['reds',['red']]].map(([k,ty])=>`<div class="row"><b>${count(m.home_team_id,ty)}</b><span class="grow" style="text-align:center">${t(k)}</span><b>${count(m.away_team_id,ty)}</b></div>`).join('')}</div>
  <p class="meta"><a href="#/team/${m.home_team_id}">${esc(tname(m.home_team_id))}</a> / <a href="#/team/${m.away_team_id}">${esc(tname(m.away_team_id))}</a></p>`;
},
team(id){
  const x=D.team.get(id);if(!x||!D.comp.has(x.competition_id))return views.matches();
  const ms=D.matches.filter(m=>m.home_team_id===id||m.away_team_id===id);
  const snap=D.standings_snapshots.find(s=>s.competition_id===x.competition_id&&s.active&&s.is_override);
  const rows=snap?snap.rows:computeStandings(tableTeams(x.competition_id),D.matches.filter(m=>m.competition_id===x.competition_id),D.match_events,rules(x.competition_id));
  const i=rows.findIndex(y=>y.team_id===id),sq=D.squad_members.filter(s=>s.team_id===id).sort((a,b)=>(a.shirt_number??999)-(b.shirt_number??999));
  const fx=ms.filter(m=>m.status!=='finished'),rs=ms.filter(m=>m.status==='finished');
  return`<div class="box row">${tlogo(id)}<span class="grow"><b>${esc(tname(id))}</b><br><span class="meta">${t('pos')} ${i+1}، ${rows[i]?.pts??0} ${t('points')}</span></span><button class="iconbtn" data-act="fav" data-v="${id}" aria-pressed="${favs.has(id)}" aria-label="${t(favs.has(id)?'unfav':'fav')}" style="${favs.has(id)?'color:var(--gold-ink)':''}">${icon('star')}</button></div>
  ${fx.length?`<h2>${t('fixtures')}</h2>${fx.map(m=>card(m)).join('')}`:''}${rs.length?`<h2>${t('results')}</h2>${rs.map(m=>card(m)).join('')}`:''}
  <h2>${t('squad')}</h2><div class="box">${sq.length?sq.map(s=>`<a class="row" href="#/player/${s.player_id}">${avatar(s.player_id)}<span class="grow">${esc(D.player.get(s.player_id)?.full_name)}<br><span class="meta">${esc(s.position||'')}</span></span><b>${s.shirt_number??''}</b></a>`).join(''):`<p class="empty">${t('emptySquad')}</p>`}</div>`;
},
player(id){
  const p=D.player.get(id);if(!p)return views.matches();
  const sq=D.squad_members.filter(s=>s.player_id===id&&D.comp.has(s.competition_id));
  const seen=new Set(D.matches.map(m=>m.id)),ev=D.match_events.filter(e=>e.player_id===id&&seen.has(e.match_id)),n=ty=>ev.filter(e=>ty.includes(e.type)).length;
  const ids=new Set([...ev.map(e=>e.match_id),...D.match_events.filter(e=>e.assist_player_id===id).map(e=>e.match_id)]);
  const info=[p.birth_year&&p.details_confirmed&&`${t('age')}: ${new Date().getFullYear()-p.birth_year}`,...sq.map(s=>[s.position&&`${t('position')}: ${s.position}`,s.shirt_number&&`${t('shirt')}: ${s.shirt_number}`].filter(Boolean).join('، '))].filter(Boolean);
  const photo=url(p.photo_url);
  return`${photo?`<a class="pphoto" href="${Photo.full(photo)}" target="_blank" rel="noopener"><img src="${photo}" alt="${esc(p.full_name)}"><span class="meta">${lang==='ar'?'اضغط تشوف الصورة كاملة':'Tap for the full photo'}</span></a>`:''}${!preview&&roles.some(r=>r.role==='owner'||(r.role==='organizer'&&sq.some(s=>s.competition_id===r.competition_id)))?`<p class="acts center"><button type="button" class="btn ghost small" data-a="photoedit" data-v="${id}">${lang==='ar'?(photo?'تعديل الصورة':'ضيف صورة'):(photo?'Edit photo':'Add photo')}</button></p>`:''}<div class="box row">${photo?'':avatar(id)}<span class="grow"><b>${esc(p.full_name)}</b><br>${sq.map(s=>`<a class="meta" href="#/team/${s.team_id}">${esc(tname(s.team_id))}</a>`).join(' ')}<br><span class="meta">${info.map(esc).join('، ')}</span></span></div>
  <div class="box">${[['goals',n(['goal','penalty'])],['assists',D.match_events.filter(e=>e.assist_player_id===id&&seen.has(e.match_id)).length],['yellows',n(['yellow'])],['reds',n(['red'])]].map(([k,v])=>`<div class="row"><span class="grow">${t(k)}</span><b>${v}</b></div>`).join('')}</div>
  <h2>${t('history')}</h2>${D.matches.filter(m=>ids.has(m.id)).map(m=>card(m)).join('')||empty('noData')}`;
},
news(){
  const l=D.news.filter(n=>n.published&&(!n.competition_id||D.comp.has(n.competition_id))).sort((a,b)=>b.pinned-a.pinned||String(b.published_at).localeCompare(String(a.published_at)));
  return l.map(n=>`<article class="box news">${url(n.image_url)?`<img loading="lazy" alt="" src="${url(n.image_url)}">`:''}<h2>${n.pinned?icon('pin'):''}${esc(n.title)}</h2>${D.comp.has(n.competition_id)?`<span class="tag">${esc(cname(D.comp.get(n.competition_id)))}</span>`:''}<p>${esc(n.body).replace(/\n/g,'<br>')}</p>${n.match_id?`<a class="btn ghost" href="#/match/${n.match_id}">${t('matches')}</a> `:''}${n.team_id?`<a class="btn ghost" href="#/team/${n.team_id}">${esc(tname(n.team_id))}</a> `:''}${url(n.facebook_url)?`<a class="btn ghost" href="${url(n.facebook_url)}" target="_blank" rel="noopener">${icon('ext')}Facebook</a>`:''}</article>`).join('')
  ||`<div class="box empty">${t('noNews')}<p><a class="btn" href="${CONFIG.facebook}" target="_blank" rel="noopener">${icon('ext')}${t('fbPage')}</a></p></div>`;
},
register(){
  const open=D.competitions.filter(c=>!c.ended_at&&rules(c.id)?.registration_open);
  if(!open.length)return empty('closed');
  return`<h2>${t('register')}</h2><form class="box" data-form="register">
  <label>${t('teamName')}<input name="team_name" required minlength="2" maxlength="60"></label>
  <label>${t('contact')}<input name="contact_name" required minlength="2" maxlength="60" autocomplete="name"></label>
  <label>${t('phone')}<input name="phone" type="tel" dir="ltr" inputmode="tel" required autocomplete="tel"></label>
  <label>${t('comp')}<select name="competition_id">${open.map(c=>`<option value="${c.id}">${esc(cname(c))}</option>`).join('')}</select></label>
  <label>${t('size')}<input name="squad_size" type="number" min="1" max="40"></label>
  <label>${t('notes')}<textarea name="notes" maxlength="500" rows="3"></textarea></label>
  <button class="btn">${t('send')}</button></form>`;
},
settings(){
  const theme=store.get('theme','system');
  const name=user?`<h2>${Auth.label()}</h2><form class="box" data-form="profile"><label>${Auth.label()}<input name="display_name" required maxlength="60" autocomplete="name" value="${esc(ui.name??profile?.display_name)}"></label><button class="btn">${t('save')}</button></form>`
    :`<p class="box meta">${t('nameSignedOut')} <a class="btn ghost small" href="#/me">${t('signin')}</a></p>`;
  return`${name}
  <h2>${t('lang')}</h2>${seg('lang',[['ar','العربية'],['en','English']],lang)}<h2>${t('theme')}</h2>${seg('theme',[['light',t('light')],['dark',t('dark')],['system',t('system')]],theme)}${skinPicker()}
  <h2>${t('favTeams')}</h2>${favTeams()}`;
},
notifications(){return user?`<h2>${icon('bell')}${t('notifs')}</h2><div id="notifs">${Account.list()}</div>`:views.me()},
help(){
  return`<h2>${t('help')}</h2><div class="box">${t('helpItems').map(x=>`<div class="row">${esc(x)}</div>`).join('')}</div>
  <a class="btn" href="${CONFIG.facebook}" target="_blank" rel="noopener">${icon('ext')}${t('fbPage')}</a> <a class="btn ghost" href="#/register">${icon('plus')}${t('register')}</a>`;
},
me(){
  // Anyone who runs something gets the admin tools and their account on this one page.
  if(user&&isStaff())return App.admin.view('home');
  return`${user?'':Auth.view()}
  <a class="box row" href="#/settings">${icon('gear')}<span class="grow"><b>${t('settings')}</b><br><span class="meta">${t('settingsHint')}</span></span>${icon('next','flip')}</a>
  <a class="btn ghost" href="#/register">${icon('plus')}${t('register')}</a>`;
}};
const favButton=(id,label)=>`<button class="iconbtn fav" data-act="fav" data-v="${id}" aria-pressed="${favs.has(id)}" aria-label="${esc(label)}">${icon('star')}</button>`;
/* Every team of the running competitions, plus any saved favourite from an older one so it can still be removed. */
function favTeams(){
  const groups=D.competitions.map(c=>[cname(c),D.teams.filter(x=>x.competition_id===c.id)]);
  const old=[...favs].map(i=>D.team.get(i)).filter(x=>x&&!D.comp.has(x.competition_id));
  if(old.length)groups.push([t('favs'),old]);
  return groups.filter(([,l])=>l.length).map(([title,l])=>`<div class="box"><div class="meta">${esc(title)}</div>${l.map(x=>`<div class="row"><a class="grow" href="#/team/${x.id}">${esc(tname(x.id))}</a>${favButton(x.id,`${t(favs.has(x.id)?'unfav':'fav')}: ${tname(x.id)}`)}</div>`).join('')}</div>`).join('')||empty('noData');
}
function leaders(comp,types){
  const ids=new Set(D.matches.filter(m=>m.competition_id===comp).map(m=>m.id)),n=new Map();
  for(const e of D.match_events){const p=types?(types.includes(e.type)&&e.player_id):e.assist_player_id;if(p&&ids.has(e.match_id))n.set(p,(n.get(p)||0)+1)}
  return[...n].sort((a,b)=>b[1]-a[1]||(D.player.get(a[0])?.full_name||'').localeCompare(D.player.get(b[0])?.full_name||'','ar'));
}
const avatar=id=>{const p=D.player.get(id);return url(p?.photo_url)?`<img class="avatar" loading="lazy" alt="" src="${url(p.photo_url)}">`:`<span class="avatar" aria-hidden="true">${esc((p?.full_name||'؟')[0])}</span>`};
const leaderList=l=>l.length?`<div class="box">${l.map(([id,n])=>{const s=D.squad_members.find(x=>x.player_id===id&&x.competition_id===ui.comp);return`<a class="row" href="#/player/${id}">${avatar(id)}<span class="grow"><b>${esc(D.player.get(id)?.full_name)}</b><br><span class="meta">${s?esc(tname(s.team_id)):''}</span></span><b>${n}</b></a>`}).join('')}</div>`:empty('noData');

const isStaff=()=>!preview&&roles.some(r=>['owner','organizer','manager'].includes(r.role));
views.admin=()=>{const[,,page,id]=location.hash.split('/');return isStaff()?App.admin.view(page||'home',id):views.me()};
const route=()=>{const[,v='matches',id]=location.hash.split('/');return[views[v]?v:'matches',id]};
/* The uploaded site logo, remembered so the header does not flash the default one. */
function mark(){
  const src=url(D?D.logo:store.get('logo',''));
  let icon=document.querySelector('link[rel=icon]');
  if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.append(icon)}
  icon.href=src||'data:,';
  return src?`<img class="logo" alt="" src="${src}">`:ball;
}
function render(){
  const[v,id]=route(),account=['settings','notifications','help'].includes(v),sub=account||['match','team','player','competition','register','rsvp-team'].includes(v);
  document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
  const head=`<div class="bar">${sub?`<button class="iconbtn" data-act="back" aria-label="${t('back')}">${icon('back','flip')}</button>`:mark()}<h1>${t('brand')}<small>${t('sub')}</small></h1><div class="acct" id="acct"></div></div>`;
  if(head!==header)$('#top').innerHTML=header=head;
  $('#nav').innerHTML=[['matches','cal'],['table','table'],['stats','chart'],['news','news'],['me',!preview&&roles.length?'star':'user']].map(([k,i])=>`<a href="#/${k}" ${(account||v==='admin'?'me':v)===k?'aria-current="page"':''}>${icon(i)}${t(k)}</a>`).join('');
  $('#banner').innerHTML=preview?`<span>${t('previewing')}</span><button class="btn ghost" data-a="preview" data-v="0">${t('exit')}</button>`:'';
  if(needName){$('#nav').innerHTML='';$('#main').innerHTML=Auth.nameView();Account.paint();return}
  const panel=(v==='admin'||v==='me')&&isStaff();
  if(D){scope(panel);$('#main').innerHTML=views[v](id);if(panel)App.admin.after();window.RSVP?.after(v,id)}
  Account.paint();
}
let tid;function toast(k){say(t(k),k==='saved'?1500:undefined)}
function say(text,ms=4000){$('#toast').textContent=text;clearTimeout(tid);tid=setTimeout(()=>$('#toast').textContent='',ms)}
async function session(s){
  const id=s?.user?.id||null;
  if(id===uid)return;
  const first=uid===undefined;uid=id;
  user=s?.user||null;profile=null;ui.name=null;roles=[];preview=false;needName=false;
  if(user){
    const r=await sb.from('user_roles').select('*').eq('user_id',user.id);roles=r.data||[];
    const[p,f]=await Promise.all([sb.from('profiles').select('*').eq('id',user.id).maybeSingle(),sb.from('favourites').select('team_id')]);
    profile=p.data;needName=!p.error&&!p.data?.display_name?.trim();for(const x of f.data||[])favs.add(x.team_id);
    if(favs.size)await sb.from('favourites').upsert([...favs].map(team_id=>({user_id:user.id,team_id})),{onConflict:'user_id,team_id',ignoreDuplicates:true});
    store.set('favs',JSON.stringify([...favs]));
  }
  if(!first||user)await load();
  render();
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b||b.tagName==='SELECT')return;
  const{act,v}=b.dataset;
  if(act==='back'){history.length>1?history.back():location.hash='#/matches';return}
  if(act==='favonly')ui.favOnly=!ui.favOnly;if(act==='filter'){ui.filter=v;ui.day='';ui.cal=false}if(act==='stat')ui.stat=v;
  if(act==='day'){ui.day=v;ui.cal=false;ui.month=null}
  if(act==='cal')ui.cal=!ui.cal;if(act==='month')ui.month=v;
  if(act==='lang'){lang=v;store.set('lang',v);if(user)sb.from('profiles').update({language:v}).eq('id',user.id).then()}
  if(act==='skin'){store.set('skin',v);applySkin(v)}
  if(act==='theme'){store.set('theme',v);if(v==='system')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=v;if(user)sb.from('profiles').update({theme:v}).eq('id',user.id).then()}
  if(act==='pickcomp'){ui.comp=v;render();return}
  if(act==='gotable'){ui.comp=v;location.hash='#/table';return}
  if(act==='fav'){const on=!favs.has(v);on?favs.add(v):favs.delete(v);store.set('favs',JSON.stringify([...favs]));
    if(user)await(on?sb.from('favourites').insert({user_id:user.id,team_id:v}):sb.from('favourites').delete().eq('team_id',v))}
  if(act==='signout'){await sb.auth.signOut();return}
  const held=document.activeElement===b;
  render();
  if(held&&!b.isConnected)$(`#main [data-act="${act}"][data-v="${v}"]`)?.focus();
});
document.addEventListener('input',e=>{if(e.target.name==='display_name')ui.name=e.target.value});
document.addEventListener('change',e=>{if(e.target.dataset.act==='comp'){ui.comp=e.target.value;render()}});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target,kind=f.dataset.form,x=Object.fromEntries(new FormData(f)),btn=e.submitter;
  if(btn)btn.disabled=true;
  try{
    if(kind==='register'){
      x.phone=x.phone.replace(/[\s-]/g,'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
      if(!/^(\+20|0020|0)1[0125]\d{8}$/.test(x.phone))return toast('badPhone');
      x.squad_size=x.squad_size?+x.squad_size:null;
      const{error}=await sb.from('registrations').insert(x);
      if(error)return toast(error.code==='23505'?'dup':'fail');
      f.reset();toast('sent');
    }
    if(kind==='profile'){const{error}=await sb.from('profiles').upsert({id:user.id,display_name:x.display_name.trim()});if(!error){profile={...profile,display_name:x.display_name.trim()};ui.name=null}Account.paint();toast(error?'fail':'saved')}
  }finally{if(btn)btn.disabled=false}
});
addEventListener('hashchange',()=>{ui.name=null;render();scrollTo(0,0)});
window.App={sb,esc,icon,store,card,day,fmtDay,say,render,t,
  named(n){profile={...profile,display_name:n};needName=false;render()},
  async aiParse(text,m){const{data,error}=await sb.functions.invoke('assistant',{body:{mode:'parse',text,match_id:m.id}});if(error||!data?.type)return null;return data},
  today:()=>shift(0),tableTeams,tlogo,reload:async()=>{await load();Account.refresh()},
  views,get D(){return D},get lang(){return lang},get user(){return user},get roles(){return roles},get profile(){return profile},get needName(){return needName},
  get preview(){return preview},set preview(v){preview=v}};
async function boot(){
  render();$('#main').innerHTML='<div class="box empty" aria-busy="true">…</div>';
  try{await Auth.guard(sb,saved);
    // A saved sign-in is applied before the first screen, so the sign-in form never flashes.
    const s=(await sb.auth.getSession()).data.session;
    if(s)await Auth.limit(session(s),20000);else{await Auth.limit(load(),20000);render()}
    sb.auth.onAuthStateChange((_,s)=>setTimeout(()=>session(s),0))}
  catch(err){console.error(err);uid=undefined;$('#main').innerHTML=`<div class="box empty">${t('loadFail')}<p><button class="btn" id="retry">${t('retry')}</button></p></div>`;$('#retry').onclick=boot}
}
document.addEventListener('DOMContentLoaded',boot);
// Refresh while a match is live, without interrupting typing.
setInterval(async()=>{if(!D||document.hidden||location.hash.startsWith('#/admin')||(location.hash.startsWith('#/me')&&isStaff())||!(D.matches.some(m=>m.status==='live')||location.hash.startsWith('#/table'))||document.activeElement?.matches('input,textarea,select'))return;try{await load();render()}catch{}},30000);
})();
