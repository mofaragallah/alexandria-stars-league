-- Live match management: per-match operators. All operator writes go through these functions.
create table public.match_operators (
  match_id uuid not null references public.matches on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id));
alter table public.match_operators enable row level security;
grant select on public.match_operators to authenticated;
create policy own on public.match_operators for select to authenticated
  using (user_id=(select auth.uid()) or private.is_admin(private.match_comp(match_id)));
alter table public.matches add column if not exists live_paused_minute int;

create function private.can_score(m uuid) returns boolean language sql stable security definer set search_path='' as
$$ select private.is_admin(private.match_comp(m)) or exists(select 1 from public.match_operators where match_id=m and user_id=(select auth.uid())) $$;
create function private.need_score(m uuid) returns void language plpgsql set search_path='' as
$$ begin if not coalesce(private.can_score(m),false) then raise exception 'permission denied' using errcode='42501'; end if; end $$;

create function public.live_operator(p_match uuid, p_email text default null, p_remove uuid default null)
returns table(user_id uuid, email text) language plpgsql security definer set search_path='' as
$$ #variable_conflict use_column
declare u uuid;
begin
  if not coalesce(private.is_admin(private.match_comp(p_match)),false) then raise exception 'permission denied' using errcode='42501'; end if;
  if p_email is not null then
    select a.id into u from auth.users a where lower(a.email)=lower(btrim(p_email)) and a.email_confirmed_at is not null;
    if u is null then raise exception 'مفيش حساب متأكد بالإيميل ده'; end if;
    insert into public.match_operators values (p_match,u) on conflict do nothing;
  end if;
  if p_remove is not null then delete from public.match_operators o where o.match_id=p_match and o.user_id=p_remove; end if;
  return query select o.user_id, a.email::text from public.match_operators o join auth.users a on a.id=o.user_id where o.match_id=p_match;
end $$;

create function public.live_phase(p_match uuid, p_action text) returns void language plpgsql security definer set search_path='' as
$$ begin
  perform private.need_score(p_match);
  if p_action='start' then
    update public.matches set status='live', live_started_at=now(), live_paused_minute=null,
      home_score=coalesce(home_score,0), away_score=coalesce(away_score,0) where id=p_match and status in ('scheduled','postponed');
  elsif p_action='half' then
    update public.matches set live_paused_minute=floor(extract(epoch from now()-live_started_at)/60)::int where id=p_match and status='live' and live_paused_minute is null;
  elsif p_action='resume' then
    update public.matches set live_started_at=now()-make_interval(mins=>live_paused_minute), live_paused_minute=null where id=p_match and status='live' and live_paused_minute is not null;
  elsif p_action='finish' then
    update public.matches set status='finished', live_paused_minute=null where id=p_match and status='live';
  end if;
  if not found then raise exception 'الماتش اتغيرت حالته، حدّث الصفحة'; end if;
end $$;

-- p_id null = new event; p_delete removes it. Only while the match is live.
create function public.live_event(p_match uuid, p_id uuid, p_team uuid, p_type public.event_type, p_player uuid, p_assist uuid, p_minute int, p_delete boolean default false)
returns uuid language plpgsql security definer set search_path='' as
$$ declare r uuid := p_id;
begin
  perform private.need_score(p_match);
  perform 1 from public.matches where id=p_match and status='live' for update;
  if not found then raise exception 'الماتش مش لايف'; end if;
  if p_delete then delete from public.match_events where id=p_id and match_id=p_match;
  elsif p_id is null then
    insert into public.match_events(match_id,team_id,type,player_id,assist_player_id,minute) values (p_match,p_team,p_type,p_player,p_assist,p_minute) returning id into r;
  else update public.match_events set team_id=p_team,type=p_type,player_id=p_player,assist_player_id=p_assist,minute=p_minute where id=p_id and match_id=p_match;
  end if;
  return r;
end $$;
revoke all on function public.live_operator(uuid,text,uuid), public.live_phase(uuid,text), public.live_event(uuid,uuid,uuid,public.event_type,uuid,uuid,int,boolean) from public, anon;
grant execute on function public.live_operator(uuid,text,uuid), public.live_phase(uuid,text), public.live_event(uuid,uuid,uuid,public.event_type,uuid,uuid,int,boolean) to authenticated;
grant execute on function private.can_score(uuid), private.need_score(uuid) to authenticated;
