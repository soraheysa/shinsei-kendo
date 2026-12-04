-- SHC tasks, bogu start dates and bogu rental (Sò, 2026-12-04). Run after 0013 (sql-setup 14). Safe to re-run.

-- When a member first got bogu status. Bogu rental is open from this date for two semesters.
alter table public.members add column if not exists bogu_since date;

-- Tasks members complete for SHC. Board members (Level 3) and above post them and confirm claims.
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  title text not null,
  description text,
  reward integer not null check (reward > 0),
  repeatable boolean not null default false,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.task_claims (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists task_claims_task on public.task_claims (task_id);
alter table public.tasks enable row level security;
alter table public.task_claims enable row level security;
drop policy if exists "read tasks" on public.tasks;
create policy "read tasks" on public.tasks for select using (is_member(dojo_id));
drop policy if exists "read task claims" on public.task_claims;
create policy "read task claims" on public.task_claims for select using (is_member(dojo_id));
grant select on public.tasks, public.task_claims to authenticated;
grant all on public.tasks, public.task_claims to service_role;
