/* Realtime. Inserted by build_night.js at the end of app.js's closure, after night-app.js.
   One channel per signed-in state; only the changed tables are fetched again; polling is the fallback. */
{
const PUBLIC=['competitions','competition_rules','teams','players','squad_members','matches','match_events','standings_snapshots','featured_picks','news','lineups','lineup_players'];
const PRIVATE=['squad_requests','notifications','notification_reads'];
const HOT=['matches','match_events','news','lineups','lineup_players'];
let uid,channel=null,ok=false,joined=false,gen=0,tries=0,retryT=0,flushT=0,flushing=false,hiddenAt=0;
const want=new Set();

/* Same rule as the old polling: never redraw under the admin panel or a form being filled in. */
const busy=()=>!D||location.hash.startsWith('#/admin')||location.hash.startsWith('#/register')||(location.hash.startsWith('#/me')&&isStaff())||!!document.activeElement?.matches('input,textarea,select');
const schedule=(ms=80)=>{if(!flushT)flushT=setTimeout(flush,ms)};
const queue=names=>{names.forEach(n=>want.add(n));schedule()};

const current=n=>n==='competitions'?D.allComps:n==='matches'?D.allMatches:n==='squad_requests'?D.requests:D[n];
const sig=rows=>(rows||[]).map(r=>JSON.stringify(r)).sort().join();
const fetchTable=async n=>{
  if(n!=='squad_requests')return all(n);
  if(!uid)return[];
  const{data,error}=await sb.from(n).select('*').order('created_at',{ascending:false}).limit(200);if(error)throw error;return data;
};
function apply(n,rows){
  if(n==='competitions')D.allComps=rows.sort((a,b)=>a.sort-b.sort);
  else if(n==='matches')D.allMatches=rows.sort((a,b)=>(day(b)||'').localeCompare(day(a)||''));
  else if(n==='squad_requests')D.requests=rows;
  else D[n]=rows;
  if(n==='teams')D.team=new Map(rows.map(x=>[x.id,x]));
  if(n==='players')D.player=new Map(rows.map(x=>[x.id,x]));
  if(n==='match_events'){D.events=new Map();for(const e of rows){if(!D.events.has(e.match_id))D.events.set(e.match_id,[]);D.events.get(e.match_id).push(e)}for(const l of D.events.values())l.sort((a,b)=>(a.half||1)-(b.half||1)||(a.minute??999)-(b.minute??999))}
}
async function flush(){
  flushT=0;
  if(!D){if(want.size)schedule(500);return} // still booting: run once the first load is in
  if(flushing||document.hidden||busy())return;
  if(!want.size)return;
  flushing=true;const names=[...want],data=D;want.clear();let wait=80;
  try{
    const res=await Promise.all(names.map(fetchTable));
    // A full reload or a form opened meanwhile: keep the names and try again.
    if(D!==data||busy())names.forEach(n=>want.add(n));
    else{
      let changed=false;
      names.forEach((n,i)=>{if(sig(res[i])!==sig(current(n))){apply(n,res[i]);changed=true}});
      if(changed){scope(false);render()}
    }
  }catch(e){console.warn('live refresh',e);names.forEach(n=>want.add(n));wait=3000}
  finally{flushing=false;if(want.size&&!busy())schedule(wait)}
}

function drop(){
  ok=false;gen++;clearTimeout(retryT);retryT=0;
  if(channel){sb.removeChannel(channel);channel=null}
}
function connect(){
  drop();
  const mine=gen,ch=sb.channel('live-'+mine);
  for(const table of uid?[...PUBLIC,...PRIVATE]:PUBLIC)
    ch.on('postgres_changes',{event:'*',schema:'public',table},p=>{
      if(mine!==gen)return;
      if(table.startsWith('notification'))window.Account.live(table,p);else queue([table]);
    });
  ch.on('system',{},m=>{
    if(mine!==gen||m.extension!=='postgres_changes')return;
    if(m.status!=='ok')return retry();
    ok=true;tries=0;clearTimeout(retryT);retryT=0;
    // Catch up on whatever changed while nobody was listening.
    queue(joined?[...PUBLIC,...(uid?['squad_requests']:[])]:HOT);window.Account.refresh();joined=true;
  });
  ch.subscribe(s=>{if(mine===gen&&(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'))retry()});
  channel=ch;
}
function retry(){
  ok=false;
  if(retryT)return;
  retryT=setTimeout(()=>{retryT=0;connect()},Math.min(30000,1000*2**tries++)*(.75+Math.random()/2));
}
window.Live={get healthy(){return ok}};
sb.auth.onAuthStateChange((_,s)=>{
  const id=s?.user?.id||null;
  if(id===uid)return; // repeated and token-refresh events keep the same channel
  uid=id;joined=false;setTimeout(connect,0);
});
const resume=()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  if(!channel)return;
  if(!ok){tries=0;connect()}else if(hiddenAt&&Date.now()-hiddenAt>30000)queue(PUBLIC);
  hiddenAt=0;schedule();
};
document.addEventListener('visibilitychange',resume);
addEventListener('online',()=>{if(channel){tries=0;connect()}});
addEventListener('hashchange',()=>schedule());
document.addEventListener('focusout',()=>schedule());
// The live minute still has to tick, without fetching anything.
setInterval(()=>{if(ok&&!document.hidden&&!busy()&&D.matches.some(m=>m.status==='live'))render()},30000);
// Safety net: a row that becomes hidden by access rules sends no event.
setInterval(()=>{if(ok&&!document.hidden){queue(PUBLIC);window.Account.refresh()}},300000);
}
