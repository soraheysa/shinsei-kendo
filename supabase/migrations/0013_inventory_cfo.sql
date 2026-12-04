-- Market inventory, automatic purchases, EMB CFO approval, challenge buffs/nerfs (Sò, 2026-12-04).
-- Safe to re-run.

-- EMB can have a CFO, who approves item (real gear) orders before the Head of EMB.
alter table public.board_memberships drop constraint if exists board_memberships_position_check;
alter table public.board_memberships add constraint board_memberships_position_check check (position in ('head', 'deputy', 'member', 'cfo'));

-- Item orders go CFO → Head of EMB. stage = which approval the order is waiting for.
alter table public.orders add column if not exists stage text check (stage in ('cfo', 'head'));

-- What members own from the market (buffs, nerfs, hayasuburi). Holdings = sum(qty).
create table if not exists public.inventory_moves (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  shop_item_id uuid references public.shop_items(id) on delete set null,
  item_name text not null,
  category text not null,
  qty integer not null,                 -- + bought, − used
  reason text,
  order_id uuid references public.orders(id) on delete set null,
  challenge_id uuid references public.challenges(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists inventory_moves_member on public.inventory_moves (member_id);
alter table public.inventory_moves enable row level security;
drop policy if exists "read inventory" on public.inventory_moves;
create policy "read inventory" on public.inventory_moves for select using (is_member(dojo_id));
grant select on public.inventory_moves to authenticated;
grant all on public.inventory_moves to service_role;

-- Buffs/nerfs fighters bring to an accepted challenge.
alter table public.challenges add column if not exists modifiers jsonb not null default '[]'::jsonb;
