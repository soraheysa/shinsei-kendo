-- SQL 36 (Sò, 2026-12-19): stamina log. Safe to re-run.
-- A member, a recorder or BoT logs what was done at one session; it stays pending until a BoT member who was at
-- that training confirms it. Tests are defined in dojos.rules.coaching.stamina (no SQL to add a test).
-- The member reads their own rows, BoT and above read all; the server writes with the service key.
create table if not exists public.stamina_logs (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  test_key text not null,
  session_on date not null,
  reps numeric,          -- reps / sets: count; burst: set size (50, 100, 200)
  seconds numeric,       -- sets: seconds per rep; burst: seconds for the set; run: seconds per km
  distance_km numeric,   -- run only
  note text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  logged_by uuid references public.profiles(id),
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists stamina_logs_member on public.stamina_logs (dojo_id, member_id, session_on);

alter table public.stamina_logs enable row level security;
drop policy if exists "read stamina logs" on public.stamina_logs;
create policy "read stamina logs" on public.stamina_logs for select using (
  member_id = public.my_member_id(dojo_id) or public.can(dojo_id, 'grade')
);
grant select on public.stamina_logs to authenticated;
grant all on public.stamina_logs to service_role;
