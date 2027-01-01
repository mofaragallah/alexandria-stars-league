-- Push notifications per event: the owner's on/off switches, delivery of every new notification
-- to exactly the people who can read it in the app, and two admin alerts for new requests.
-- A switched-off event is still inserted into notifications, so it shows in the app; only the push is skipped.
create extension if not exists pg_net with schema extensions;

create table public.push_settings (
  kind text primary key,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from anon, authenticated;
grant select, update on public.push_settings to authenticated;
create policy owner_read on public.push_settings for select to authenticated using (private.is_owner());
create policy owner_update on public.push_settings for update to authenticated using (private.is_owner()) with check (private.is_owner());
insert into public.push_settings(kind) values
  ('broadcast'),('match_scheduled'),('match_changed'),('match_postponed'),('match_cancelled'),('match_result'),
  ('suspension'),('restore'),('lineup_submitted'),('lineup_approved'),('lineup_rejected'),('lineup_reopened'),
  ('squad_request'),('registration_new'),('squad_submitted');

-- One row per notification that is to be pushed. The random key lets send-push accept the database's call
-- without any stored secret, and sent_at makes each notification go out at most once.
create table public.push_outbox (
  notification_id uuid primary key references public.notifications on delete cascade,
  key uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

create function private.queue_push() returns trigger language plpgsql security definer set search_path = '' as $$
declare k uuid;
begin
  if not coalesce((select enabled from public.push_settings where kind = new.kind), true) then return null; end if;
  insert into public.push_outbox(notification_id) values (new.id) returning key into k;
  perform net.http_post(
    url := 'https://cufulxlgunljoflnkwuz.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('notification_id', new.id, 'key', k),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return null;
exception when others then
  -- A push problem must never undo the notification or the action that caused it.
  raise warning 'push not queued: %', sqlerrm;
  return null;
end $$;
create trigger queue_push after insert on public.notifications for each row execute function private.queue_push();

-- Used by send-push only. The recipients mirror the read policies on notifications.
create function public.push_claim(p_id uuid, p_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  update public.push_outbox set sent_at = now() where notification_id = p_id and key = p_key and sent_at is null;
  if not found then return null; end if;
  select * into n from public.notifications where id = p_id;
  return jsonb_build_object('kind', n.kind, 'title', n.title, 'body', coalesce(n.body, ''), 'tokens',
    coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'token', t.token))
      from public.push_tokens t join auth.users u on u.id = t.user_id
      where (u.banned_until is null or u.banned_until <= now()) and (
        (n.user_id is null and n.team_id is null)
        or t.user_id = n.user_id
        or (n.team_id is not null and exists (select 1 from public.user_roles r where r.user_id = t.user_id and (
              (r.role = 'manager' and r.team_id = n.team_id)
              or r.role = 'owner'
              or (r.role = 'organizer' and r.competition_id = private.team_comp(n.team_id))))))), '[]'::jsonb));
end $$;
revoke all on function public.push_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public.push_claim(uuid, uuid) to service_role;

-- New requests waiting for the competition management: one notification per admin.
create function private.notify_admins(k text, title text, body text, comp uuid, ref text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(user_id, kind, title, body, dedupe_key)
  select distinct r.user_id, k, title, body, ref || ':' || r.user_id from public.user_roles r
  where r.role = 'owner' or (r.role = 'organizer' and r.competition_id = comp)
  on conflict (dedupe_key) do nothing $$;
revoke execute on function private.notify_admins(text,text,text,uuid,text) from public;

create function private.registration_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_admins('registration_new', 'طلب تسجيل فريق جديد', left(new.team_name, 80), new.competition_id, 'reg:' || new.id);
  return null;
exception when others then
  raise warning 'registration alert failed: %', sqlerrm;
  return null;
end $$;
create trigger registration_notify after insert on public.registrations for each row execute function private.registration_notify();

create function private.squad_submit_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'pending' then return null; end if;
  perform private.notify_admins('squad_submitted',
    case new.kind when 'add' then 'طلب إضافة لاعب' when 'remove' then 'طلب حذف لاعب' else 'طلب تعديل لاعب' end,
    (select name_ar from public.teams where id = new.team_id) || coalesce(': ' || left(coalesce(
      (select full_name from public.players where id = new.player_id), new.data->>'name'), 80), ''),
    new.competition_id, 'squadreq:' || new.id);
  return null;
exception when others then
  raise warning 'squad alert failed: %', sqlerrm;
  return null;
end $$;
create trigger squad_submit_notify after insert on public.squad_requests for each row execute function private.squad_submit_notify();
