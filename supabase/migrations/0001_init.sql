-- Shinsei Challengers schema (Supabase / Postgres 15)
-- Multi-tenant: every row belongs to a dojo; dojos can join an alliance.
-- Derived numbers (Elo, tiers, W/D/L) are NOT stored: the app replays
-- confirmed matches with the dojo's rule set. Money (SHC) lives in a ledger.

create extension if not exists "pgcrypto";

-- ───────────── tenancy ─────────────
create table public.alliances (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.dojos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  alliance_id uuid references public.alliances(id),
  rules jsonb not null default '{}'::jsonb,       -- RuleSet (see src/lib/engine/types.ts)
  currency_code text not null default 'SHC',
  currency_name text not null default 'Shinsei Hayasuburi Credit',
  public_leaderboard boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────────── people ─────────────
create table public.profiles (               -- one per login (auth.users)
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create type public.member_role as enum ('owner', 'admin', 'recorder', 'member');

create table public.members (                -- a person's membership in one dojo
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,  -- null until they log in
  invite_email text,                          -- auto-links on first login
  slug text not null,
  display_name text not null,
  role public.member_role not null default 'member',
  dan smallint,
  kendo_since date,
  style text,                                 -- e.g. itto, nito
  is_bank boolean not null default false,     -- the Central Bank account
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (dojo_id, slug)
);
create index on public.members (profile_id);

-- ───────────── seasons ─────────────
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date,
  is_active boolean not null default false,
  rules jsonb,                                -- optional per-season override
  created_at timestamptz not null default now()
);

create table public.season_entries (
  season_id uuid not null references public.seasons(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  start_rating numeric,                       -- null = rules.elo.defaultRating
  primary key (season_id, member_id)
);

-- ───────────── shiai ─────────────
create type public.match_status as enum ('pending', 'confirmed', 'disputed', 'void');

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  season_id uuid references public.seasons(id),
  played_on date not null default current_date,
  seq integer not null default 0,
  red_id uuid not null references public.members(id),
  white_id uuid not null references public.members(id),
  red_marks text[] not null default '{}',     -- e.g. {Ⓜ,K}
  white_marks text[] not null default '{}',
  duration_sec integer,
  encho boolean not null default false,
  bet integer not null default 0 check (bet >= 0),
  buffs jsonb not null default '[]'::jsonb,   -- marketplace effects applied to this bout
  status public.match_status not null default 'pending',
  source text not null default 'app',         -- 'app' | 'legacy-sheet'
  shc_settled boolean not null default false, -- true once SHC posted to ledger
  legacy jsonb,                               -- original sheet tiers etc.
  notes text,
  recorded_by uuid references public.profiles(id),
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (red_id <> white_id)
);
create index on public.matches (dojo_id, played_on, seq);

-- ───────────── SHC economy ─────────────
create type public.ledger_kind as enum ('opening', 'match', 'purchase', 'grant', 'buy_in', 'refund', 'adjustment', 'transfer');

create table public.ledger (
  id bigint generated always as identity primary key,
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  from_member uuid references public.members(id),  -- null = minted by bank
  to_member uuid references public.members(id),    -- null = burned / bank
  amount integer not null check (amount > 0),
  kind public.ledger_kind not null,
  match_id uuid references public.matches(id),
  order_id uuid,
  memo text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.ledger (dojo_id, created_at);

create type public.shop_category as enum ('buff', 'nerf', 'item', 'haya_skip', 'haya_grant');

create table public.shop_items (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  category public.shop_category not null,
  name text not null,
  description text,
  price integer,                              -- null = price not set yet
  unit text,                                  -- e.g. 'per bout', 'per haya'
  stock integer,
  active boolean not null default true,
  sort integer not null default 0
);

create type public.order_status as enum ('pending', 'approved', 'rejected', 'fulfilled', 'cancelled');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id),
  target_member_id uuid references public.members(id),   -- nerf/haya_grant target
  lines jsonb not null,                       -- [{item_id, name, qty, price}]
  total integer not null check (total >= 0),
  status public.order_status not null default 'pending',
  note text,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- ───────────── helpers ─────────────
create or replace function public.my_member_id(d uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where dojo_id = d and profile_id = auth.uid() limit 1
$$;

create or replace function public.has_role(d uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where dojo_id = d and profile_id = auth.uid() and role = any(roles))
$$;

create or replace function public.is_member(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where dojo_id = d and profile_id = auth.uid())
$$;

-- Balance view (sum of ledger)
create or replace view public.balances with (security_invoker = true) as
select m.dojo_id, m.id as member_id,
  coalesce((select sum(amount) from ledger l where l.to_member = m.id), 0)
  - coalesce((select sum(amount) from ledger l where l.from_member = m.id), 0) as balance
from members m;

-- New login → profile, and claim any member rows invited by that email.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, display_name, avatar_url)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  update members set profile_id = new.id
   where profile_id is null and lower(invite_email) = lower(new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ───────────── row level security ─────────────
alter table public.alliances enable row level security;
alter table public.dojos enable row level security;
alter table public.profiles enable row level security;
alter table public.members enable row level security;
alter table public.seasons enable row level security;
alter table public.season_entries enable row level security;
alter table public.matches enable row level security;
alter table public.ledger enable row level security;
alter table public.shop_items enable row level security;
alter table public.orders enable row level security;

create policy "read alliances" on alliances for select using (true);
create policy "read dojos" on dojos for select using (true);
create policy "admins edit dojo" on dojos for update using (has_role(id, '{owner,admin}'));

create policy "own profile" on profiles for select using (id = auth.uid());
create policy "update own profile" on profiles for update using (id = auth.uid());

create policy "members read roster" on members for select using (is_member(dojo_id) or (select public_leaderboard from dojos where id = dojo_id));
create policy "admins manage roster" on members for all using (has_role(dojo_id, '{owner,admin}')) with check (has_role(dojo_id, '{owner,admin}'));

create policy "read seasons" on seasons for select using (is_member(dojo_id) or (select public_leaderboard from dojos where id = dojo_id));
create policy "admins manage seasons" on seasons for all using (has_role(dojo_id, '{owner,admin}')) with check (has_role(dojo_id, '{owner,admin}'));
create policy "read entries" on season_entries for select using (exists (select 1 from seasons s where s.id = season_id and (is_member(s.dojo_id) or (select public_leaderboard from dojos where id = s.dojo_id))));
create policy "admins manage entries" on season_entries for all using (exists (select 1 from seasons s where s.id = season_id and has_role(s.dojo_id, '{owner,admin}')));

create policy "read matches" on matches for select using (is_member(dojo_id) or (select public_leaderboard from dojos where id = dojo_id));
-- Any member may submit a bout they fought in (pending); recorders/admins may submit any bout.
create policy "submit matches" on matches for insert with check (
  is_member(dojo_id) and status = 'pending' and recorded_by = auth.uid()
  and (has_role(dojo_id, '{owner,admin,recorder}') or my_member_id(dojo_id) in (red_id, white_id))
);
-- Recorders/admins confirm or void; the opponent confirms through the confirm_match() RPC.
create policy "officials update matches" on matches for update using (has_role(dojo_id, '{owner,admin,recorder}'));

create policy "members read ledger" on ledger for select using (is_member(dojo_id));
create policy "admins write ledger" on ledger for insert with check (has_role(dojo_id, '{owner,admin}'));

create policy "read shop" on shop_items for select using (is_member(dojo_id));
create policy "admins manage shop" on shop_items for all using (has_role(dojo_id, '{owner,admin}')) with check (has_role(dojo_id, '{owner,admin}'));

create policy "read own or admin orders" on orders for select using (member_id = my_member_id(dojo_id) or has_role(dojo_id, '{owner,admin}'));
create policy "place own orders" on orders for insert with check (member_id = my_member_id(dojo_id) and status = 'pending');
create policy "admins decide orders" on orders for update using (has_role(dojo_id, '{owner,admin}'));
create policy "cancel own pending order" on orders for update using (member_id = my_member_id(dojo_id) and status = 'pending') with check (status = 'cancelled');

-- Opponent (or official) confirms a pending bout.
create or replace function public.confirm_match(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m matches; me uuid;
begin
  select * into m from matches where id = p_match for update;
  if m.status <> 'pending' then raise exception 'match is not pending'; end if;
  me := my_member_id(m.dojo_id);
  if not (has_role(m.dojo_id, '{owner,admin,recorder}')
          or (me in (m.red_id, m.white_id) and m.recorded_by is distinct from auth.uid())) then
    raise exception 'only the opponent or an official can confirm';
  end if;
  update matches set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_match;
end $$;
