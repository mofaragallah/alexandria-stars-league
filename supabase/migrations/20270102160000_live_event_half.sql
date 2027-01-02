drop function public.live_event(uuid,uuid,uuid,public.event_type,uuid,uuid,int,boolean);
create or replace function public.live_event(p_match uuid, p_id uuid, p_team uuid, p_type public.event_type, p_player uuid, p_assist uuid, p_minute int, p_delete boolean default false, p_half int default null)
returns uuid language plpgsql security definer set search_path='' as
$$ declare r uuid := p_id;
begin
  perform private.need_score(p_match);
  perform 1 from public.matches where id=p_match and status='live' for update;
  if not found then raise exception 'الماتش مش لايف'; end if;
  if p_delete then delete from public.match_events where id=p_id and match_id=p_match;
  elsif p_id is null then
    insert into public.match_events(match_id,team_id,type,player_id,assist_player_id,minute,half) values (p_match,p_team,p_type,p_player,p_assist,p_minute,coalesce(p_half,(select live_half from public.matches where id=p_match))) returning id into r;
  else update public.match_events set team_id=p_team,type=p_type,player_id=p_player,assist_player_id=p_assist,minute=p_minute,half=coalesce(p_half,half) where id=p_id and match_id=p_match;
  end if;
  return r;
end $$;
revoke all on function public.live_event(uuid,uuid,uuid,public.event_type,uuid,uuid,int,boolean,int) from public, anon;
grant execute on function public.live_event(uuid,uuid,uuid,public.event_type,uuid,uuid,int,boolean,int) to authenticated;
