-- Team officials (additive). Phones stay private: no table access, functions only.
create table public.user_contacts (
  user_id uuid primary key references auth.users on delete cascade,
  phone text check (phone ~ '^201[0125][0-9]{8}$'),
  requested_team uuid references public.teams on delete set null,
  created_at timestamptz not null default now()
);
alter table public.user_contacts enable row level security;
revoke all on public.user_contacts from anon, authenticated;

-- Sign-up with account_type=official only records a request; it never grants a role.
-- Bad input is ignored so it can never block creating the account.
create or replace function private.new_user() returns trigger language plpgsql security definer set search_path='' as
$$ declare m jsonb := new.raw_user_meta_data; t uuid;
begin
  insert into public.profiles(id, display_name) values (new.id, left(coalesce(m->>'display_name',''),60)) on conflict do nothing;
  if m->>'account_type' = 'official' and coalesce(m->>'phone','') ~ '^201[0125][0-9]{8}$' then
    select id into t from public.teams where id::text = m->>'team_id' and not archived;
    if t is not null then
      insert into public.user_contacts(user_id, phone, requested_team) values (new.id, m->>'phone', t) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;

-- Same request for someone who signed in with Google/Facebook.
create function public.request_official(p_team uuid, p_phone text) returns void
language plpgsql security definer set search_path='' as
$$ begin
  if (select auth.uid()) is null or not private.is_active() then raise exception 'permission denied' using errcode='42501'; end if;
  if not exists(select 1 from public.teams where id=p_team and not archived) then raise exception 'team not found'; end if;
  insert into public.user_contacts(user_id, phone, requested_team) values ((select auth.uid()), p_phone, p_team)
  on conflict (user_id) do update set phone=excluded.phone, requested_team=excluded.requested_team;
end $$;

-- Owner: the accounts to choose from, this team's official and requesters first.
create function public.team_official_options(p_team uuid)
returns table(id uuid, name text, email text, phone text, is_current boolean, requested boolean)
language plpgsql stable security definer set search_path='' as
$$ begin
  if not private.is_owner() then raise exception 'permission denied' using errcode='42501'; end if;
  return query
  select u.id, coalesce(nullif(p.display_name,''), u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')::text,
    u.email::text, c.phone,
    exists(select 1 from public.user_roles r where r.user_id=u.id and r.role='manager' and r.team_id=p_team),
    coalesce(c.requested_team=p_team, false)
  from auth.users u
  left join public.profiles p on p.id=u.id
  left join public.user_contacts c on c.user_id=u.id
  where u.email is not null and u.email_confirmed_at is not null and coalesce(u.banned_until <= now(), true)
  order by 5 desc, 6 desc, 2;
end $$;

create function public.pending_officials()
returns table(name text, phone text, team_id uuid)
language plpgsql stable security definer set search_path='' as
$$ begin
  if not private.is_owner() then raise exception 'permission denied' using errcode='42501'; end if;
  return query
  select coalesce(p.display_name,'')::text, c.phone, c.requested_team
  from public.user_contacts c join auth.users u on u.id=c.user_id left join public.profiles p on p.id=c.user_id
  where c.requested_team is not null and u.email_confirmed_at is not null
  order by c.created_at;
end $$;

-- Owner: make this account the team's one official, adding the phone if given.
create function public.set_team_official(p_team uuid, p_user uuid, p_phone text default null) returns void
language plpgsql security definer set search_path='' as
$$ declare v_phone text; v_name text;
begin
  if not private.is_owner() then raise exception 'permission denied' using errcode='42501'; end if;
  if not exists(select 1 from public.teams where id=p_team) then raise exception 'team not found'; end if;
  if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception 'account not confirmed'; end if;
  insert into public.user_contacts(user_id, phone) values (p_user, nullif(p_phone,''))
  on conflict (user_id) do update set phone=coalesce(excluded.phone, public.user_contacts.phone),
    requested_team=nullif(public.user_contacts.requested_team, p_team)
  returning phone into v_phone;
  select left(display_name,60) into v_name from public.profiles where id=p_user;
  delete from public.user_roles where role='manager' and team_id=p_team and user_id<>p_user;
  insert into public.user_roles(user_id, role, team_id) values (p_user,'manager',p_team) on conflict do nothing;
  insert into public.team_contacts(team_id, manager_name, manager_phone) values (p_team, nullif(v_name,''), v_phone)
  on conflict (team_id) do update set manager_name=excluded.manager_name, manager_phone=excluded.manager_phone;
end $$;

revoke execute on function public.request_official(uuid,text), public.team_official_options(uuid),
  public.pending_officials(), public.set_team_official(uuid,uuid,text) from public, anon;
grant execute on function public.request_official(uuid,text), public.team_official_options(uuid),
  public.pending_officials(), public.set_team_official(uuid,uuid,text) to authenticated;
