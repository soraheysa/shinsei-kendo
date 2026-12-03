-- New enum values live in their own migration: Postgres cannot use a value
-- added to an enum inside the same transaction that adds it.
alter type public.member_role add value if not exists 'coach';
alter type public.member_role add value if not exists 'emb';      -- membership board: approves members
alter type public.ledger_kind add value if not exists 'income';
alter type public.ledger_kind add value if not exists 'decay';
alter type public.ledger_kind add value if not exists 'expiry';
alter type public.ledger_kind add value if not exists 'referral';
