-- Access levels (part 2 of 2), boards, grades, VKF number, Elo approval.
-- Levels: owner (1) · admin (2) · board (3: EMB / BoA / BoT) · shiaisha (4) · non_shiaisha (5).
-- Safe to re-run.

-- ── Boards ──
create table if not exists public.board_memberships (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  board text not null check (board in ('emb', 'boa', 'bot')),
  position text not null default 'member' check (position in ('head', 'deputy', 'member')),
  created_at timestamptz not null default now(),
  unique (member_id, board)
);
alter table public.board_memberships enable row level security;
drop policy if exists "read boards" on public.board_memberships;
create policy "read boards" on public.board_memberships for select using (is_member(dojo_id));
drop policy if exists "admins manage boards" on public.board_memberships;
create policy "admins manage boards" on public.board_memberships for all
  using (has_role(dojo_id, '{owner,admin}')) with check (has_role(dojo_id, '{owner,admin}'));

-- EMB is exclusive; BoT and BoA can't hold Head/Deputy in each other.
create or replace function public.check_board_rules() returns trigger language plpgsql as $$
declare mid uuid := coalesce(new.member_id, old.member_id);
begin
  if exists (select 1 from board_memberships where member_id = mid and board = 'emb')
     and (select count(*) from board_memberships where member_id = mid) > 1 then
    raise exception 'EMB members cannot join another board';
  end if;
  if exists (select 1 from board_memberships a join board_memberships b on a.member_id = b.member_id
             where a.member_id = mid and a.board = 'bot' and b.board = 'boa'
               and (a.position in ('head', 'deputy') or b.position in ('head', 'deputy'))) then
    raise exception 'A BoT member cannot be Head or Deputy of BoA, and a BoA member cannot be Head or Deputy of BoT';
  end if;
  return null;
end $$;
drop trigger if exists board_rules on public.board_memberships;
create constraint trigger board_rules after insert or update on public.board_memberships
  deferrable initially deferred for each row execute function public.check_board_rules();

-- ── Members: bogu, grade ──
alter table public.members
  add column if not exists bogu boolean not null default false,
  add column if not exists grade text check (grade is null or grade ~ '^([1-9]kyu|[1-8]dan)$');
alter table public.members alter column role set default 'non_shiaisha';

-- Private grade evidence and VKF number.
alter table public.member_details
  add column if not exists grade_issued_on date,
  add column if not exists grade_issued_place text,
  add column if not exists certificate_path text,
  add column if not exists vkf_number text;

-- ── Existing data ──
-- Everyone already on the shiai ladder fought in bogu.
update public.members set role = 'shiaisha', bogu = true where role = 'member' and not is_bank;
update public.members set bogu = true where role in ('owner', 'admin', 'recorder', 'coach', 'emb') and not is_bank;
update public.members set grade = dan || 'dan' where grade is null and dan between 1 and 8;
-- Legacy roles become board members.
insert into public.board_memberships (dojo_id, member_id, board)
  select dojo_id, id, case role::text when 'emb' then 'emb' else 'bot' end from public.members
  where role::text in ('emb', 'coach', 'recorder') on conflict do nothing;
update public.members set role = 'board' where role::text in ('emb', 'coach', 'recorder');

-- ── Permissions ──
-- Board members act as legacy 'recorder' and 'coach'; EMB also as 'emb'
-- (approve members). Owner/admin keep everything.
create or replace function public.has_role(d uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members m where m.dojo_id = d and m.profile_id = auth.uid() and (
      m.role = any(roles)
      or (m.role::text in ('board', 'admin') and exists (
        select 1 from board_memberships b where b.member_id = m.id and (
          'recorder' = any(roles::text[]) or 'coach' = any(roles::text[]) or (b.board = 'emb' and 'emb' = any(roles::text[]))
        )))
    ))
$$;

-- Named permissions: manage, approve_members, grant_shc, adjust_elo, propose_elo, discipline.
create or replace function public.can(d uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select id, role::text as role from members where dojo_id = d and profile_id = auth.uid() limit 1),
       b as (select board from board_memberships where member_id = (select id from me))
  select coalesce((select case
    when role in ('owner', 'admin') then true
    when perm = 'manage' then role in ('recorder', 'coach', 'emb') or (role = 'board' and exists (select 1 from b))
    when perm = 'approve_members' then role = 'emb' or (role = 'board' and exists (select 1 from b where board = 'emb'))
    when perm = 'grant_shc' then role = 'emb' or (role = 'board' and exists (select 1 from b where board in ('emb', 'boa')))
    when perm = 'propose_elo' then role = 'board' and exists (select 1 from b where board = 'bot')
    when perm = 'discipline' then role = 'board' and exists (select 1 from b where board = 'boa')
    else false end from me), false)
$$;
grant execute on function public.can(uuid, text) to anon, authenticated, service_role;

-- Ledger: granting (grant, income, adjustment, referral, buy-back reward, opening)
-- needs grant_shc; other board members may still post purchases, decay, etc.
drop policy if exists "admins write ledger" on public.ledger;
create policy "admins write ledger" on public.ledger for insert with check (
  can(dojo_id, 'grant_shc') or (can(dojo_id, 'manage') and kind::text in ('purchase', 'match', 'decay', 'expiry', 'refund', 'bet'))
);
drop policy if exists "read own or admin orders" on public.orders;
create policy "read own or admin orders" on public.orders for select using (member_id = my_member_id(dojo_id) or can(dojo_id, 'manage'));
drop policy if exists "admins decide orders" on public.orders;
create policy "admins decide orders" on public.orders for update using (can(dojo_id, 'manage'));
drop policy if exists "admins manage shop" on public.shop_items;
create policy "admins manage shop" on public.shop_items for all using (can(dojo_id, 'manage')) with check (can(dojo_id, 'manage'));
drop policy if exists "read own or admin buy-backs" on public.buy_backs;
create policy "read own or admin buy-backs" on public.buy_backs for select using (member_id = my_member_id(dojo_id) or can(dojo_id, 'manage'));
drop policy if exists "admins manage buy-backs" on public.buy_backs;
create policy "admins manage buy-backs" on public.buy_backs for update using (can(dojo_id, 'manage'));

-- ── Elo changes: BoT proposes, owner/admin approve ──
alter table public.rating_adjustments
  add column if not exists status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  add column if not exists approved_by uuid references public.profiles(id),
  add column if not exists approved_at timestamptz;
drop policy if exists "admins adjust ratings" on public.rating_adjustments;
create policy "admins adjust ratings" on public.rating_adjustments for insert with check (
  created_by = auth.uid() and (can(dojo_id, 'adjust_elo') or (can(dojo_id, 'propose_elo') and status = 'pending'))
);
drop policy if exists "admins approve ratings" on public.rating_adjustments;
create policy "admins approve ratings" on public.rating_adjustments for update using (can(dojo_id, 'adjust_elo'));

-- ── Certificates: private storage bucket (server uploads with the service key) ──
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('certificates', 'certificates', false) on conflict (id) do nothing;
  end if;
end $$;

grant select, insert, update, delete on public.board_memberships to anon, authenticated;
grant all on public.board_memberships to service_role;
