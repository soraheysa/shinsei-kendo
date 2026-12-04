-- Quest system (Sò, 2026-12-04). Builds on tasks / task_claims from 0014 (sql-setup 15). Safe to re-run.

-- Quest type and subtype, e.g. stamina / hayasuburi, chore, donation / food.
alter table public.tasks add column if not exists category text not null default 'chore';
alter table public.tasks add column if not exists subtype text;

-- A member picks a quest (active), reports it done (pending), the board confirms (approved) or not (rejected).
-- Members can abandon an active quest; penalty = SHC charged for it (0 for the first 3 each semester).
alter table public.task_claims drop constraint if exists task_claims_status_check;
alter table public.task_claims add constraint task_claims_status_check check (status in ('active', 'pending', 'approved', 'rejected', 'abandoned'));
alter table public.task_claims add column if not exists done_at timestamptz;
alter table public.task_claims add column if not exists penalty integer not null default 0;
alter table public.task_claims add column if not exists assigned_by uuid;
