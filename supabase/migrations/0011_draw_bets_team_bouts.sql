-- Bets on a draw, and team matches as upcoming bouts members can bet on.
-- Safe to re-run.

alter table public.bets drop constraint if exists bets_side_check;
alter table public.bets add constraint bets_side_check check (side in ('red', 'white', 'draw'));

-- A team bout on the upcoming list: {format, daihyosen, red: {name, players[]}, white: {name, players[]}}.
-- challenger_id / opponent_id hold each team's first player.
alter table public.challenges add column if not exists team jsonb;

-- The team match recorded for an upcoming team bout (bets settle when it finishes).
alter table public.team_matches add column if not exists challenge_id uuid references public.challenges(id) on delete set null;
