-- SQL 26 (Sò, 2026-12-04): inbox archive. archived_at set = the notification sits in the Archive tab.
alter table public.notifications add column if not exists archived_at timestamptz;
create index if not exists notifications_profile_archived on public.notifications (profile_id, archived_at);
-- Members already can update their own notifications ("mark own notifications read"), which covers archiving.
