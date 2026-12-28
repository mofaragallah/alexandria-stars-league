create table if not exists public.site_settings (
  id boolean primary key default true check (id),
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;
create policy settings_read on public.site_settings for select to anon, authenticated using (true);
create policy settings_insert on public.site_settings for insert to authenticated with check (private.is_owner());
create policy settings_update on public.site_settings for update to authenticated using (private.is_owner()) with check (private.is_owner());
insert into public.site_settings (id) values (true) on conflict do nothing;
