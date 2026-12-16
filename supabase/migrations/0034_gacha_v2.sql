-- SQL 35 (Sò, 2026-12-16): gacha v2. One free pull a day, then unlimited paid pulls (single or 5-pull bundle),
-- free pull tickets, new prize kinds and tiers for the two-step pity. Safe to re-run. No RLS or GRANT changes.

-- Many pulls a day now: drop the one-pull-a-day key, keep one FREE pull per member per club day.
alter table public.gacha_pulls drop constraint if exists gacha_pulls_member_id_pulled_on_key;

-- How the pull was paid: free (daily), shc (single), bundle (part of a 5-pull), ticket (free pull ticket).
alter table public.gacha_pulls add column if not exists paid text not null default 'shc';
alter table public.gacha_pulls drop constraint if exists gacha_pulls_paid_check;
alter table public.gacha_pulls add constraint gacha_pulls_paid_check check (paid in ('free', 'shc', 'bundle', 'ticket'));

-- Prize tier (drives pity), free pull tickets won, bundle id, and whether pity gave the prize.
alter table public.gacha_pulls add column if not exists tier text;
alter table public.gacha_pulls add column if not exists tickets integer not null default 0;
alter table public.gacha_pulls add column if not exists batch uuid;
alter table public.gacha_pulls add column if not exists pity text;

-- New prize kinds: free pull tickets, skins, hayasuburi duty.
alter table public.gacha_pulls drop constraint if exists gacha_pulls_kind_check;
alter table public.gacha_pulls add constraint gacha_pulls_kind_check check (kind in ('shc', 'item', 'secret', 'ticket', 'skin', 'duty'));

create unique index if not exists gacha_pulls_one_free on public.gacha_pulls (member_id, pulled_on) where paid = 'free';
create index if not exists gacha_pulls_member on public.gacha_pulls (member_id, created_at);
