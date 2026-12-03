-- Grades are assigned by BoT and above (Sò, 2026-12-03).
-- Members can no longer set their own grade. A new or existing member may
-- claim 2 kyu or above with a certificate; it stays pending until BoT, Admin
-- or Owner confirms it. Every grade change is kept in grade_events.
-- Safe to re-run.

-- Grades entered before this release were self-declared.
alter table public.members add column if not exists grade_verified boolean not null default false;

-- ── Claims (2 kyu and above, with a certificate) ──
create table if not exists public.grade_claims (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,      -- who filed it
  member_id uuid references public.members(id) on delete cascade,         -- null while still an applicant
  registration_id uuid references public.registrations(id) on delete set null,
  grade text not null check (grade ~ '^([12]kyu|[1-8]dan)$'),
  issued_on date not null,
  issued_place text not null,
  certificate_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists grade_claims_dojo_status on public.grade_claims (dojo_id, status);
alter table public.grade_claims enable row level security;

-- ── History: append-only ──
create table if not exists public.grade_events (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  from_grade text,
  to_grade text,
  source text not null check (source in ('claim', 'assigned')),
  claim_id uuid references public.grade_claims(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists grade_events_member on public.grade_events (member_id, created_at);
alter table public.grade_events enable row level security;

-- ── Permissions: new 'grade' = Owner, Admin, or a BoT seat ──
create or replace function public.can(d uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select id, role::text as role from members where dojo_id = d and profile_id = auth.uid() and active limit 1),
       b as (select board from board_memberships where member_id = (select id from me))
  select coalesce((select case
    when role in ('owner', 'admin') then true
    when perm = 'manage' then role in ('recorder', 'coach', 'emb') or (role = 'board' and exists (select 1 from b))
    when perm = 'approve_members' then role = 'emb' or (role = 'board' and exists (select 1 from b where board = 'emb'))
    when perm = 'grant_shc' then role = 'emb' or (role = 'board' and exists (select 1 from b where board in ('emb', 'boa')))
    when perm = 'propose_elo' then role = 'board' and exists (select 1 from b where board = 'bot')
    when perm = 'discipline' then role = 'board' and exists (select 1 from b where board = 'boa')
    when perm = 'grade' then role = 'board' and exists (select 1 from b where board = 'bot')
    else false end from me), false)
$$;

-- Claims: the filer sees their own; graders and EMB (who confirm applicants) see all.
-- Writes go through server actions with the service key after the role check.
drop policy if exists "read own or board claims" on public.grade_claims;
create policy "read own or board claims" on public.grade_claims for select using (
  profile_id = auth.uid() or member_id = my_member_id(dojo_id) or can(dojo_id, 'grade') or can(dojo_id, 'approve_members')
);
drop policy if exists "graders decide claims" on public.grade_claims;
create policy "graders decide claims" on public.grade_claims for update using (can(dojo_id, 'grade')) with check (can(dojo_id, 'grade'));

drop policy if exists "members read grade history" on public.grade_events;
create policy "members read grade history" on public.grade_events for select using (is_member(dojo_id));
drop policy if exists "graders write grade history" on public.grade_events;
create policy "graders write grade history" on public.grade_events for insert with check (can(dojo_id, 'grade') and created_by = auth.uid());

grant select, update on public.grade_claims to authenticated;
grant select, insert on public.grade_events to authenticated;
grant all on public.grade_claims, public.grade_events to service_role;
