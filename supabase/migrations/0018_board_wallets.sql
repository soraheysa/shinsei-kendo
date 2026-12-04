-- Board wallets (Sò, 2026-12-04). Safe to re-run.
-- Each board (EMB, BoA, BoT) gets a ledger account, stored like the Central Bank: a members row with is_bank = true
-- and wallet_board set. The app keeps these rows out of the member lists. Board quests are paid from them.
alter table public.members add column if not exists wallet_board text;
alter table public.members drop constraint if exists members_wallet_board_check;
alter table public.members add constraint members_wallet_board_check check (wallet_board is null or wallet_board in ('emb', 'boa', 'bot'));
create unique index if not exists members_wallet_board_key on public.members (dojo_id, wallet_board) where wallet_board is not null;

insert into public.members (dojo_id, slug, display_name, role, is_bank, wallet_board)
select d.id, 'wallet-' || w.board, w.label, 'admin', true, w.board
from public.dojos d
cross join (values ('emb', 'EMB wallet'), ('boa', 'BoA wallet'), ('bot', 'BoT wallet')) as w(board, label)
where d.slug = 'shinsei'
on conflict (dojo_id, slug) do nothing;

-- Bounty quests (Sò, 2026-12-04): a reward for beating, or scoring an ippon on, a target player.
-- The condition is the quest's subtype ('win' or 'ippon'); it settles itself from recorded bouts.
alter table public.tasks add column if not exists target_member uuid references public.members(id) on delete set null;
