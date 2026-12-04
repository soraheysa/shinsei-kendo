-- SQL 25 (Sò, 2026-12-04): achievement unlocks, for the congratulation decree and the first-time unlock reward.
-- One row per member, achievement and medal (1 bronze, 2 silver, 3 gold), written by the server when it first sees
-- the medal. reward = SHC paid for that first unlock (0 for medals earned before this feature). seen_at = decree shown.
create table if not exists public.achievement_unlocks (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  achievement text not null,
  medal smallint not null check (medal between 1 and 3),
  reward integer not null default 0,
  baseline boolean not null default false,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (member_id, achievement, medal)
);
create index if not exists achievement_unlocks_dojo on public.achievement_unlocks (dojo_id, member_id);
alter table public.achievement_unlocks enable row level security;
-- Members of the dojo can read unlocks (the server writes them with the service key).
drop policy if exists "read unlocks" on public.achievement_unlocks;
create policy "read unlocks" on public.achievement_unlocks for select using (public.is_member(dojo_id));
