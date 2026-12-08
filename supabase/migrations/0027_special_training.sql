-- SQL 28 (Sò, 2026-12-08): special training planning, check-in and attendance fines. Safe to re-run.
-- Bogu members vote on one-hour cells (Sat/Sun, 9:00-22:00), BoT and above confirm a session, bogu members
-- confirm attendance and check in. After the day, BoT and above review absences and lates and approve the fines.
-- Members of the dojo read everything; the server writes with the service key after checking permissions in code.

create table if not exists public.training_votes (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  slot_on date not null,
  hour smallint not null check (hour between 9 and 21),
  created_at timestamptz not null default now(),
  unique (member_id, slot_on, hour)
);
create index if not exists training_votes_dojo on public.training_votes (dojo_id, slot_on);

create table if not exists public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  title text not null default 'Special training',
  held_on date not null,
  starts_at time not null,
  ends_at time not null,
  place text,
  note text,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'reviewed')),
  created_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (extract(dow from held_on) in (0, 6)),
  check (starts_at >= time '09:00' and ends_at <= time '22:00' and ends_at > starts_at)
);
create index if not exists training_sessions_dojo on public.training_sessions (dojo_id, held_on);

-- One row per member per session: confirmed attendance and/or checked in, then the review outcome and fine.
create table if not exists public.training_attendance (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  confirmed_at timestamptz,
  checked_in_at timestamptz,
  outcome text check (outcome in ('on_time', 'late', 'absent', 'excused')),
  streak smallint not null default 0,
  fine integer not null default 0,
  created_at timestamptz not null default now(),
  unique (session_id, member_id)
);
create index if not exists training_attendance_member on public.training_attendance (dojo_id, member_id);

alter table public.training_votes enable row level security;
alter table public.training_sessions enable row level security;
alter table public.training_attendance enable row level security;

drop policy if exists "read training votes" on public.training_votes;
create policy "read training votes" on public.training_votes for select using (public.is_member(dojo_id));
drop policy if exists "read training sessions" on public.training_sessions;
create policy "read training sessions" on public.training_sessions for select using (public.is_member(dojo_id));
drop policy if exists "read training attendance" on public.training_attendance;
create policy "read training attendance" on public.training_attendance for select using (public.is_member(dojo_id));

grant select on public.training_votes, public.training_sessions, public.training_attendance to authenticated;
grant all on public.training_votes, public.training_sessions, public.training_attendance to service_role;
