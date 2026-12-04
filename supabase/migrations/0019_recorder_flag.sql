-- Recorder flag (Sò, 2026-12-04). Safe to re-run.
-- A member with recorder = true can log shiai (Shiai tab, live recorder, team matches, scheduling and starting bouts)
-- whatever their access level, with no other powers. The app checks it and writes bouts with the service key.
alter table public.members add column if not exists recorder boolean not null default false;
