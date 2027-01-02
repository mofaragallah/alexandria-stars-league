alter table public.matches add column live_half smallint not null default 1;
alter table public.match_events add column half smallint not null default 1;
create or replace function public.live_phase(p_match uuid, p_action text) returns void language plpgsql security definer set search_path='' as
$$ begin
  perform private.need_score(p_match);
  if p_action='start' then
    update public.matches set status='live', live_started_at=now(), live_paused_minute=null, live_half=1,
      home_score=coalesce(home_score,0), away_score=coalesce(away_score,0) where id=p_match and status in ('scheduled','postponed');
  elsif p_action='half' then
    update public.matches set live_paused_minute=floor(extract(epoch from now()-live_started_at)/60)::int where id=p_match and status='live' and live_paused_minute is null;
  elsif p_action='resume' then
    update public.matches set live_started_at=now(), live_paused_minute=null, live_half=2 where id=p_match and status='live' and live_paused_minute is not null;
  elsif p_action='finish' then
    update public.matches set status='finished', live_paused_minute=null where id=p_match and status='live';
  end if;
  if not found then raise exception 'الماتش اتغيرت حالته، حدّث الصفحة'; end if;
end $$;
create or replace function public.live_event(p_match uuid, p_id uuid, p_team uuid, p_type public.event_type, p_player uuid, p_assist uuid, p_minute int, p_delete boolean default false)
returns uuid language plpgsql security definer set search_path='' as
$$ declare r uuid := p_id;
begin
  perform private.need_score(p_match);
  perform 1 from public.matches where id=p_match and status='live' for update;
  if not found then raise exception 'الماتش مش لايف'; end if;
  if p_delete then delete from public.match_events where id=p_id and match_id=p_match;
  elsif p_id is null then
    insert into public.match_events(match_id,team_id,type,player_id,assist_player_id,minute,half) values (p_match,p_team,p_type,p_player,p_assist,p_minute,(select live_half from public.matches where id=p_match)) returning id into r;
  else update public.match_events set team_id=p_team,type=p_type,player_id=p_player,assist_player_id=p_assist,minute=p_minute where id=p_id and match_id=p_match;
  end if;
  return r;
end $$;
