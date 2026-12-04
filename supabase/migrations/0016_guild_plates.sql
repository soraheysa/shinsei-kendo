-- Guild plates (Sò, 2026-12-04): pronouns, profile photo and star sign on members. Safe to re-run.
alter table public.members add column if not exists pronouns text;
alter table public.members add column if not exists avatar_path text;
-- Star sign only (not the birth date), so it can be shown on everyone's plate.
alter table public.members add column if not exists zodiac text;

update public.members m set zodiac = case
    when md between '0321' and '0419' then 'aries'      when md between '0420' and '0520' then 'taurus'
    when md between '0521' and '0620' then 'gemini'     when md between '0621' and '0722' then 'cancer'
    when md between '0723' and '0822' then 'leo'        when md between '0823' and '0922' then 'virgo'
    when md between '0923' and '1022' then 'libra'      when md between '1023' and '1121' then 'scorpio'
    when md between '1122' and '1221' then 'sagittarius' when md between '0120' and '0218' then 'aquarius'
    when md between '0219' and '0320' then 'pisces'     else 'capricorn' end
  from (select member_id, to_char(date_of_birth, 'MMDD') as md from public.member_details where date_of_birth is not null) x
  where x.member_id = m.id and m.zodiac is null;

-- Profile photos: public bucket (photos show on plates); uploads go through the app's server.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict (id) do update set public = true;
