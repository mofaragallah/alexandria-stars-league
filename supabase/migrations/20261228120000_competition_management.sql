-- Competition management: season end, removed teams, and server-side enforcement of hidden competitions.
-- competitions.archived is the existing "hidden from the public" flag. No existing row is changed.
alter table public.competitions add column if not exists ended_at timestamptz;
alter table public.teams add column if not exists archived boolean not null default false;

create or replace function private.comp_visible(c uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.competitions where id=c and not archived)
   or private.is_admin(c)
   or exists(select 1 from public.user_roles r left join public.teams t on t.id=r.team_id
             where r.user_id=(select auth.uid()) and coalesce(t.competition_id,r.competition_id)=c) $$;

create or replace function private.player_visible(p uuid) returns boolean language sql stable security definer set search_path='' as
$$ select not exists(select 1 from public.squad_members s where s.player_id=p)
   or exists(select 1 from public.squad_members s where s.player_id=p and private.comp_visible(s.competition_id))
   or exists(select 1 from public.match_events e join public.matches m on m.id=e.match_id
             where (e.player_id=p or e.assist_player_id=p) and private.comp_visible(m.competition_id)) $$;

create policy hidden on public.competitions as restrictive for select using (not archived or private.comp_visible(id));
create policy hidden on public.competition_rules as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.teams as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.squad_members as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.matches as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.standings_snapshots as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.featured_picks as restrictive for select using (private.comp_visible(competition_id));
create policy hidden on public.match_events as restrictive for select using (private.comp_visible(private.match_comp(match_id)));
create policy hidden on public.lineups as restrictive for select using (private.comp_visible(private.match_comp(match_id)));
create policy hidden on public.news as restrictive for select using (competition_id is null or private.comp_visible(competition_id));
create policy hidden on public.players as restrictive for select using (private.player_visible(id));
create policy open_season on public.registrations as restrictive for insert to anon, authenticated
  with check (exists(select 1 from public.competitions c where c.id=competition_id and not c.archived and c.ended_at is null));

-- Adds a team, or brings back a removed one with the same name. Row level security decides who may.
create or replace function public.add_team(p_comp uuid, p_name text) returns uuid language plpgsql security invoker set search_path='' as
$$
declare v uuid;
begin
  update public.teams set archived=false where competition_id=p_comp and name_key=public.normalize_name(p_name) and archived returning id into v;
  if v is null then insert into public.teams(competition_id,name_ar) values (p_comp,btrim(p_name)) returning id into v; end if;
  return v;
end $$;

-- A team with no history is deleted; a team with matches is only marked removed so results and the table stay right.
create or replace function public.remove_team(p_team uuid) returns text language plpgsql security invoker set search_path='' as
$$
declare c uuid;
begin
  select competition_id into c from public.teams where id=p_team;
  if c is null or not private.is_admin(c) then raise exception 'permission denied' using errcode='42501'; end if;
  if not exists(select 1 from public.matches where home_team_id=p_team or away_team_id=p_team)
     and not exists(select 1 from public.standings_snapshots s where s.competition_id=c and s.rows::text like '%'||p_team::text||'%') then
    begin
      delete from public.squad_members where team_id=p_team;
      delete from public.user_roles where team_id=p_team;
      delete from public.teams where id=p_team;
      return 'deleted';
    exception when foreign_key_violation then null;
    end;
  end if;
  update public.teams set archived=true where id=p_team;
  return 'archived';
end $$;

-- Ends a competition's season and opens the next one (hidden, registration closed).
create or replace function public.new_season(p_comp uuid, p_name_ar text, p_name_en text, p_teams boolean, p_squads boolean)
returns uuid language plpgsql security invoker set search_path='' as
$$
declare old public.competitions; n uuid; t public.teams; nt uuid;
begin
  if not private.is_owner() then raise exception 'permission denied' using errcode='42501'; end if;
  select * into old from public.competitions where id=p_comp for update;
  if not found then raise exception 'competition not found'; end if;
  insert into public.competitions(slug,name_ar,name_en,venue,season,sort,archived)
    values ('c-'||gen_random_uuid(),btrim(p_name_ar),btrim(p_name_en),old.venue,coalesce(old.season,1)+1,old.sort,true) returning id into n;
  insert into public.competition_rules(competition_id,version,squad_min,squad_max,min_age,youth_under,youth_max_squad,youth_max_starters,
      registration_open,points_win,points_draw,tiebreakers,yellows_per_ban,yellow_ban_matches,red_ban_matches,lineup_lock_minutes,max_subs,starters,created_by)
    select n,1,squad_min,squad_max,min_age,youth_under,youth_max_squad,youth_max_starters,false,points_win,points_draw,tiebreakers,
      yellows_per_ban,yellow_ban_matches,red_ban_matches,lineup_lock_minutes,max_subs,starters,(select auth.uid())
    from public.competition_rules where competition_id=p_comp order by version desc limit 1;
  if p_teams then
    for t in select * from public.teams where competition_id=p_comp and not archived loop
      insert into public.teams(competition_id,name_ar,name_en,logo_url) values (n,t.name_ar,t.name_en,t.logo_url) returning id into nt;
      if p_squads then
        insert into public.squad_members(competition_id,player_id,team_id,shirt_number,position)
          select n,player_id,nt,shirt_number,position from public.squad_members where team_id=t.id;
      end if;
      insert into public.user_roles(user_id,role,team_id,competition_id)
        select user_id,role,nt,case when competition_id is null then null else n end from public.user_roles
        where team_id=t.id and role in ('manager','player') on conflict do nothing;
    end loop;
  end if;
  insert into public.user_roles(user_id,role,competition_id)
    select user_id,role,n from public.user_roles where competition_id=p_comp and role='organizer' on conflict do nothing;
  update public.competitions set ended_at=coalesce(ended_at,now()) where id=p_comp;
  return n;
end $$;

revoke execute on function public.add_team(uuid,text), public.remove_team(uuid), public.new_season(uuid,text,text,boolean,boolean) from public, anon;
grant execute on function public.add_team(uuid,text), public.remove_team(uuid), public.new_season(uuid,text,text,boolean,boolean) to authenticated;
grant execute on function private.comp_visible(uuid), private.player_visible(uuid) to anon, authenticated;
