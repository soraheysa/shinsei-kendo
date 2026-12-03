-- Round 2: live recorder, coaching (assessments + body metrics), SHC policies.

alter type public.member_role add value if not exists 'coach';
alter type public.ledger_kind add value if not exists 'income';
alter type public.ledger_kind add value if not exists 'decay';
alter type public.ledger_kind add value if not exists 'expiry';

-- Live recorder: full event log (timer, ippon timestamps, hansoku reasons,
-- cancellations with reasons, technique notes) stored with the bout.
alter table public.matches
  add column if not exists events jsonb not null default '[]'::jsonb,
  add column if not exists red_hansoku smallint not null default 0,
  add column if not exists white_hansoku smallint not null default 0,
  add column if not exists regulation_sec integer;

-- Only designated personnel (owner, admin, recorder) log results.
drop policy if exists "submit matches" on public.matches;
create policy "officials log matches" on public.matches for insert with check (
  has_role(dojo_id, '{owner,admin,recorder}') and recorded_by = auth.uid()
);

-- Coach assessments: radar scores + remark.
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  coach_id uuid references public.members(id),
  assessed_on date not null default current_date,
  scores jsonb not null default '{}'::jsonb,       -- {"Footwork": 7, ...} 1–10
  remark text,
  visible_to_member boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.assessments (member_id, assessed_on);
alter table public.assessments enable row level security;
create policy "coaches read assessments" on assessments for select using (has_role(dojo_id, '{owner,admin,coach}'));
create policy "member reads own visible assessments" on assessments for select using (member_id = my_member_id(dojo_id) and visible_to_member);
create policy "coaches write assessments" on assessments for insert with check (has_role(dojo_id, '{owner,admin,coach}') and created_by = auth.uid());
create policy "coaches edit assessments" on assessments for update using (has_role(dojo_id, '{owner,admin,coach}'));

-- Physical / stamina stats. Private: the member and coaches only.
create table public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  measured_on date not null default current_date,
  metrics jsonb not null default '{}'::jsonb,      -- {"weight_kg": 68, "grip_kg": 45}
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.body_metrics (member_id, measured_on);
alter table public.body_metrics enable row level security;
create policy "read own or coach body metrics" on body_metrics for select using (member_id = my_member_id(dojo_id) or has_role(dojo_id, '{owner,admin,coach}'));
create policy "write own or coach body metrics" on body_metrics for insert with check ((member_id = my_member_id(dojo_id) or has_role(dojo_id, '{owner,admin,coach}')) and created_by = auth.uid());

-- Buy-back: when SHC hits 0, a member asks to buy back in; an admin assigns
-- the challenge for their level and approves it when done.
create type public.buyback_status as enum ('requested', 'assigned', 'completed', 'failed', 'cancelled');
create table public.buy_backs (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  level integer not null,
  challenge text not null,
  reward integer not null check (reward >= 0),
  status public.buyback_status not null default 'requested',
  decided_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.buy_backs enable row level security;
create policy "read own or admin buy-backs" on buy_backs for select using (member_id = my_member_id(dojo_id) or has_role(dojo_id, '{owner,admin}'));
create policy "request own buy-back" on buy_backs for insert with check (member_id = my_member_id(dojo_id) and status = 'requested');
create policy "admins manage buy-backs" on buy_backs for update using (has_role(dojo_id, '{owner,admin}'));

create or replace function public.confirm_match(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m matches;
begin
  select * into m from matches where id = p_match for update;
  if m.status <> 'pending' then raise exception 'match is not pending'; end if;
  if not has_role(m.dojo_id, '{owner,admin,recorder}') then raise exception 'only designated personnel can confirm'; end if;
  update matches set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_match;
end $$;
