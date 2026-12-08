-- SQL 29 (Sò, 2026-12-08): daily gacha in Quests. Safe to re-run.
-- One pull per member per club day (Asia/Ho_Chi_Minh): the unique key below enforces it even if two taps race.
-- SHC moves are ledger rows of kind 'gacha' (ticket to the Central Bank, prize from it); item prizes are
-- inventory_moves. Members of the dojo read pulls; the server writes with the service key.

alter type public.ledger_kind add value if not exists 'gacha';

create table if not exists public.gacha_pulls (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  pulled_on date not null,
  prize_key text not null,
  prize_label text not null,
  kind text not null default 'shc' check (kind in ('shc', 'item')),
  cost integer not null,
  net integer not null default 0,
  payout integer not null default 0,
  item jsonb,
  created_at timestamptz not null default now(),
  unique (member_id, pulled_on)
);
create index if not exists gacha_pulls_dojo on public.gacha_pulls (dojo_id, pulled_on desc);

alter table public.gacha_pulls enable row level security;
drop policy if exists "read gacha pulls" on public.gacha_pulls;
create policy "read gacha pulls" on public.gacha_pulls for select using (public.is_member(dojo_id));

grant select on public.gacha_pulls to authenticated;
grant all on public.gacha_pulls to service_role;
