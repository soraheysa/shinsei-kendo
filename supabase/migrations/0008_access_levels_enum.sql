-- Access levels (part 1 of 2): new role values. Run this file on its own
-- first: Postgres can't use new enum values in the same transaction.
alter type public.member_role add value if not exists 'board';
alter type public.member_role add value if not exists 'shiaisha';
alter type public.member_role add value if not exists 'non_shiaisha';
