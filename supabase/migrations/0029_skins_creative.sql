-- Skins in the market, Creative quests and creator royalties (Sò, 2026-12-08). Project file sql-setup/30.
-- Safe to re-run.
--
-- Product model: shop_items.category is the product type. "skin" now; "card_pack" is reserved for the digital
-- TCG (not built). meta holds the type's data, creator_member_id + creator_share drive royalties for any type.

alter type public.shop_category add value if not exists 'skin';
alter type public.shop_category add value if not exists 'card_pack';
alter type public.ledger_kind add value if not exists 'royalty';

alter table public.shop_items add column if not exists skin_type text;
alter table public.shop_items add column if not exists asset_path text;               -- file in the public "skins" bucket
alter table public.shop_items add column if not exists meta jsonb not null default '{}'::jsonb;  -- theme colours, name colours…
alter table public.shop_items add column if not exists creator_member_id uuid references public.members(id) on delete set null;
alter table public.shop_items add column if not exists creator_share numeric(4,3) check (creator_share is null or (creator_share >= 0 and creator_share <= 1));
alter table public.shop_items add column if not exists submission_id uuid;
alter table public.shop_items add column if not exists created_at timestamptz not null default now();

-- What a member wears: { "plate": "<shop_item_id>", "badge": "…", "theme": "…", … }.
alter table public.members add column if not exists equipped jsonb not null default '{}'::jsonb;

-- Artwork members send to a Creative quest. Owner/admin review it; approved ones can be published as products.
create table if not exists public.creative_submissions (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  member_id uuid not null references public.members(id) on delete cascade,
  product text not null default 'skin' check (product in ('skin', 'card_pack')),
  skin_type text,
  name text not null,
  description text,
  file_path text,                       -- private "creative" bucket until published
  file_info jsonb not null default '{}'::jsonb,   -- {format, width, height, bytes, original}
  meta jsonb not null default '{}'::jsonb,        -- colours for theme / name colour
  suggested_price integer check (suggested_price is null or suggested_price >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  shop_item_id uuid references public.shop_items(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists creative_submissions_task on public.creative_submissions (task_id);
create index if not exists creative_submissions_member on public.creative_submissions (member_id);
alter table public.creative_submissions enable row level security;
drop policy if exists "read own or admin submissions" on public.creative_submissions;
create policy "read own or admin submissions" on public.creative_submissions for select
  using (member_id = my_member_id(dojo_id) or has_role(dojo_id, array['owner', 'admin']::public.member_role[]));
grant select on public.creative_submissions to authenticated;
grant all on public.creative_submissions to service_role;

-- Storage: published skin art is public (it shows on plates and profiles); submissions stay private.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('skins', 'skins', true) on conflict (id) do update set public = true;
    insert into storage.buckets (id, name, public) values ('creative', 'creative', false) on conflict (id) do nothing;
  end if;
end $$;
