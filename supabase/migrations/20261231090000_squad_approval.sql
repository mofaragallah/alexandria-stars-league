-- Squad changes by a team official wait for competition management to approve them.
create table public.squad_requests (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  player_id uuid references public.players on delete cascade,
  kind text not null check (kind in ('add','edit','remove')),
  data jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users on delete set null,
  reviewed_at timestamptz,
  note text check (char_length(note)<=200),
  check (kind='add' or player_id is not null)
);
create unique index squad_requests_one_pending on public.squad_requests (team_id, player_id) where status='pending' and kind<>'add';
create unique index squad_requests_one_pending_add on public.squad_requests (team_id, public.normalize_name(data->>'name')) where status='pending' and kind='add';
alter table public.squad_requests enable row level security;
revoke all on public.squad_requests from anon, authenticated;
grant select on public.squad_requests to authenticated;
create policy read on public.squad_requests for select to authenticated
  using (private.is_admin(competition_id) or private.manages(team_id));
create trigger audit after insert or update or delete on public.squad_requests for each row execute function private.audit();

create function public.request_squad_change(p_team uuid, p_kind text, p_player uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as
$$
declare c uuid; d jsonb := '{}'; cur record; k text; v text; mx int; r uuid;
begin
  -- Lock the team so two requests cannot both take the last place.
  select competition_id into c from public.teams where id=p_team and not archived for update;
  if c is null or not coalesce(private.manages(p_team) or private.is_admin(c), false) then
    raise exception 'permission denied' using errcode='42501';
  end if;
  if p_kind not in ('add','edit','remove') then raise exception 'bad request'; end if;
  if p_kind<>'add' then
    select p.full_name name, s.shirt_number shirt, s.position, p.birth_year, p.photo_url into cur
      from public.squad_members s join public.players p on p.id=s.player_id
      where s.team_id=p_team and s.player_id=p_player;
    if not found then raise exception 'player is not in this squad'; end if;
  end if;
  if p_kind<>'remove' then
    foreach k in array array['name','shirt','position','birth_year','photo_url'] loop
      if p_data ? k then
        v := nullif(btrim(p_data->>k),'');
        if p_kind='add' or v is distinct from (to_jsonb(cur)->>k) then d := d || jsonb_build_object(k, v); end if;
      end if;
    end loop;
    if (p_kind='add' or d ? 'name') and coalesce(char_length(d->>'name'),0) not between 2 and 60 then raise exception 'bad name'; end if;
    if (d->>'shirt')::int not between 1 and 99 then raise exception 'bad shirt number'; end if;
    if (d->>'birth_year')::int not between 1940 and 2025 then raise exception 'bad birth year'; end if;
    if d->>'photo_url' is not null and position('/media/teams/'||p_team::text||'/' in d->>'photo_url')=0 then raise exception 'bad photo'; end if;
    if p_kind='edit' and d='{}' then raise exception 'no change'; end if;
  end if;
  if p_kind='add' then
    if exists(select 1 from public.squad_members s join public.players p on p.id=s.player_id
        where s.team_id=p_team and p.name_key=public.normalize_name(d->>'name')) then
      raise exception 'already in squad' using errcode='23505';
    end if;
    select squad_max into mx from public.competition_rules where competition_id=c order by version desc limit 1;
    if (select count(*) from public.squad_members where team_id=p_team)
       + (select count(*) from public.squad_requests where team_id=p_team and kind='add' and status='pending') >= mx then
      raise exception 'squad is full';
    end if;
  else
    -- A newer request for the same player replaces the waiting one.
    delete from public.squad_requests where team_id=p_team and player_id=p_player and status='pending';
  end if;
  insert into public.squad_requests(competition_id,team_id,player_id,kind,data,requested_by)
    values (c,p_team,case when p_kind='add' then null else p_player end,p_kind,d,(select auth.uid())) returning id into r;
  return r;
end $$;

create function public.cancel_squad_request(p_id uuid) returns void
language plpgsql security definer set search_path='' as
$$
begin
  delete from public.squad_requests where id=p_id and status='pending' and private.manages(team_id);
  if not found then raise exception 'permission denied' using errcode='42501'; end if;
end $$;

create function public.review_squad_request(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path='' as
$$
declare q public.squad_requests; d jsonb; pid uuid; mx int; who text;
begin
  select * into q from public.squad_requests where id=p_id for update;
  if not found or not coalesce(private.is_admin(q.competition_id), false) then
    raise exception 'permission denied' using errcode='42501';
  end if;
  if q.status<>'pending' then raise exception 'already reviewed'; end if;
  if not p_approve and coalesce(btrim(p_note),'')='' then raise exception 'write the reason'; end if;
  d := q.data; pid := q.player_id;
  who := coalesce((select full_name from public.players where id=pid), d->>'name');
  if p_approve then
    perform 1 from public.teams where id=q.team_id for update;
    if q.kind='add' then
      select squad_max into mx from public.competition_rules where competition_id=q.competition_id order by version desc limit 1;
      if (select count(*) from public.squad_members where team_id=q.team_id)>=mx then raise exception 'squad is full'; end if;
      insert into public.players(full_name,name_confirmed,birth_year,details_confirmed,photo_url)
        values (d->>'name',true,(d->>'birth_year')::int,d->>'birth_year' is not null,d->>'photo_url') returning id into pid;
      insert into public.squad_members(competition_id,player_id,team_id,shirt_number,position)
        values (q.competition_id,pid,q.team_id,(d->>'shirt')::int,d->>'position');
    else
      if not exists(select 1 from public.squad_members where team_id=q.team_id and player_id=pid) then
        raise exception 'player is not in this squad';
      end if;
      if q.kind='remove' then
        delete from public.squad_members where team_id=q.team_id and player_id=pid;
      else
        if d ?| array['name','birth_year','photo_url'] then
          update public.players set
            full_name=case when d ? 'name' then d->>'name' else full_name end,
            birth_year=case when d ? 'birth_year' then (d->>'birth_year')::int else birth_year end,
            details_confirmed=case when d ? 'birth_year' then d->>'birth_year' is not null else details_confirmed end,
            photo_url=case when d ? 'photo_url' then d->>'photo_url' else photo_url end
          where id=pid;
        end if;
        update public.squad_members set
          shirt_number=case when d ? 'shirt' then (d->>'shirt')::int else shirt_number end,
          position=case when d ? 'position' then d->>'position' else position end
        where team_id=q.team_id and player_id=pid;
      end if;
    end if;
  end if;
  -- An approved removal keeps its player_id so the history still names the player.
  update public.squad_requests set status=case when p_approve then 'approved' else 'rejected' end,
    player_id=pid, data=d||jsonb_build_object('player',who), note=nullif(btrim(p_note),''),
    reviewed_by=(select auth.uid()), reviewed_at=now() where id=p_id;
  perform private.notify('squad_request',
    case when p_approve then 'اتقبل تعديل القايمة' else 'اترفض تعديل القايمة' end,
    who || coalesce(': '||nullif(btrim(p_note),''),''), q.team_id, null, 'squad:'||p_id);
end $$;

revoke execute on function public.request_squad_change(uuid,text,uuid,jsonb), public.cancel_squad_request(uuid), public.review_squad_request(uuid,boolean,text) from public, anon;
grant execute on function public.request_squad_change(uuid,text,uuid,jsonb), public.cancel_squad_request(uuid), public.review_squad_request(uuid,boolean,text) to authenticated;

-- Direct writes to squads and players are now for competition management only.
alter policy staff_all on public.squad_members using (private.is_admin(competition_id)) with check (private.is_admin(competition_id));
alter policy staff_insert on public.players with check (private.is_any_admin());
alter policy staff_update on public.players
  using (private.is_owner() or exists(select 1 from public.squad_members s where s.player_id=players.id and private.is_admin(s.competition_id)))
  with check (private.is_owner() or exists(select 1 from public.squad_members s where s.player_id=players.id and private.is_admin(s.competition_id)));
-- Overwriting a stored file would change an approved photo without review.
alter policy media_update on storage.objects using (bucket_id='media' and private.is_any_admin()) with check (bucket_id='media' and private.is_any_admin());
