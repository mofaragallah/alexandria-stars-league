
-- role helpers (not exposed through the API)
create function private.is_owner() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='owner') $$;
create function private.is_admin(c uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and (role='owner' or (role='organizer' and competition_id=c))) $$;
create function private.is_any_admin() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role in ('owner','organizer')) $$;
create function private.manages(t uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='manager' and team_id=t) $$;
create function private.team_comp(t uuid) returns uuid language sql stable security definer set search_path='' as
$$ select competition_id from public.teams where id=t $$;
create function private.match_comp(m uuid) returns uuid language sql stable security definer set search_path='' as
$$ select competition_id from public.matches where id=m $$;

-- optimistic concurrency: clients update with .eq('version', v)
create function private.bump_version() returns trigger language plpgsql set search_path='' as
$$ begin new.version := old.version + 1; new.updated_at := now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['competitions','teams','players','matches','standings_snapshots','news','lineups'] loop
    execute format('create trigger bump before update on public.%I for each row execute function private.bump_version()', t);
  end loop;
end $$;

create function private.audit() returns trigger language plpgsql security definer set search_path='' as
$$ begin
  insert into public.audit_log(actor, table_name, action, before, after)
  values ((select auth.uid()), tg_table_name, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['competition_rules','teams','squad_members','matches','match_events','standings_snapshots','user_roles','lineups'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

create function private.new_user() returns trigger language plpgsql security definer set search_path='' as
$$ begin
  insert into public.profiles(id, display_name) values (new.id, left(coalesce(new.raw_user_meta_data->>'display_name',''),60)) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user after insert on auth.users for each row execute function private.new_user();

create function private.check_event() returns trigger language plpgsql set search_path='' as
$$ begin
  if not exists (select 1 from public.matches m where m.id=new.match_id and new.team_id in (m.home_team_id,m.away_team_id)) then
    raise exception 'team is not part of this match';
  end if;
  return new;
end $$;
create trigger check_event before insert or update on public.match_events for each row execute function private.check_event();

create function private.lineup_locked(m uuid) returns boolean language sql stable security definer set search_path='' as
$$ select coalesce(now() >= mt.kickoff_at - make_interval(mins => coalesce((select r.lineup_lock_minutes from public.competition_rules r where r.competition_id=mt.competition_id order by r.version desc limit 1),30)), false)
   from public.matches mt where mt.id=m $$;

create function private.check_lineup() returns trigger language plpgsql set search_path='' as
$$ declare uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.matches m where m.id=new.match_id and new.team_id in (m.home_team_id,m.away_team_id)) then
    raise exception 'team is not part of this match';
  end if;
  if uid is null then return new; end if;
  if private.lineup_locked(new.match_id) and not private.is_owner() then raise exception 'lineup is locked'; end if;
  if new.status in ('approved','rejected') and (tg_op='INSERT' or old.status is distinct from new.status) then
    if not private.is_admin(private.match_comp(new.match_id)) then raise exception 'only an admin can review'; end if;
    if tg_op='INSERT' or old.submitted_by = uid then raise exception 'cannot approve your own submission'; end if;
    new.reviewed_by := uid;
  end if;
  if new.status='submitted' and (tg_op='INSERT' or old.status <> 'submitted') then new.submitted_by := uid;
  elsif tg_op='UPDATE' then new.submitted_by := old.submitted_by;
  else new.submitted_by := null; end if;
  return new;
end $$;
create trigger check_lineup before insert or update on public.lineups for each row execute function private.check_lineup();

create function private.can_edit_lineup(l uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.lineups x where x.id=l
     and (private.is_owner() or not private.lineup_locked(x.match_id))
     and (private.is_admin(private.match_comp(x.match_id)) or (private.manages(x.team_id) and x.status in ('draft','rejected')))) $$;

revoke all on all functions in schema private from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_owner(), private.is_admin(uuid), private.is_any_admin(), private.manages(uuid), private.team_comp(uuid), private.match_comp(uuid), private.lineup_locked(uuid), private.can_edit_lineup(uuid) to anon, authenticated;

-- RLS on everything
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.competitions, public.competition_rules, public.teams, public.players, public.squad_members, public.matches, public.match_events, public.standings_snapshots, public.featured_picks, public.news, public.lineups, public.lineup_players to anon, authenticated;
grant insert, update, delete on public.competitions, public.teams, public.players, public.squad_members, public.matches, public.match_events, public.standings_snapshots, public.featured_picks, public.news, public.lineups, public.lineup_players, public.user_roles, public.favourites to authenticated;
grant insert on public.competition_rules to authenticated;
grant select on public.user_roles, public.favourites, public.profiles, public.registrations, public.notifications, public.notification_reads, public.audit_log to authenticated;
grant insert, update on public.profiles to authenticated;
grant insert (team_name, contact_name, phone, competition_id, squad_size, notes) on public.registrations to anon, authenticated;
grant update (status, reviewed_by) on public.registrations to authenticated;
grant insert on public.notifications, public.notification_reads to authenticated;

create policy read on public.competitions for select using (true);
create policy read on public.competition_rules for select using (true);
create policy read on public.teams for select using (true);
create policy read on public.players for select using (true);
create policy read on public.squad_members for select using (true);
create policy read on public.matches for select using (true);
create policy read on public.match_events for select using (true);
create policy read on public.standings_snapshots for select using (true);
create policy read on public.featured_picks for select using (true);
create policy read on public.news for select using (published or private.is_any_admin());

create policy owner_all on public.competitions for all to authenticated using (private.is_owner()) with check (private.is_owner());
create policy owner_insert on public.competition_rules for insert to authenticated with check (private.is_owner() and created_by = (select auth.uid()));
create policy admin_all on public.teams for all to authenticated using (private.is_admin(competition_id)) with check (private.is_admin(competition_id));
create policy admin_all on public.matches for all to authenticated using (private.is_admin(competition_id)) with check (private.is_admin(competition_id));
create policy admin_all on public.match_events for all to authenticated using (private.is_admin(private.match_comp(match_id))) with check (private.is_admin(private.match_comp(match_id)));
create policy admin_all on public.standings_snapshots for all to authenticated using (private.is_admin(competition_id)) with check (private.is_admin(competition_id));
create policy admin_all on public.featured_picks for all to authenticated using (private.is_admin(competition_id)) with check (private.is_admin(competition_id));
create policy admin_all on public.news for all to authenticated
  using (private.is_owner() or (competition_id is not null and private.is_admin(competition_id)))
  with check (private.is_owner() or (competition_id is not null and private.is_admin(competition_id)));

create policy staff_all on public.squad_members for all to authenticated
  using (private.is_admin(competition_id) or private.manages(team_id))
  with check (private.is_admin(competition_id) or private.manages(team_id));
create policy staff_insert on public.players for insert to authenticated
  with check (private.is_any_admin() or exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='manager'));
create policy staff_update on public.players for update to authenticated
  using (private.is_owner() or exists(select 1 from public.squad_members s where s.player_id=players.id and (private.is_admin(s.competition_id) or private.manages(s.team_id))))
  with check (private.is_owner() or exists(select 1 from public.squad_members s where s.player_id=players.id and (private.is_admin(s.competition_id) or private.manages(s.team_id))));
create policy owner_delete on public.players for delete to authenticated using (private.is_owner());

create policy read on public.lineups for select using (status='approved' or private.is_admin(private.match_comp(match_id)) or private.manages(team_id));
create policy staff_insert on public.lineups for insert to authenticated with check (private.is_admin(private.match_comp(match_id)) or (private.manages(team_id) and status in ('draft','submitted')));
create policy staff_update on public.lineups for update to authenticated
  using (private.is_admin(private.match_comp(match_id)) or (private.manages(team_id) and status <> 'approved'))
  with check (private.is_admin(private.match_comp(match_id)) or (private.manages(team_id) and status in ('draft','submitted')));
create policy admin_delete on public.lineups for delete to authenticated using (private.is_admin(private.match_comp(match_id)));
create policy read on public.lineup_players for select using (exists(select 1 from public.lineups l where l.id=lineup_id));
create policy staff_all on public.lineup_players for all to authenticated using (private.can_edit_lineup(lineup_id)) with check (private.can_edit_lineup(lineup_id));

create policy own_or_owner_read on public.user_roles for select to authenticated using (user_id=(select auth.uid()) or private.is_owner());
create policy owner_write on public.user_roles for all to authenticated using (private.is_owner()) with check (private.is_owner());

create policy own on public.profiles for all to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy own on public.favourites for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create policy public_submit on public.registrations for insert to anon, authenticated with check (status='pending' and reviewed_by is null);
create policy admin_read on public.registrations for select to authenticated using (private.is_admin(competition_id));
create policy admin_review on public.registrations for update to authenticated using (private.is_admin(competition_id)) with check (private.is_admin(competition_id) and reviewed_by=(select auth.uid()));

create policy read_mine on public.notifications for select to authenticated using (user_id=(select auth.uid()) or (team_id is not null and private.manages(team_id)) or (user_id is null and team_id is null));
create policy send on public.notifications for insert to authenticated with check (
  private.is_owner() or (team_id is not null and private.is_admin(private.team_comp(team_id))));
create policy own on public.notification_reads for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy owner_read on public.audit_log for select to authenticated using (private.is_owner());
-- assistant_* tables: no grants, no policies (service role only)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media','media',true, 3145728, array['image/jpeg','image/png','image/webp']) on conflict do nothing;
create function private.can_upload(path text) returns boolean language sql stable security definer set search_path='' as
$$ select private.is_any_admin() or exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='manager' and path like 'teams/'||r.team_id||'/%') $$;
revoke all on function private.can_upload(text) from public;
grant execute on function private.can_upload(text) to authenticated;
create policy media_read on storage.objects for select to authenticated using (bucket_id='media' and private.can_upload(name));
create policy media_insert on storage.objects for insert to authenticated with check (bucket_id='media' and private.can_upload(name));
create policy media_update on storage.objects for update to authenticated using (bucket_id='media' and private.can_upload(name)) with check (bucket_id='media' and private.can_upload(name));

