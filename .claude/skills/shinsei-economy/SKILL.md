---
name: shinsei-economy
description: Shinsei SHC (koban) economy rules - income, decay, transfers, market, quests and board wallets, congratulation bonus, gacha, skins and Creative quests, activity dashboard, transaction history. Use before changing money flows or these pages.
---

# SHC economy, quests, gacha, skins

SHC balance = sum of `ledger` rows (append-only). Inventory = sum of `inventory_moves`.

## SHC flows

- Semester income 100 (bogu only) + board seat bonus; transfers 3% fee.
- Decay 3%/day after 14 days inactive (active = bout or quest in 14 days; also practice/training/event
  check-ins), wipe at semester end.
- Market buffs/nerfs/hayasuburi instant; club items need EMB CFO then Head of EMB.
- **Congratulation bonus** (Sò 2026-12-16, `engine/promotion.ts`, rules.shc.promotionBonus, no SQL): bank pays
  new bogu, 2 kyu, 1 kyu, 1 dan +20, 2 dan +25, 3 dan +35, 4 dan +50, 5 dan +70, 6 dan+ +100 (ledger "grant",
  Inbox/push note), once per step per member (memo guard). Grade bonus only for a step up from a held grade
  (not first/entry grades or re-verifying); bogu via exam or admin toggle, not sign-up entry.

## Quests (`engine/quests.ts`)

- Every new quest is given by a board (Sò 2026-12-17): EMB/BoA/BoT, posted by a seat on it (L1/L2 any board),
  paid from that board's wallet, Head approval unless L2+. Chores always EMB, paid from the EMB fund
  (`payingBoard`/`giverFor`; old club chores too). Personal and club posting removed (old ones still run;
  creative stays house-paid).
- Bounty: only a fighter with lower Elo than the target collects, Elo going into the bout (Sò 2026-12-16).
- Donation per unit, weekly chores.
- Taikai: reported from the tournament day; once that day is over it expires (off the board, into the
  Expired list, still reportable; computed from tasks.event_on, no SQL; Sò 2026-12-16).
- Confirmed by the quest giver, never the doer.
- Tabs (Sò 2026-12-16): My quest history (`?tab=history`: quests I took + quests I posted) and Posting history
  (`?tab=posted`: every quest posted, status/takers/paid out, `postedStatus`/`postedTally`; pending/rejected
  only L3+ and poster).

## Gacha v2 (Sò 2026-12-16, SQL 35, `engine/gacha.ts`, rules.gacha version 2; v1 SQL 29)

- 1 FREE pull per member per Vietnam day (lighter free table, no punishments, ~3.5 SHC avg), then unlimited
  paid pulls 10 SHC or 5 for 45, plus free pull tickets won from the gacha.
- Tiers punish/blank/common/uncommon/rare/epic/legend/mythic; kinds shc/item/ticket/skin/duty (hayasuburi owed,
  honor system)/secret. Curses capped at balance.
- Two-step pity over all pulls (lands on paid pulls only): a Rare ITEM within every 10; Epic (item or SHC) odds
  +5%/pull after 35, certain at 50; Legendary/Mythic never forced.
- State (tickets, pity, free used) replayed from gacha_pulls (paid, tier, tickets columns). Amounts are
  placeholders Sò will set. Scrolls = buff/nerf for bogu, SHC value for others.
- SECRET rates: quests/gacha owner/admin only (also editor for both tables + pity). A stored v1 table is
  ignored. Not decay activity. Launch pop-up from rules.gacha.launchOn.

## Skins & Creative quests (SQL 30, `engine/skins.ts`, `creative/`)

- shop_items.category "skin" ("card_pack" reserved for TCG), skin_type plate/badge/theme/name/banner/hanko/koban,
  art in public bucket `skins`. Owned = inventory_moves, worn = members.equipped {slot: item id}, read via
  `lib/skinData.ts` lookOf().
- Creative quests (tasks.category "creative", subtype = skin type) posted only by owner/admin in /creative;
  entries (creative_submissions, private bucket `creative`) file-checked against SKIN_SPECS, reviewed by
  owner/admin (approve pays reward from bank), then published with a price.
- Sale: buyer pays bank, bank pays creator rules.skins.creatorShare (default 30%, per-skin override) as ledger
  kind "royalty".
- Quest cards have the submit form + "My entries" (`creative/MyEntries.tsx`: sent, file check, reviewer + time,
  note, reward paid); submitting shows an "Entry received" receipt (Sò 2026-12-17).
- Drive archive (Sò 2026-12-16, `lib/gdrive.ts`, `lib/creativeArchive.ts`, no SQL): pending entries stay in
  Supabase; once sent back, withdrawn or published, the original moves to "Shinsei Creative entries" on Sò's
  Drive (file_info.drive, shown via creative/file/[id]). Env GOOGLE_DRIVE_CLIENT_ID/SECRET/REFRESH_TOKEN
  (OAuth, drive.file scope); unset = files stay in Supabase.

## Admin views

- **Activity dashboard** (Sò 2026-12-16, `engine/dashboard.ts`, `admin/dashboard`, no SQL): owner/admin/EMB.
  Period 7/30/90 days, semester, all. SHC volume (vs previous period), daily volume + daily active charts,
  volume by type, money flow (faucets/sinks/member-to-member, minted/burned, wallet balances), wealth spread
  (top 10% share, Gini, median), average earned, 7/14/30-day actives, lifetime value per member, activity mix,
  active ranking (bout/quest 3, check-ins 2, bet/gacha/market/transfer 1), going-quiet list.
- **Transaction history** (`lib/transactionsData.ts`, `admin/transactions` + `/export` CSV): whole ledger with
  filters, owner/admin/EMB (`isEmb`).

## Deeper sources

- `docs/ARCHITECTURE.md` section 5
- Memory: `shinsei-quests-wallets`, `shinsei-daily-gacha`, `shinsei-skins-creative`, `shinsei-admin-dashboard`,
  `shinsei-wealth-tax` (proposal), `shinsei-challenges-betting` (market)
- Tests: `npx vitest run src/lib/engine/{quests,shc,shcStats,gacha,promotion,dashboard,payouts,skins}.test.ts`
