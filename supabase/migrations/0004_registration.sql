-- Membership registration:
--   applicant signs in (verified email) → applies (optionally with a referral code)
--   → pays the membership fee by bank transfer and submits the reference
--   → EMB team confirms payment → member activated, referrer earns SHC.

create type public.registration_status as enum ('pending_payment', 'payment_submitted', 'approved', 'rejected', 'withdrawn');
create type public.member_type as enum ('student', 'staff', 'alumni', 'other');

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
  member_type public.member_type not null default 'student',
  full_name text not null,
  preferred_name text,
  email text not null,
  phone text,
  date_of_birth date,
  student_id text,
  kendo_since date,
  dan smallint,
  previous_dojo text,
  style text,
  height_cm numeric,
  weight_kg numeric,
  emergency_name text,
  emergency_phone text,
  medical_notes text,
  how_heard text,
  student_email boolean,
  referral_code_used text,
  referred_by uuid references public.members(id),       -- set by the server after checking the code
  fee_due integer not null default 0,
  payment_reference text,
  payment_submitted_at timestamptz,
  consent_data boolean not null default false,
  consent_safety boolean not null default false,
  status public.registration_status not null default 'pending_payment',
  admin_note text,
  member_id uuid references public.members(id),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (consent_data and consent_safety)
);
create unique index registrations_one_open on public.registrations (dojo_id, profile_id) where status in ('pending_payment', 'payment_submitted');
alter table public.registrations enable row level security;

-- Applications are written by server actions (service key) so that referral
-- codes and fees are checked server-side; applicants and the EMB team read them.
create policy "read own application" on registrations for select using (profile_id = auth.uid());
create policy "emb reads applications" on registrations for select using (has_role(dojo_id, '{owner,admin,emb}'));
create policy "emb decides applications" on registrations for update using (has_role(dojo_id, '{owner,admin,emb}'));
create policy "emb adds members" on members for insert with check (has_role(dojo_id, '{owner,admin,emb}'));

alter table public.members add column if not exists registration_id uuid references public.registrations(id);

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
