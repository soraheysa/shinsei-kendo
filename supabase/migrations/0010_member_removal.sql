-- Removed members (members.active = false) keep their history but lose access:
-- they no longer count as members for any permission check. Safe to re-run.
create or replace function public.my_member_id(d uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where dojo_id = d and profile_id = auth.uid() and active limit 1
$$;

create or replace function public.is_member(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where dojo_id = d and profile_id = auth.uid() and active)
$$;

create or replace function public.has_role(d uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members m where m.dojo_id = d and m.profile_id = auth.uid() and m.active and (
      m.role = any(roles)
      or (m.role::text in ('board', 'admin') and exists (
        select 1 from board_memberships b where b.member_id = m.id and (
          'recorder' = any(roles::text[]) or 'coach' = any(roles::text[]) or (b.board = 'emb' and 'emb' = any(roles::text[]))
        )))
    ))
$$;

create or replace function public.can(d uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select id, role::text as role from members where dojo_id = d and profile_id = auth.uid() and active limit 1),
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
