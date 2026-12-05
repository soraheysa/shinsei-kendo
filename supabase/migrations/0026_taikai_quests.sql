-- SQL 27 (Sò, 2026-12-05): taikai (outside tournament) quests. Safe to re-run.
-- A taikai quest is for the members the board picks; each gets it straight away and is paid once.
alter table public.tasks add column if not exists for_members uuid[] not null default '{}';
-- The tournament day: members can report the quest from this day on (Vietnam date).
alter table public.tasks add column if not exists event_on date;
