-- SQL 32 (Sò, 2026-12-15): club Events page. Safe to re-run.
-- Events with sub activities, RSVPs (whole event or picked activities, +1 guests, waitlist), date polls,
-- real-money payment tracking, check-in, exam registrations and results, after-event report.
-- Private bits (emergency contacts, payments, reports, invite-only events) are filtered in server code,
-- so these tables are read and written only with the service key: no member read policies.

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  type text not null default 'bonding',
  title text not null,
  description text,
  cover_url text,
  -- null while a date poll is open
  starts_on date,
  ends_on date,
  host_member uuid references public.members(id) on delete set null,
  co_hosts uuid[] not null default '{}',
  -- pending → published | rejected; published → cancelled
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected', 'cancelled')),
  visibility text not null default 'club' check (visibility in ('club', 'invite', 'board')),
  invitees uuid[] not null default '{}',
  rsvp_deadline timestamptz,
  capacity integer check (capacity is null or capacity > 0),
  max_guests smallint not null default 1 check (max_guests between 0 and 10),
  expected_pax integer check (expected_pax is null or expected_pax > 0),
  deposit integer not null default 0 check (deposit >= 0),
  payment jsonb not null default '{}'::jsonb,
  counts_activity boolean not null default true,
  counts_achievement boolean not null default true,
  mandatory boolean not null default false,
  details jsonb not null default '{}'::jsonb,
  linked_task uuid references public.tasks(id) on delete set null,
  report jsonb,
  -- exam results: null → pending → approved
  results_status text check (results_status in ('pending', 'approved')),
  results_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_by_member uuid references public.members(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists events_dojo on public.events (dojo_id, starts_on);

create table if not exists public.event_activities (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  kind text not null default 'other',
  day_no smallint not null default 1 check (day_no between 1 and 31),
  starts_at time,
  ends_at time,
  place text,
  address text,
  maps_url text,
  cost integer not null default 0 check (cost >= 0),
  cost_mode text not null default 'person' check (cost_mode in ('person', 'shared')),
  capacity integer check (capacity is null or capacity > 0),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists event_activities_event on public.event_activities (event_id, day_no, starts_at);

create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  status text not null default 'going' check (status in ('going', 'maybe', 'waitlist', 'declined')),
  whole boolean not null default true,
  activities uuid[] not null default '{}',
  guests smallint not null default 0 check (guests between 0 and 10),
  note text,
  emergency_name text,
  emergency_phone text,
  paid integer not null default 0 check (paid >= 0),
  paid_at timestamptz,
  paid_by uuid references auth.users(id) on delete set null,
  checked_in_at timestamptz,
  exam_target text,
  exam_result text check (exam_result in ('pass', 'fail', 'absent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, member_id)
);
create index if not exists event_rsvps_member on public.event_rsvps (dojo_id, member_id);

-- Date poll: candidate date ranges anyone who sees the event can propose, members tick the ones that work.
create table if not exists public.event_date_options (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  proposed_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (event_id, starts_on, ends_on)
);
create table if not exists public.event_date_votes (
  option_id uuid not null references public.event_date_options(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, member_id)
);

alter table public.events enable row level security;
alter table public.event_activities enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.event_date_options enable row level security;
alter table public.event_date_votes enable row level security;

grant all on public.events, public.event_activities, public.event_rsvps, public.event_date_options, public.event_date_votes to service_role;
