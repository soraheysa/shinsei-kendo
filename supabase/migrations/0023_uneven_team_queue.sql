-- SQL 24 (Sò, 2026-12-04): team auto matchmaking with uneven sides (1 vs many).
-- team_size = the size of my side, vs_size = the other side. Equal sizes are the usual n vs n.
alter table public.match_queue add column if not exists vs_size integer;
update public.match_queue set vs_size = team_size where vs_size is null;
alter table public.match_queue alter column vs_size set default 1;
alter table public.match_queue drop constraint if exists match_queue_vs_size_check;
alter table public.match_queue add constraint match_queue_vs_size_check check (vs_size between 1 and 7);
