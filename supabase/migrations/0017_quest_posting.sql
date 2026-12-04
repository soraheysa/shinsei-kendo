-- Quest posting by members and boards (Sò, 2026-12-04). Safe to re-run.
-- posted_as: 'self' (a member's own quest, paid from their wallet), 'emb' / 'boa' / 'bot' (a board's quest, paid by the club),
-- or 'club' (owner/admin). Board quests from Level 3 wait for that board's Head (approval = 'pending').
alter table public.tasks add column if not exists posted_as text not null default 'club';
alter table public.tasks add column if not exists poster_member uuid references public.members(id) on delete set null;
alter table public.tasks add column if not exists approval text not null default 'approved';
alter table public.tasks drop constraint if exists tasks_approval_check;
alter table public.tasks add constraint tasks_approval_check check (approval in ('pending', 'approved', 'rejected'));
-- SHC held from the poster's wallet for a personal quest (paid out on completion, refunded if withdrawn), and the 5% fee.
alter table public.tasks add column if not exists escrow integer not null default 0;
alter table public.tasks add column if not exists fee integer not null default 0;
alter table public.tasks add column if not exists approved_by uuid;
