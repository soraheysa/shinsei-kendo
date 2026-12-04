-- Donation quests pay per unit (Sò, 2026-12-04). Safe to re-run.
-- tasks.unit_label: what one unit is ("kendogi", "box of snacks"); reward is then SHC per unit.
-- tasks.max_units: most units the quest pays for (required for a personal donation quest, whose escrow is reward x max_units).
-- task_claims.units: how many the member reported; task_claims.paid_units: how many the confirmer accepted and paid for.
alter table public.tasks add column if not exists unit_label text;
alter table public.tasks add column if not exists max_units integer check (max_units is null or max_units > 0);
alter table public.task_claims add column if not exists units integer check (units is null or units > 0);
alter table public.task_claims add column if not exists paid_units integer check (paid_units is null or paid_units > 0);
