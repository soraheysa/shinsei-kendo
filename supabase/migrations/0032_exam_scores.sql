-- SQL 33 (Sò, 2026-12-15): exam grading sheets. Safe to re-run.
-- Each examiner (verified 3 dan+, picked by BoT on the exam) scores each candidate 1-10 per sheet item plus a comment.
-- Like the other event tables, read and written only with the service key (filtered in server code).

create table if not exists public.event_scores (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  candidate uuid not null references public.members(id) on delete cascade,
  examiner uuid not null references public.members(id) on delete cascade,
  -- { item key: 1..10 }
  scores jsonb not null default '{}'::jsonb,
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, candidate, examiner)
);
create index if not exists event_scores_event on public.event_scores (event_id);
create index if not exists event_scores_candidate on public.event_scores (dojo_id, candidate);

alter table public.event_scores enable row level security;
grant all on public.event_scores to service_role;
