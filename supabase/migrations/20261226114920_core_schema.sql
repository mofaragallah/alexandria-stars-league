
create schema if not exists private;

create type public.app_role as enum ('owner','organizer','manager','player');
create type public.match_status as enum ('scheduled','live','finished','postponed','cancelled');
create type public.event_type as enum ('goal','penalty','own_goal','yellow','red');
create type public.lineup_status as enum ('draft','submitted','approved','rejected');

create or replace function public.normalize_name(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(coalesce(t,'')), 'أإآىةؤئـ', 'ااايهوي'), '[\s\u064B-\u0652]+', '', 'g')
$$;

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null, name_en text not null,
  venue text, season int,
  archived boolean not null default false,
  sort int not null default 0,
  version int not null default 1,
  updated_at timestamptz not null default now()
);

create table public.competition_rules (
  competition_id uuid not null references public.competitions on delete cascade,
  version int not null,
  squad_min int not null, squad_max int not null,
  min_age int, youth_under int, youth_max_squad int, youth_max_starters int,
  registration_open boolean not null default false,
  points_win int not null default 3, points_draw int not null default 1,
  tiebreakers text[] not null,
  yellows_per_ban int not null default 3, yellow_ban_matches int not null default 1,
  red_ban_matches int not null default 1,
  lineup_lock_minutes int not null default 30,
  max_subs int not null, starters int not null default 11,
  created_by uuid references auth.users, created_at timestamptz not null default now(),
  primary key (competition_id, version),
  check (squad_min <= squad_max)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions,
  name_ar text not null, name_en text,
  name_key text generated always as (public.normalize_name(name_ar)) stored,
  logo_url text,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  unique (competition_id, name_key),
  unique (id, competition_id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  name_key text generated always as (public.normalize_name(full_name)) stored,
  birth_year int check (birth_year between 1940 and 2025),
  photo_url text,
  version int not null default 1,
  updated_at timestamptz not null default now()
);

create table public.squad_members (
  competition_id uuid not null references public.competitions,
  player_id uuid not null references public.players on delete cascade,
  team_id uuid not null,
  shirt_number int check (shirt_number between 1 and 99),
  position text,
  primary key (competition_id, player_id),
  unique (team_id, shirt_number),
  foreign key (team_id, competition_id) references public.teams (id, competition_id)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions,
  home_team_id uuid not null, away_team_id uuid not null,
  round int,
  kickoff_at timestamptz,
  time_confirmed boolean not null default true,
  venue text,
  status public.match_status not null default 'scheduled',
  home_score int check (home_score >= 0), away_score int check (away_score >= 0),
  live_started_at timestamptz,
  stream_url text check (stream_url ~* '^https://'),
  highlights_url text check (highlights_url ~* '^https://'),
  recording_url text check (recording_url ~* '^https://'),
  facebook_url text check (facebook_url ~* '^https://'),
  version int not null default 1,
  updated_at timestamptz not null default now(),
  check (home_team_id <> away_team_id),
  foreign key (home_team_id, competition_id) references public.teams (id, competition_id),
  foreign key (away_team_id, competition_id) references public.teams (id, competition_id)
);

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches on delete cascade,
  team_id uuid not null references public.teams,
  type public.event_type not null,
  player_id uuid references public.players,
  assist_player_id uuid references public.players,
  minute int check (minute between 0 and 200),
  created_at timestamptz not null default now(),
  check (assist_player_id is null or assist_player_id <> player_id)
);

create table public.standings_snapshots (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions,
  as_of date,
  is_override boolean not null default true,
  active boolean not null default true,
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  version int not null default 1,
  updated_at timestamptz not null default now()
);
create unique index one_active_override on public.standings_snapshots (competition_id) where active and is_override;

create table public.featured_picks (
  competition_id uuid not null references public.competitions,
  kind text not null check (kind in ('manager_choice')),
  player_id uuid not null references public.players on delete cascade,
  primary key (competition_id, kind)
);

create table public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text not null default '',
  published boolean not null default false,
  published_at timestamptz,
  pinned boolean not null default false,
  image_url text,
  competition_id uuid references public.competitions,
  team_id uuid references public.teams on delete set null,
  match_id uuid references public.matches on delete set null,
  facebook_url text check (facebook_url ~* '^https://'),
  version int not null default 1,
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  language text not null default 'ar' check (language in ('ar','en')),
  theme text not null default 'system' check (theme in ('light','dark','system'))
);

create table public.favourites (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  primary key (user_id, team_id)
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  role public.app_role not null,
  competition_id uuid references public.competitions,
  team_id uuid references public.teams,
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, role, competition_id, team_id),
  check (role <> 'organizer' or competition_id is not null),
  check (role not in ('manager','player') or team_id is not null)
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  team_name text not null check (char_length(team_name) between 2 and 60),
  name_key text generated always as (public.normalize_name(team_name)) stored,
  contact_name text not null check (char_length(contact_name) between 2 and 60),
  phone text not null check (phone ~ '^(\+20|0020|0)1[0125][0-9]{8}$'),
  competition_id uuid not null references public.competitions,
  squad_size int check (squad_size between 1 and 40),
  notes text check (char_length(notes) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users,
  created_at timestamptz not null default now()
);
create unique index one_pending_registration on public.registrations (competition_id, name_key) where status = 'pending';

create table public.lineups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches on delete cascade,
  team_id uuid not null references public.teams,
  status public.lineup_status not null default 'draft',
  formation text,
  captain_id uuid references public.players,
  review_note text,
  submitted_by uuid references auth.users,
  reviewed_by uuid references auth.users,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  unique (match_id, team_id)
);

create table public.lineup_players (
  lineup_id uuid not null references public.lineups on delete cascade,
  player_id uuid not null references public.players,
  is_starter boolean not null,
  primary key (lineup_id, player_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade,
  team_id uuid references public.teams on delete cascade,
  kind text not null, title text not null, body text,
  match_id uuid references public.matches on delete cascade,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create table public.notification_reads (
  notification_id uuid not null references public.notifications on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (notification_id, user_id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid, table_name text not null, action text not null,
  before jsonb, after jsonb,
  at timestamptz not null default now()
);

create table public.assistant_conversations (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, messages jsonb not null default '[]', updated_at timestamptz not null default now());
create table public.assistant_memory (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, content text not null, created_at timestamptz not null default now());
create table public.assistant_lessons (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, lesson text not null, created_at timestamptz not null default now());
create table public.assistant_actions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, kind text not null, payload jsonb not null, status text not null default 'proposed' check (status in ('proposed','confirmed','applied','rejected','reverted','failed')), before jsonb, after jsonb, created_at timestamptz not null default now(), decided_at timestamptz);

create index on public.matches (competition_id, kickoff_at);
create index on public.matches (home_team_id);
create index on public.matches (away_team_id);
create index on public.match_events (match_id);
create index on public.match_events (player_id);
create index on public.squad_members (team_id);
create index on public.news (published, pinned, published_at desc);
create index on public.user_roles (user_id);

