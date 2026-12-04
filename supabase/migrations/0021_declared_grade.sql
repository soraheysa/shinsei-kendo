-- Grade declared at sign-up without a certificate (Sò, 2026-12-04). Safe to re-run.
-- It becomes the member's self-declared grade when EMB confirms them (members.grade_verified = false);
-- the app treats it as no grade until the Board of Training verifies a certificate.
alter table public.registrations add column if not exists declared_grade text;
alter table public.registrations drop constraint if exists registrations_declared_grade_check;
alter table public.registrations add constraint registrations_declared_grade_check check (declared_grade is null or declared_grade ~ '^([12]kyu|[1-8]dan)$');
