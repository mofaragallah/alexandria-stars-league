-- Suspension state: matches still to be served by each carded player of a team, just before `before_match` (null = next match).
create or replace function public.ban_state(team uuid, before_match uuid default null)
returns table(player_id uuid, remaining int)
language plpgsql stable security invoker set search_path = '' as $$
declare m record; r record; c record; bans jsonb := '{}'; yel jsonb := '{}'; k text; b int; y int; comp uuid;
begin
  select t.competition_id into comp from public.teams t where t.id = ban_state.team;
  select * into r from public.competition_rules x where x.competition_id = comp order by x.version desc limit 1;
  if not found then return; end if;
  for m in
    select x.id, x.status from public.matches x
    where ban_state.team in (x.home_team_id, x.away_team_id) and x.status not in ('cancelled','postponed')
    order by coalesce(x.match_date, (x.kickoff_at at time zone 'Africa/Cairo')::date,
                      case when x.status in ('finished','live') then '-infinity'::date else 'infinity'::date end),
             x.kickoff_at nulls first, x.legacy_id nulls last, x.id
  loop
    exit when m.id = before_match;
    for k, b in select j.key, j.value::int from jsonb_each_text(bans) j loop
      if b > 0 then bans := jsonb_set(bans, array[k], to_jsonb(b - 1)); end if;
    end loop;
    if m.status in ('finished','live') then
      for c in select e.player_id pid, count(*) filter (where e.type='yellow') ys, count(*) filter (where e.type='red') rs
               from public.match_events e
               where e.match_id = m.id and e.team_id = ban_state.team and e.player_id is not null and e.type in ('yellow','red')
               group by e.player_id
      loop
        k := c.pid::text;
        y := coalesce((yel->>k)::int, 0) + c.ys;
        b := coalesce((bans->>k)::int, 0) + c.rs * r.red_ban_matches;
        if r.yellows_per_ban > 0 then
          b := b + (y / r.yellows_per_ban) * r.yellow_ban_matches;
          y := y % r.yellows_per_ban;
        end if;
        yel := jsonb_set(yel, array[k], to_jsonb(y));
        bans := jsonb_set(bans, array[k], to_jsonb(b));
      end loop;
    end if;
  end loop;
  return query select j.key::uuid, j.value::int from jsonb_each_text(bans) j where j.value::int > 0;
end $$;
grant execute on function public.ban_state(uuid,uuid) to anon, authenticated;

create or replace function public.lineup_errors(lineup uuid) returns text[]
language plpgsql stable security invoker set search_path = '' as $$
declare l record; r record; errs text[] := '{}'; n_start int; n_sub int; yr int := extract(year from now())::int; x record;
begin
  select lu.*, mt.competition_id comp into l from public.lineups lu join public.matches mt on mt.id = lu.match_id where lu.id = lineup;
  if not found then return errs; end if;
  select * into r from public.competition_rules c where c.competition_id = l.comp order by c.version desc limit 1;
  select count(*) filter (where is_starter), count(*) filter (where not is_starter) into n_start, n_sub
    from public.lineup_players where lineup_id = lineup;
  if n_start <> r.starters then errs := errs || format('الأساسيين لازم %s (دلوقتي %s)', r.starters, n_start); end if;
  if n_sub > r.max_subs then errs := errs || format('الاحتياطي أقصاه %s', r.max_subs); end if;
  for x in select p.full_name from public.lineup_players lp join public.players p on p.id = lp.player_id
           where lp.lineup_id = lineup and not exists (select 1 from public.squad_members s where s.player_id = lp.player_id and s.team_id = l.team_id)
  loop errs := errs || format('%s مش في قايمة الفريق', x.full_name); end loop;
  for x in select p.full_name from public.lineup_players lp join public.players p on p.id = lp.player_id
           join public.ban_state(l.team_id, l.match_id) b on b.player_id = lp.player_id where lp.lineup_id = lineup
  loop errs := errs || format('%s موقوف', x.full_name); end loop;
  if r.min_age is not null then
    for x in select p.full_name from public.lineup_players lp join public.players p on p.id = lp.player_id
             where lp.lineup_id = lineup and p.details_confirmed and p.birth_year is not null and yr - p.birth_year < r.min_age
    loop errs := errs || format('%s أصغر من %s سنة', x.full_name, r.min_age); end loop;
  end if;
  if r.youth_under is not null and r.youth_max_starters is not null then
    select count(*) into n_start from public.lineup_players lp join public.players p on p.id = lp.player_id
      where lp.lineup_id = lineup and lp.is_starter and p.details_confirmed and yr - p.birth_year < r.youth_under;
    if n_start > r.youth_max_starters then errs := errs || format('تحت %s سنة أقصاهم %s أساسيين', r.youth_under, r.youth_max_starters); end if;
  end if;
  if l.captain_id is not null and not exists (select 1 from public.lineup_players lp where lp.lineup_id = lineup and lp.player_id = l.captain_id and lp.is_starter)
    then errs := errs || 'الكابتن لازم يكون من الأساسيين'::text; end if;
  return errs;
end $$;
revoke execute on function public.lineup_errors(uuid) from public, anon;
grant execute on function public.lineup_errors(uuid) to authenticated;

create or replace function private.validate_lineup() returns trigger language plpgsql set search_path = '' as $$
declare errs text[];
begin
  if new.status in ('submitted','approved') and old.status is distinct from new.status then
    errs := public.lineup_errors(new.id);
    if cardinality(errs) > 0 then raise exception '%', array_to_string(errs, '، '); end if;
  end if;
  return new;
end $$;
create or replace trigger validate_lineup before update on public.lineups for each row execute function private.validate_lineup();
create or replace function private.no_direct_submit() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'draft' and (select auth.uid()) is not null then raise exception 'save the lineup as a draft first'; end if;
  return new;
end $$;
create or replace trigger no_direct_submit before insert on public.lineups for each row execute function private.no_direct_submit();

create or replace function private.live_score() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('DELETE','UPDATE') and old.type in ('goal','penalty','own_goal') then
    update public.matches m set
      home_score = case when old.team_id = m.home_team_id then greatest(coalesce(m.home_score,0)-1,0) else m.home_score end,
      away_score = case when old.team_id = m.away_team_id then greatest(coalesce(m.away_score,0)-1,0) else m.away_score end
    where m.id = old.match_id and m.status = 'live';
  end if;
  if tg_op in ('INSERT','UPDATE') and new.type in ('goal','penalty','own_goal') then
    update public.matches m set
      home_score = coalesce(m.home_score,0) + (new.team_id = m.home_team_id)::int,
      away_score = coalesce(m.away_score,0) + (new.team_id = m.away_team_id)::int
    where m.id = new.match_id and m.status = 'live';
  end if;
  return null;
end $$;
create or replace trigger live_score after insert or update or delete on public.match_events for each row execute function private.live_score();

create or replace function private.notify(k text, title text, body text, team uuid, match uuid, dedupe text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(kind, title, body, team_id, match_id, dedupe_key)
  values (k, title, body, team, match, dedupe) on conflict (dedupe_key) do nothing $$;
revoke execute on function private.notify(text,text,text,uuid,uuid,text) from public;

create or replace function private.match_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare h text; a text; pair text; p record; t uuid; rem int;
begin
  select name_ar into h from public.teams where id = new.home_team_id;
  select name_ar into a from public.teams where id = new.away_team_id;
  pair := h || ' × ' || a;
  if tg_op = 'INSERT' then
    if new.status = 'scheduled' then perform private.notify('match_scheduled','ماتش جديد', pair || coalesce(' يوم ' || new.match_date, ''), null, new.id, 'new:' || new.id); end if;
    return null;
  end if;
  if new.status = 'postponed' and old.status <> 'postponed' then
    perform private.notify('match_postponed','ماتش اتأجل', pair, null, new.id, 'postponed:' || new.id || ':' || new.version);
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify('match_cancelled','ماتش اتلغى', pair, null, new.id, 'cancelled:' || new.id);
  elsif new.status = 'finished' and (old.status <> 'finished' or old.home_score is distinct from new.home_score or old.away_score is distinct from new.away_score) then
    perform private.notify('match_result','نتيجة الماتش', h || ' ' || coalesce(new.home_score,0) || ' - ' || coalesce(new.away_score,0) || ' ' || a, null, new.id,
      'result:' || new.id || ':' || coalesce(new.home_score,0) || '-' || coalesce(new.away_score,0));
  elsif new.status = 'scheduled' and (old.match_date is distinct from new.match_date or old.kickoff_at is distinct from new.kickoff_at or old.venue is distinct from new.venue) then
    perform private.notify('match_changed','ميعاد ماتش اتغير', pair || coalesce(' يوم ' || new.match_date, ''), null, new.id,
      'changed:' || new.id || ':' || new.version);
  end if;
  if new.status = 'finished' and old.status <> 'finished' then
    foreach t in array array[new.home_team_id, new.away_team_id] loop
      for p in select distinct e.player_id pid, pl.full_name from public.match_events e join public.players pl on pl.id = e.player_id
               where e.team_id = t and e.type in ('yellow','red')
      loop
        select b.remaining into rem from public.ban_state(t) b where b.player_id = p.pid;
        if found and exists (select 1 from public.match_events e where e.match_id = new.id and e.player_id = p.pid and e.type in ('yellow','red')) then
          perform private.notify('suspension','إيقاف لاعب', p.full_name || ' موقوف ' || rem || ' ماتش', t, new.id, 'susp:' || new.id || ':' || p.pid);
        elsif not found and exists (select 1 from public.ban_state(t, new.id) b where b.player_id = p.pid) then
          perform private.notify('restore','انتهى الإيقاف', p.full_name || ' متاح للماتش الجاي', t, new.id, 'restore:' || new.id || ':' || p.pid);
        end if;
      end loop;
    end loop;
  end if;
  return null;
end $$;
create or replace trigger match_notify after insert or update on public.matches for each row execute function private.match_notify();

create or replace function private.lineup_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; title text;
begin
  if old.status = new.status then return null; end if;
  if new.status = 'submitted' then k := 'lineup_submitted'; title := 'تشكيل مستني المراجعة';
  elsif new.status = 'approved' then k := 'lineup_approved'; title := 'التشكيل اتعتمد';
  elsif new.status = 'rejected' then k := 'lineup_rejected'; title := 'التشكيل اترفض';
  elsif old.status = 'approved' then k := 'lineup_reopened'; title := 'التشكيل اتفتح تاني';
  else return null; end if;
  perform private.notify(k, title, (select name_ar from public.teams where id = new.team_id) || coalesce(': ' || new.review_note, ''),
    new.team_id, new.match_id, k || ':' || new.id || ':' || new.version);
  return null;
end $$;
create or replace trigger lineup_notify after update on public.lineups for each row execute function private.lineup_notify();

create policy notifications_admin_read on public.notifications for select to authenticated
  using (team_id is not null and private.is_admin(private.team_comp(team_id)));
do $$ declare p text; begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='notifications' and cmd='INSERT' loop
    execute format('drop policy %I on public.notifications', p);
  end loop;
end $$;
create policy notifications_owner_insert on public.notifications for insert to authenticated with check (private.is_owner());

create or replace function public.admin_list_roles()
returns table(id uuid, email text, role public.app_role, competition_id uuid, team_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'owner only'; end if;
  return query select r.id, u.email::text, r.role, r.competition_id, r.team_id from public.user_roles r join auth.users u on u.id = r.user_id order by r.created_at;
end $$;
create or replace function public.admin_grant_role(email text, new_role public.app_role, comp uuid default null, team uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not private.is_owner() then raise exception 'owner only'; end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(admin_grant_role.email)) and u.email_confirmed_at is not null;
  if uid is null then raise exception 'no confirmed account with this email'; end if;
  insert into public.user_roles(user_id, role, competition_id, team_id) values (uid, new_role, comp, team) on conflict do nothing;
end $$;
revoke execute on function public.admin_list_roles() from public, anon;
revoke execute on function public.admin_grant_role(text, public.app_role, uuid, uuid) from public, anon;
grant execute on function public.admin_list_roles() to authenticated;
grant execute on function public.admin_grant_role(text, public.app_role, uuid, uuid) to authenticated;

create or replace function private.keep_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and (select count(*) from public.user_roles where role = 'owner') <= 1
     and exists (select 1 from auth.users where id = old.user_id)
  then raise exception 'cannot remove the last owner'; end if;
  return coalesce(new, old);
end $$;
create or replace trigger keep_owner before update or delete on public.user_roles for each row execute function private.keep_owner();

do $$ declare t text; begin
  foreach t in array array['competitions','players','news','featured_picks','lineup_players'] loop
    execute format('create or replace trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
