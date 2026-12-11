-- SQL 31 (Sò, 2026-12-11): coach remarks on member profiles. Safe to re-run.
-- First piece of the member assessment area (remarks now; dimension ratings and records later).
-- BoT and above (owner, admin, BoT seat = can(dojo, 'grade')) write remarks about a member. A remark is
-- general (free text), or tied to one bout (matches) or one special training session (training_sessions).
-- Readers: the member (unless the remark is marked "BoT only") and BoT and above.
-- Authors edit and delete their own remarks; owner and admin can edit or delete any.

create table if not exists public.coach_remarks (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  author_id uuid references public.members(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  session_id uuid references public.training_sessions(id) on delete set null,
  body text not null check (length(btrim(body)) between 1 and 4000),
  visible_to_member boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  check (match_id is null or session_id is null)
);
create index if not exists coach_remarks_member on public.coach_remarks (dojo_id, member_id, created_at);

alter table public.coach_remarks enable row level security;

drop policy if exists "read own or bot remarks" on public.coach_remarks;
create policy "read own or bot remarks" on public.coach_remarks for select using (
  public.can(dojo_id, 'grade') or (member_id = public.my_member_id(dojo_id) and visible_to_member)
);
drop policy if exists "bot writes remarks" on public.coach_remarks;
create policy "bot writes remarks" on public.coach_remarks for insert with check (
  public.can(dojo_id, 'grade') and created_by = auth.uid()
);
drop policy if exists "author or admin edits remarks" on public.coach_remarks;
create policy "author or admin edits remarks" on public.coach_remarks for update using (
  public.can(dojo_id, 'grade') and (created_by = auth.uid() or public.has_role(dojo_id, '{owner,admin}'))
) with check (public.can(dojo_id, 'grade'));
drop policy if exists "author or admin deletes remarks" on public.coach_remarks;
create policy "author or admin deletes remarks" on public.coach_remarks for delete using (
  public.can(dojo_id, 'grade') and (created_by = auth.uid() or public.has_role(dojo_id, '{owner,admin}'))
);

grant select, insert, update, delete on public.coach_remarks to authenticated;
grant all on public.coach_remarks to service_role;
