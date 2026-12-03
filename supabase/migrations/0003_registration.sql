-- Member registration: a signed-in person applies to join a dojo; an admin approves.

create type public.registration_status as enum ('pending', 'approved', 'rejected', 'withdrawn');

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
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
  consent_data boolean not null default false,
  consent_safety boolean not null default false,
  status public.registration_status not null default 'pending',
  admin_note text,
  member_id uuid references public.members(id),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (consent_data and consent_safety)
);
create unique index registrations_one_open on public.registrations (dojo_id, profile_id) where status = 'pending';
alter table public.registrations enable row level security;

create policy "apply to join" on registrations for insert with check (profile_id = auth.uid() and status = 'pending');
create policy "read own application" on registrations for select using (profile_id = auth.uid());
create policy "admins read applications" on registrations for select using (has_role(dojo_id, '{owner,admin}'));
create policy "admins decide applications" on registrations for update using (has_role(dojo_id, '{owner,admin}'));
create policy "withdraw own application" on registrations for update using (profile_id = auth.uid() and status = 'pending') with check (status = 'withdrawn');

-- Private contact details stay on the registration; the member row holds what the club shows.
alter table public.members add column if not exists registration_id uuid references public.registrations(id);

-- Verification helpers: semester invite codes (admin-only, never readable by applicants)
create table public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  dojo_id uuid not null references public.dojos(id) on delete cascade,
  code text not null,
  label text,
  expires_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (dojo_id, code)
);
alter table public.invite_codes enable row level security;
create policy "admins manage invite codes" on invite_codes for all using (has_role(dojo_id, '{owner,admin}')) with check (has_role(dojo_id, '{owner,admin}'));

alter table public.registrations
  add column if not exists invite_code_ok boolean,
  add column if not exists student_email boolean;
