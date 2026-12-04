-- Ranked / Normal matches, team challenges, matchmaking queue, "open for challenge" (Sò, 2026-12-04). Safe to re-run.

-- Ranked bouts move Elo; Normal ones don't. Existing rows stay ranked.
alter table public.challenges add column if not exists ranked boolean not null default true;
alter table public.matches add column if not exists ranked boolean not null default true;
alter table public.team_matches add column if not exists ranked boolean not null default true;

-- Team challenges: who has accepted (member id -> true) and each player's SHC share (member id -> amount).
alter table public.challenges add column if not exists accepts jsonb not null default '{}'::jsonb;
alter table public.challenges add column if not exists pool jsonb;
alter table public.team_matches add column if not exists pool_settled boolean not null default false;

-- Auto-accept every incoming challenge.
-- Open for challenge (Sò, 2026-12-04): separate toggles for Ranked and Normal; incoming ones of that kind are auto-accepted.
alter table public.members add column if not exists open_for_challenge boolean not null default false;
alter table public.members add column if not exists open_for_normal boolean not null default false;

-- Matchmaking queue: a member can wait in several queues at once.
create table if not exists public.match_queue (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  ranked boolean not null default true,
  format text not null default 'individual' check (format in ('individual', 'team')),
  team_size integer not null default 1 check (team_size between 1 and 7),
  stake integer not null default 0 check (stake >= 0),
  pairing text not null default 'elo' check (pairing in ('elo','random')),
  status text not null default 'waiting' check (status in ('waiting', 'matched', 'left')),
  challenge_id uuid references public.challenges(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists match_queue_waiting on public.match_queue (dojo_id, status);
alter table public.match_queue enable row level security;
drop policy if exists "read match queue" on public.match_queue;
create policy "read match queue" on public.match_queue for select using (is_member(dojo_id));
grant select on public.match_queue to authenticated;
grant all on public.match_queue to service_role;
