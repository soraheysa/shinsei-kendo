-- Recorder v2: buff/nerf modifiers on bouts, explicit outcome, team matches.

-- Team matches: X vs Y, positional (senpo vs senpo…) or kachinuki (winner stays).
create table if not exists public.team_matches (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  season_id uuid references public.seasons(id),
  played_on date not null default current_date,
  format text not null check (format in ('positional', 'kachinuki')),
  red_name text not null default 'Aka',
  white_name text not null default 'Shiro',
  red_lineup uuid[] not null default '{}',
  white_lineup uuid[] not null default '{}',
  daihyosen boolean not null default true,
  regulation_sec integer,
  status text not null default 'in_progress' check (status in ('in_progress', 'finished', 'abandoned')),
  winner text check (winner in ('red', 'white', 'draw')),
  summary jsonb not null default '{}'::jsonb,   -- {wins:{red,white}, ippons:{red,white}, reason}
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (cardinality(red_lineup) >= 1 and cardinality(white_lineup) >= 1)
);
create index if not exists team_matches_dojo_idx on public.team_matches (dojo_id, played_on);

alter table public.team_matches enable row level security;
drop policy if exists "read team matches" on public.team_matches;
create policy "read team matches" on public.team_matches for select
  using (is_member(dojo_id) or (select public_leaderboard from dojos where id = dojo_id));
drop policy if exists "officials create team matches" on public.team_matches;
create policy "officials create team matches" on public.team_matches for insert
  with check (has_role(dojo_id, '{owner,admin,recorder}') and recorded_by = auth.uid());
drop policy if exists "officials update team matches" on public.team_matches;
create policy "officials update team matches" on public.team_matches for update
  using (has_role(dojo_id, '{owner,admin,recorder}'));

-- Bouts: which modifiers applied (who bought them), the decided outcome
-- (a half-ippon head start can win a level bout), and team membership.
alter table public.matches
  add column if not exists modifiers jsonb not null default '[]'::jsonb,  -- [{key, by:'red'|'white'}]
  add column if not exists outcome text check (outcome in ('red', 'white', 'draw')),
  add column if not exists team_match_id uuid references public.team_matches(id) on delete set null,
  add column if not exists team_position text;
create index if not exists matches_team_idx on public.matches (team_match_id);

grant select, insert, update, delete on public.team_matches to anon, authenticated;
grant all on public.team_matches to service_role;
