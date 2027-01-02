alter table public.profiles add column account_type text check (account_type in ('fan','official'));
update public.profiles set account_type='fan';
create table public.team_admin_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz);
create unique index on public.team_admin_requests (user_id, team_id) where status='pending';
alter table public.team_admin_requests enable row level security;
grant select on public.team_admin_requests to authenticated;
create policy read on public.team_admin_requests for select to authenticated
  using (user_id=(select auth.uid()) or private.is_admin(private.team_comp(team_id)));
create trigger audit after insert or update or delete on public.team_admin_requests for each row execute function private.audit();

create function public.request_team_admin(p_team uuid, p_phone text) returns void language plpgsql security definer set search_path='' as
$$ begin
  if (select auth.uid()) is null then raise exception 'permission denied' using errcode='42501'; end if;
  if exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='manager' and team_id=p_team) then raise exception 'انت إداري الفريق ده بالفعل'; end if;
  insert into public.team_admin_requests(user_id,team_id,phone) values ((select auth.uid()),p_team,p_phone);
  update public.profiles set account_type='official' where id=(select auth.uid());
exception when unique_violation then raise exception 'طلبك للفريق ده لسه مستني الرد';
end $$;

create function public.team_admin_queue() returns table(id uuid, team_id uuid, name text, email text, phone text)
language sql stable security definer set search_path='' as
$$ select r.id, r.team_id, p.display_name, u.email::text, r.phone from public.team_admin_requests r
   join auth.users u on u.id=r.user_id left join public.profiles p on p.id=r.user_id
   where r.status='pending' and private.is_admin(private.team_comp(r.team_id)) order by r.created_at $$;

create function public.decide_team_admin(p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path='' as
$$ declare r public.team_admin_requests;
begin
  select * into r from public.team_admin_requests where id=p_id and status='pending' for update;
  if not found then raise exception 'الطلب اتقفل قبل كده'; end if;
  if not coalesce(private.is_admin(private.team_comp(r.team_id)),false) or r.user_id=(select auth.uid()) then raise exception 'permission denied' using errcode='42501'; end if;
  update public.team_admin_requests set status=case when p_approve then 'approved' else 'rejected' end, decided_by=(select auth.uid()), decided_at=now() where id=p_id;
  if p_approve then insert into public.user_roles(user_id,role,team_id) values (r.user_id,'manager',r.team_id) on conflict do nothing; end if;
end $$;
revoke all on function public.request_team_admin(uuid,text), public.team_admin_queue(), public.decide_team_admin(uuid,boolean) from public, anon;
grant execute on function public.request_team_admin(uuid,text), public.team_admin_queue(), public.decide_team_admin(uuid,boolean) to authenticated;
