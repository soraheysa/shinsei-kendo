-- SQL 34 (Sò, 2026-12-16): regular practice check-in and phone push notifications. Safe to re-run.

-- 1. Regular practice check-in: one row per member per practice day (Mon/Wed/Fri 17:00-21:00 by default,
--    schedule and off days in dojos.rules.practice). Members of the dojo read; the server writes with the service key.
create table if not exists public.practice_checkins (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  practice_on date not null,
  checked_in_at timestamptz not null default now(),
  unique (member_id, practice_on)
);
create index if not exists practice_checkins_dojo on public.practice_checkins (dojo_id, practice_on);

alter table public.practice_checkins enable row level security;
drop policy if exists "read practice checkins" on public.practice_checkins;
create policy "read practice checkins" on public.practice_checkins for select using (public.is_member(dojo_id));
grant select on public.practice_checkins to authenticated;
grant all on public.practice_checkins to service_role;

-- 2. Push notifications: one row per device that allowed notifications. Server only (service key), no member reads.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  profile_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_profile on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;
