-- SHC Program registration (most applicants are already club members):
--   RMIT student / staff: RMIT email + display name (+ optional referral code)
--   Alumni / other:       any email + full name + display name (+ optional referral code)
-- → EMB team confirms (and checks the fee transfer, if a fee is configured)
-- → member activated with a membership number and a personal referral code.
-- Everything else (contact, kendo background, emergency, body stats) is filled in
-- later on the member's own "Edit profile" page.

create type public.registration_status as enum ('pending_payment', 'payment_submitted', 'approved', 'rejected', 'withdrawn');
create type public.member_type as enum ('rmit', 'alumni', 'other');

alter table public.members
  add column if not exists member_type public.member_type,
  add column if not exists membership_no integer,
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.members(id);
create unique index if not exists members_referral_code on public.members (dojo_id, referral_code) where referral_code is not null;
create unique index if not exists members_membership_no on public.members (dojo_id, membership_no) where membership_no is not null;

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  member_type public.member_type not null,
  email text not null,                                  -- verified by sign-in
  rmit_email boolean not null default false,
  display_name text not null,
  full_name text,                                       -- required for alumni / other
  referral_code_used text,
  referred_by uuid references public.members(id),       -- set by the server after checking the code
  fee_due integer not null default 0,
  payment_reference text,
  payment_submitted_at timestamptz,
  consent boolean not null default false,
  status public.registration_status not null default 'payment_submitted',
  admin_note text,
  member_id uuid references public.members(id),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (consent),
  check (member_type = 'rmit' or full_name is not null)
);
create unique index registrations_one_open on public.registrations (dojo_id, profile_id) where status in ('pending_payment', 'payment_submitted');
alter table public.registrations enable row level security;

-- Applications are written by server actions (service key) so that referral
-- codes, email domains and fees are checked server-side; applicants and EMB read them.
create policy "read own application" on registrations for select using (profile_id = auth.uid());
create policy "emb reads applications" on registrations for select using (has_role(dojo_id, '{owner,admin,emb}'));
create policy "emb decides applications" on registrations for update using (has_role(dojo_id, '{owner,admin,emb}'));
create policy "emb adds members" on members for insert with check (has_role(dojo_id, '{owner,admin,emb}'));

alter table public.members add column if not exists registration_id uuid references public.registrations(id);

-- Private profile details: only the member and the board/coaches can read them
-- (the members table itself is readable by everyone in the dojo).
create table public.member_details (
  member_id uuid primary key references public.members(id) on delete cascade,
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  full_name text,
  phone text,
  date_of_birth date,
  student_id text,
  previous_dojo text,
  emergency_name text,
  emergency_phone text,
  medical_notes text,
  updated_at timestamptz not null default now()
);
alter table public.member_details enable row level security;
create policy "read own or board details" on member_details for select using (member_id = my_member_id(dojo_id) or has_role(dojo_id, '{owner,admin,emb,coach}'));
create policy "write own details" on member_details for insert with check (member_id = my_member_id(dojo_id));
create policy "update own details" on member_details for update using (member_id = my_member_id(dojo_id)) with check (member_id = my_member_id(dojo_id));

-- In-app notifications (EMB queue alerts, approvals, referral rewards).
create table public.notifications (
  id bigint generated always as identity primary key,
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (profile_id, read_at);
alter table public.notifications enable row level security;
create policy "read own notifications" on notifications for select using (profile_id = auth.uid());
create policy "mark own notifications read" on notifications for update using (profile_id = auth.uid());
