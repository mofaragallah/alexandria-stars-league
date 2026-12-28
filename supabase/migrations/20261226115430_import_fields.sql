
alter table public.matches add column match_date date, add column estimated boolean not null default false, add column legacy_id int unique;
alter table public.players add column name_confirmed boolean not null default true, add column details_confirmed boolean not null default true;
comment on column public.match_events.team_id is 'Team credited: for own_goal this is the benefiting team';
create index on public.matches (competition_id, match_date);
create table private.import_quarantine (id int generated always as identity primary key, reason text not null, payload jsonb not null);
alter table private.import_quarantine enable row level security;

