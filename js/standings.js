// Pure standings calculation. Fair play: yellow = 1, red = 3 (fewer is better).
(function(root){
function tally(teams,matches,events,rules){
  const r=new Map(teams.map(t=>[t.id,{team_id:t.id,name:t.name_ar,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0,fp:0}]));
  const ids=new Set();
  for(const m of matches){
    if(m.status!=='finished'||m.home_score==null||m.away_score==null)continue;
    const h=r.get(m.home_team_id),a=r.get(m.away_team_id);if(!h||!a)continue;
    ids.add(m.id);
    for(const[x,f,g]of[[h,m.home_score,m.away_score],[a,m.away_score,m.home_score]]){
      x.p++;x.gf+=f;x.ga+=g;
      if(f>g){x.w++;x.pts+=rules.points_win}else if(f===g){x.d++;x.pts+=rules.points_draw}else x.l++;
    }
  }
  for(const e of events)if(ids.has(e.match_id)&&r.has(e.team_id)){if(e.type==='yellow')r.get(e.team_id).fp+=1;if(e.type==='red')r.get(e.team_id).fp+=3}
  return r;
}
function compute(teams,matches,events,rules){
  const rows=[...tally(teams,matches,events,rules).values()];
  const keys=['pts',...rules.tiebreakers];
  function order(group,i){
    if(group.length<2||i>=keys.length)return group.sort((a,b)=>a.name.localeCompare(b.name,'ar'));
    const k=keys[i];let score;
    if(k==='head_to_head'){
      const set=new Set(group.map(x=>x.team_id));
      const mini=tally(teams.filter(t=>set.has(t.id)),matches.filter(m=>set.has(m.home_team_id)&&set.has(m.away_team_id)),[],rules);
      score=x=>{const m=mini.get(x.team_id);return m.pts*1e6+(m.gf-m.ga)*1e3+m.gf};
    }else score={pts:x=>x.pts,goal_difference:x=>x.gf-x.ga,goals_for:x=>x.gf,fair_play:x=>-x.fp}[k]||(()=>0);
    const buckets=new Map();
    for(const x of group){const s=score(x);if(!buckets.has(s))buckets.set(s,[]);buckets.get(s).push(x)}
    return[...buckets.keys()].sort((a,b)=>b-a).flatMap(s=>order(buckets.get(s),i+1));
  }
  // Teams that have not played sit below teams that have.
  return[...order(rows.filter(x=>x.p),0),...rows.filter(x=>!x.p).sort((a,b)=>a.name.localeCompare(b.name,'ar'))];
}
root.computeStandings=compute;
if(typeof module!=='undefined')module.exports=compute;
})(typeof window!=='undefined'?window:globalThis);
