-- Quick-RSVP (additive). No direct table access: everything goes through the functions below.
alter table public.matches add column if not exists rsvp_deadline timestamptz;
alter table public.matches add column if not exists min_players_required int not null default 11 check (min_players_required between 1 and 40);

-- Phones live apart from teams, because teams is publicly readable.
create table public.team_contacts (
  team_id uuid primary key references public.teams on delete cascade,
  manager_name text check (char_length(manager_name) <= 60),
  manager_phone text check (manager_phone ~ '^201[0125][0-9]{8}$')
);
create table public.rsvp_links (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text,'-',''),
  is_active boolean not null default true,
  is_locked boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, team_id)
);
create table public.match_rsvps (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  player_id uuid not null references public.players on delete cascade,
  status text not null default 'pending' check (status in ('going','declined','maybe','pending')),
  reason_tag text check (reason_tag in ('work','travel','injury','family','other')),
  reason_note text check (char_length(reason_note) <= 140),
  updated_by text not null check (updated_by in ('player_link','team_manager','admin')),
  updated_at timestamptz not null default now(),
  unique (match_id, player_id)
);
alter table public.team_contacts enable row level security;
alter table public.rsvp_links enable row level security;
alter table public.match_rsvps enable row level security;
revoke all on public.team_contacts, public.rsvp_links, public.match_rsvps from anon, authenticated;

create function private.rsvp_role(m uuid, t uuid) returns text language sql stable security definer set search_path='' as
$$ select case
     when not exists(select 1 from public.matches x where x.id=m and t in (x.home_team_id,x.away_team_id)) then null
     when private.is_admin(private.match_comp(m)) then 'admin'
     when private.manages(t) then 'team_manager' end $$;

create function private.rsvp_closed(m uuid, t uuid) returns boolean language sql stable security definer set search_path='' as
$$ select x.status not in ('scheduled','postponed')
       or coalesce(now() >= coalesce(x.rsvp_deadline, x.kickoff_at), false)
       or coalesce((select l.is_locked from public.rsvp_links l where l.match_id=m and l.team_id=t), false)
   from public.matches x where x.id=m $$;

-- Squad with statuses. Reasons only when p_full.
create function private.rsvp_data(m uuid, t uuid, p_full boolean) returns jsonb language sql stable security definer set search_path='' as
$$ select jsonb_build_object(
    'closed', private.rsvp_closed(m,t),
    'deadline', coalesce(x.rsvp_deadline, x.kickoff_at),
    'min', x.min_players_required,
    'players', coalesce((select jsonb_agg(
        jsonb_build_object('id',p.id,'name',p.full_name,'shirt',s.shirt_number,'status',coalesce(r.status,'pending'))
        || case when p_full then jsonb_build_object('tag',r.reason_tag,'note',r.reason_note,'by',r.updated_by,'at',r.updated_at) else '{}'::jsonb end
        order by s.shirt_number nulls last, p.full_name)
      from public.squad_members s join public.players p on p.id=s.player_id
      left join public.match_rsvps r on r.match_id=m and r.player_id=p.id and r.team_id=t
      where s.team_id=t), '[]'::jsonb))
  from public.matches x where x.id=m $$;

create function private.rsvp_save(m uuid, t uuid, p uuid, p_status text, p_tag text, p_note text, p_by text) returns void
language plpgsql security definer set search_path='' as
$$ begin
  if not exists(select 1 from public.squad_members where team_id=t and player_id=p) then raise exception 'player not in squad'; end if;
  insert into public.match_rsvps(match_id,team_id,player_id,status,reason_tag,reason_note,updated_by)
  values (m,t,p,p_status, case when p_status='declined' then p_tag end, case when p_status='declined' then nullif(btrim(p_note),'') end, p_by)
  on conflict (match_id,player_id) do update set team_id=excluded.team_id, status=excluded.status,
    reason_tag=excluded.reason_tag, reason_note=excluded.reason_note, updated_by=excluded.updated_by, updated_at=now();
end $$;

-- Player link: every call checks match, team and token together.
create function public.rsvp_open(p_match uuid, p_team uuid, p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as
$$ begin
  if not exists(select 1 from public.rsvp_links where match_id=p_match and team_id=p_team and token=p_token
      and is_active and coalesce(expires_at > now(), true)) then raise exception 'bad link' using errcode='42501'; end if;
  return private.rsvp_data(p_match,p_team,false);
end $$;

create function public.rsvp_answer(p_match uuid, p_team uuid, p_token text, p_player uuid, p_status text, p_tag text default null, p_note text default null)
returns void language plpgsql security definer set search_path='' as
$$ begin
  perform public.rsvp_open(p_match,p_team,p_token);
  if private.rsvp_closed(p_match,p_team) then raise exception 'closed'; end if;
  if p_status not in ('going','declined','maybe') then raise exception 'bad status'; end if;
  perform private.rsvp_save(p_match,p_team,p_player,p_status,p_tag,p_note,'player_link');
end $$;

-- Staff (team manager or competition admin).
create function public.rsvp_board(p_match uuid, p_team uuid) returns jsonb
language plpgsql security definer set search_path='' as
$$ begin
  if private.rsvp_role(p_match,p_team) is null then raise exception 'permission denied' using errcode='42501'; end if;
  insert into public.rsvp_links(match_id,team_id) values (p_match,p_team) on conflict (match_id,team_id) do nothing;
  return private.rsvp_data(p_match,p_team,true) || (select jsonb_build_object(
      'token',l.token,'locked',l.is_locked,'admin',private.rsvp_role(p_match,p_team)='admin',
      'manager',c.manager_name,'phone',c.manager_phone)
    from public.rsvp_links l left join public.team_contacts c on c.team_id=l.team_id
    where l.match_id=p_match and l.team_id=p_team);
end $$;

create function public.rsvp_set(p_match uuid, p_team uuid, p_player uuid, p_status text, p_tag text default null, p_note text default null)
returns void language plpgsql security definer set search_path='' as
$$ declare r text := private.rsvp_role(p_match,p_team);
begin
  if r is null then raise exception 'permission denied' using errcode='42501'; end if;
  perform private.rsvp_save(p_match,p_team,p_player,p_status,p_tag,p_note,r);
end $$;

create function public.rsvp_lock(p_match uuid, p_team uuid, p_locked boolean) returns void
language plpgsql security definer set search_path='' as
$$ begin
  if private.rsvp_role(p_match,p_team) is null then raise exception 'permission denied' using errcode='42501'; end if;
  update public.rsvp_links set is_locked=p_locked where match_id=p_match and team_id=p_team;
end $$;

create function public.rsvp_settings(p_match uuid, p_team uuid, p_deadline timestamptz, p_min int, p_name text, p_phone text) returns void
language plpgsql security definer set search_path='' as
$$ begin
  if not coalesce(private.rsvp_role(p_match,p_team)='admin', false) then raise exception 'permission denied' using errcode='42501'; end if;
  update public.matches set rsvp_deadline=p_deadline, min_players_required=p_min where id=p_match;
  insert into public.team_contacts values (p_team, nullif(btrim(p_name),''), nullif(p_phone,''))
  on conflict (team_id) do update set manager_name=excluded.manager_name, manager_phone=excluded.manager_phone;
end $$;

revoke all on function private.rsvp_role(uuid,uuid), private.rsvp_closed(uuid,uuid), private.rsvp_data(uuid,uuid,boolean), private.rsvp_save(uuid,uuid,uuid,text,text,text,text) from public;
revoke execute on function public.rsvp_open(uuid,uuid,text), public.rsvp_answer(uuid,uuid,text,uuid,text,text,text),
  public.rsvp_board(uuid,uuid), public.rsvp_set(uuid,uuid,uuid,text,text,text), public.rsvp_lock(uuid,uuid,boolean),
  public.rsvp_settings(uuid,uuid,timestamptz,int,text,text) from public, anon, authenticated;
grant execute on function public.rsvp_open(uuid,uuid,text), public.rsvp_answer(uuid,uuid,text,uuid,text,text,text) to anon, authenticated;
grant execute on function public.rsvp_board(uuid,uuid), public.rsvp_set(uuid,uuid,uuid,text,text,text), public.rsvp_lock(uuid,uuid,boolean),
  public.rsvp_settings(uuid,uuid,timestamptz,int,text,text) to authenticated;
