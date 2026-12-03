-- Manual Elo recalibration, member challenges, spectator betting.
-- Safe to re-run.

alter type public.ledger_kind add value if not exists 'bet';

-- Manual rating corrections. Ratings are still replayed from bouts; these are
-- applied at their point in the timeline (played_on, seq), with a reason.
create table if not exists public.rating_adjustments (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  delta numeric not null,
  reason text not null,
  played_on date not null default current_date,
  seq integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists rating_adjustments_dojo_idx on public.rating_adjustments (dojo_id, played_on, seq);
alter table public.rating_adjustments enable row level security;
drop policy if exists "read rating adjustments" on public.rating_adjustments;
create policy "read rating adjustments" on public.rating_adjustments for select
  using (is_member(dojo_id) or (select public_leaderboard from dojos where id = dojo_id));
drop policy if exists "admins adjust ratings" on public.rating_adjustments;
create policy "admins adjust ratings" on public.rating_adjustments for insert
  with check (has_role(dojo_id, '{owner,admin}') and created_by = auth.uid());

-- Challenges: one member challenges another; accepted ones are upcoming bouts.
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  challenger_id uuid not null references public.members(id) on delete cascade,
  opponent_id uuid not null references public.members(id) on delete cascade,
  stake integer not null default 0 check (stake >= 0),
  message text,
  proposed_for date,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled', 'live', 'done', 'void')),
  responded_at timestamptz,
  started_at timestamptz,
  match_id uuid references public.matches(id) on delete set null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (challenger_id <> opponent_id)
);
create index if not exists challenges_dojo_idx on public.challenges (dojo_id, status);
alter table public.challenges enable row level security;
drop policy if exists "read challenges" on public.challenges;
create policy "read challenges" on public.challenges for select using (is_member(dojo_id));
-- Writes go through server actions (which check who may do what) with the
-- service key; officials may also update directly.
drop policy if exists "officials update challenges" on public.challenges;
create policy "officials update challenges" on public.challenges for update
  using (has_role(dojo_id, '{owner,admin,recorder}'));

-- Spectator bets on an upcoming bout. Stakes sit in the club bank until settled.
create table if not exists public.bets (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  side text not null check (side in ('red', 'white')),
  amount integer not null check (amount > 0),
  odds numeric not null,                  -- house odds quoted when placed
  status text not null default 'open' check (status in ('open', 'won', 'lost', 'refunded')),
  payout integer,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists bets_challenge_idx on public.bets (challenge_id);
alter table public.bets enable row level security;
drop policy if exists "read bets" on public.bets;
create policy "read bets" on public.bets for select using (is_member(dojo_id));

alter table public.matches add column if not exists challenge_id uuid references public.challenges(id) on delete set null;

grant select, insert, update, delete on public.rating_adjustments, public.challenges, public.bets to anon, authenticated;
grant all on public.rating_adjustments, public.challenges, public.bets to service_role;
