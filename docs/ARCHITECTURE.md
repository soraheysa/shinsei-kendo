# Shinsei Challengers: architecture and roadmap

## Summary

- **What it is:** one web platform for RMIT Shinsei Kendo Club covering the Kendo Elo ladder with player profiles, the SHC economy and marketplace, and shiai tracking, behind a login. Dojo information pages come later.
- **Official rank:** Kendo Elo (decided 2026-12-03). The old Rank Points system is kept as an archive and reproduced exactly from the sheet.
- **Stack:** Next.js 15 + Supabase (Postgres, Auth, Row Level Security) on Vercel. Both free tiers fit a student club comfortably.
- **Built for growth:** every row belongs to a dojo, dojos can join an alliance, and each dojo stores its own rule set (Elo constants, tiers, SHC rules) as data, not code.
- **Status:** MVP built and tested. Waiting on a few business rules (below) and on the GitHub repo + Supabase project to go live.

---

## 1. Product framing

| | |
|---|---|
| **Problem** | The Challengers program runs on a Google Sheet + Tally form. Results are typed by one person, tiers are typed by hand per bout, SHC purchases are not posted to balances (Transaction History is empty), and members cannot see their own stats. |
| **Users** | Members (challenge, record, check rank, spend SHC) · Recorders/senpai (confirm bouts) · Admins (approve orders, grant SHC, set prices) · Researcher (you: tune and evaluate the rating model). |
| **Jobs to be done** | "Who should I challenge next and what do I risk?" · "What's my rank and how did I get here?" · "Can I afford a nerf for Thursday?" · "Is the rating model actually predictive?" |
| **Success metrics** | Bouts recorded per week · share of bouts confirmed within 24 h · active challengers per month · SHC orders processed · Brier score of the rating model trending down. |

## 2. Architecture

```
Browser ──► Next.js on Vercel (server components + server actions)
              │   pure TS engine: replay(matches, rules) → ratings, tiers, stats
              ▼
           Supabase: Postgres + Auth (email link / Google) + Row Level Security
```

**Key design choice: replay, don't store.** Ratings, tiers and W/D/L are not saved in the database. The app replays all confirmed bouts through the dojo's rule set on each request (milliseconds for thousands of bouts). Benefits: changing a constant re-rates history consistently, back-dated corrections just work, and the research lab can run alternative models on the same data. Money is the exception: SHC lives in an append-only ledger because payments must never change after the fact.

## 3. Data model

| Table | Purpose |
|---|---|
| `alliances`, `dojos` | Tenancy. `dojos.rules` holds the RuleSet JSON. |
| `profiles` | One per login (Supabase auth user). |
| `members` | A person in a dojo: role (owner/admin/recorder/coach/emb/member), membership number, personal referral code, who referred them, dan, start date, `invite_email` for auto-linking on first login, `is_bank` for the Central Bank. |
| `seasons`, `season_entries` | Season windows and each member's starting rating. |
| `matches` | Red/white, ippon marks as arrays (`{Ⓜ,K}`), duration, encho, stake, status (pending → confirmed / disputed / void), who recorded and confirmed. |
| `ledger` | Every SHC movement: opening, match, purchase, grant, buy_in, refund, adjustment, transfer. Balance = sum. |
| `shop_items`, `orders`, `inventory_moves` | Market catalogue (buff, nerf, item, haya_skip, haya_grant), item orders awaiting EMB CFO/Head approval, and each member's owned items (signed qty moves). |

**Access rules (enforced in Postgres, tested):** members read their dojo's data; a member can submit only bouts they fought, and cannot confirm their own submission; only admins write the ledger or approve orders; recorders and admins confirm or void any bout.

## 4. Rating model (official)

- Expected score `E = 1 / (1 + 10^((Rb − Ra)/400))`
- Update `R' = R + K · M · (S − E)`, with `K = 800/(N+20) + 10`
- `M = Ippon factor × Time factor`. Ippon factor: 2–0 = 1.5, 2–1 = 1.2, 1–0 = 1.1, draw 1–1 = 1.1, draw 0–0 = 1.0. Time factor `1 + ((Tmax − t)/Tmax) · 0.5`, with draws, encho and unknown time = 1.0.
- **Starting rating (proposal):** `1200 + 2 × season-start Rank Points`, so the opening ladder matches the order members already know.
- **Tier bands (proposal):** the old bands translated with the same formula: Challenger ≥ 1560, Diamond ≥ 1480, Platinum ≥ 1400, Gold ≥ 1320, Silver ≥ 1240, Bronze below.
- **Tmax (proposal):** 90 s, since most full-time bouts on the sheet are logged at 90.

Replaying the 142 sheet bouts with these settings gives: Sò 1764 Challenger · Thông 1531 Diamond · Dũng 1437 Platinum · Khoa (itto) 1364, Khoa (nitou) 1361, Bảo 1335, An 1330 Gold · Châu 1250 Silver · the rest Bronze.

**Early research signal:** on this history the model's Brier score is 0.092 (coin flip = 0.25). Seeding from legacy points improves it versus a flat 1200 start (0.111), while switching off the ippon and time factors barely changes it (0.092). That is a good first MSc question: does margin-of-victory help prediction in kendo, or only fairness?

## 5. SHC economy

- **Opening balances** are carried over from the sheet's Current SHC column, plus a 5,000 SHC Central Bank reserve.
- **Stake settlement (Sò, 2026-12-03, `engine/stake.ts`):** both players stake the same amount. From `shc.flatStakeFrom` (2026-12-03) it is a straight bet: the loser pays the stake, the winner receives it minus `shc.winTax` (8%), which goes to the bank. A draw moves nothing. Bouts before that date keep the old rule `round(stake × 2 × M × (S − E))` so settled history stays as paid. A stake cannot exceed either player's balance.
- **Market (2026-12-04):** buffs, nerfs and hayasuburi are bought at once if the balance covers them (ledger `purchase` to the Central Bank) and land in the member's inventory (`inventory_moves`, +qty per buy, −qty per use; the wallet sums them). Club items (category `item`) become an order with `stage` `cfo` → `head`: the EMB CFO approves first, then the Head of EMB, and credit is taken on the Head's approval. With no CFO/Head seated, owner/admin sign that step. Prices are edited in Admin → Market prices.
- **Hayasuburi** are sold and used in blocks of 10. The wallet lets a member skip their own (haya_skip) or grant to another member (haya_grant); admins and the target are notified.
- **Buffs/nerfs on challenges:** once a challenge is accepted, either fighter can use an owned buff/nerf (matched to `MODIFIERS` by `shopItem` name). It's taken from inventory and stored on `challenges.modifiers` (`{key, by, item, moveId}`); taking it back, cancelling or voiding returns it. Starting the challenge pre-loads them in the recorder. Recorders can still add any modifier in the recorder without touching anyone's inventory.
- **Grants/charges:** admin posts hayasuburi rewards, attendance, buy-ins or corrections, each logged with who posted it.

## 6. Roadmap

| Phase | Scope | Status |
|---|---|---|
| **0. Foundations** | Engine with sheet parity tests, schema + RLS, seed from sheet, demo mode | Done |
| **1. MVP live** | Login, ladder, profiles, shiai record/confirm, wallet, market with approvals, admin desk, research lab | Built; needs repo + Supabase + Vercel |
| **2. Club ops** | Admin UI for roster, prices, seasons; challenge invitations ("I challenge you on Thursday"); buff/nerf attached to a specific bout; notifications | Next |
| **3. Season mechanics** | Season reset rules, tier snapshots, rewards, decay for inactivity, buy-ins | After rules are set |
| **4. Research** | Glicko-2 and TrueSkill variants side by side, export to CSV/Parquet, calibration plots | For MSc |
| **5. Multi-dojo** | Dojo onboarding, alliance ladder, inter-dojo bouts, public dojo pages | Later |
| **6. Dojo website** | About, schedule, join form, news | Later |

## 7. Round 2 (2026-12-03): rules confirmed and new features

**Rules confirmed by Sò**
- ▲ is a hansoku note, not a point. Two hansoku by the same player give the opponent one ippon (H). On paper only the 1st and 3rd hansoku are written. If both players reach their second hansoku at the same moment while tied (1–1, one hansoku each), both are noted, then removed, and counting starts fresh.
- Only designated personnel (role recorder, admin or owner) log results.
- SHC comes from admin awards and semester income, plus match stakes. Unused credit decays: 14 days grace, then 3% per inactive day (compounding), and a whole semester (120 days) without a bout wipes the balance. The clock starts at launch (2026-12-03), not at old sheet bouts.
- Buy-back: at 0 SHC a member can buy back in by completing a challenge; each buy-back within 120 days makes the next one harder. The challenge ladder is a placeholder until the board sets it.

**Effect on history:** with ▲ read correctly, 3 of the 142 sheet bouts change result (Thông ▲ vs Duy and Sò ▲ vs ▲ Thông become 0–0 draws; Thông ▲ vs ▲Ⓣ Mizuki becomes a Mizuki win) and 3 change scoreline only. The archive of old Rank Points still reproduces the sheet exactly.

**New features**
| Feature | What it does |
|---|---|
| Live shiai recorder | Start/pause (hajime/yame) with a running clock, auto-stop at time and on every ippon, encho, M/K/D/T buttons per side with timestamps, hansoku with reason dropdown, simultaneous hansoku, cancel ippon with reason dropdown, optional technique + note per ippon, undo, survives a page refresh, commit with summary. Stores the full event log with the bout. |
| Coach assessments | Coaches score 10 dimensions (1–10) and leave remarks. Profile shows a radar chart: latest vs previous vs dojo average. Private to the member and coaches; coaches can mark a remark coaches-only. |
| Physical stats | Height, weight, grip and pull strength, push-ups and hayasuburi per minute, plank, 2.4 km run, resting heart rate, with change since first measurement. Member or coach can add. Private. |
| SHC policies | Semester income button, inactivity decay preview and posting, buy-back request and approval. |
| Registration | Shinsei Challengers sign-up, kept short because most applicants are already club members. **RMIT student / staff**: sign in with an @rmit.edu.vn email (enforced server-side), display name, optional invitation code. **Alumni / Others**: any email, full name, display name, optional invitation code. The EMB team (`emb` role, plus owner/admin) gets an in-app notification and a badge on Admin, then confirms or rejects. Confirming gives a membership number and a personal invitation (referral) code, and pays the referrer the referral reward (default 50 SHC). `/join?ref=CODE` pre-fills the code. Everything else (contact, kendo background, emergency contact, medical notes, height/weight) is filled in on **My profile** after confirmation; private fields live in `member_details`, readable only by the member, the board and coaches. An optional per-type fee with a bank-transfer step is still supported in `rules.registration` but is off by default. |

## 7b. Recorder v2 (2026-12-03): buffs/nerfs, live estimate, team matches

- **Modifiers** (`engine/modifiers.ts`): a buff lands on the buyer, a nerf on the opponent. Each side gets its own rules: ippon value (×2), ippon to win (3), head start (½ or 1), starting hansoku, toriketsu, targets that don't count. A ½ head start wins a level bout at time-up. Extra Life is recorded only (rule TBD).
- **Live estimate** (`engine/forecast.ts`): each side scores at a Poisson rate set by the Elo gap (club base rate 0.0214 ippon/s); the bout is walked second by second under the modified rules. Even players: 36 / 28 / 36, matching the club's 27.6 % draw rate.
- **Elo with modifiers**: the expectation is shifted by how much the buffs/nerfs move the pre-bout estimate, so a buffed win earns less and a nerfed loss costs less. No modifiers → unchanged.
- **Team matches** (`engine/team.ts`, table `team_matches`): any X vs Y; positional (wins, then ippon, then daihyōsen) or kachinuki (winner stays, a draw sends both off). The daihyōsen is ippon shōbu. Every bout is also an individual bout for Elo.
- **Storage** (migration 0006): `matches.modifiers`, `matches.outcome`, `matches.team_match_id`, `matches.team_position`. The server re-derives the result from the event log under the bout's rules.

## 7c. Recalibration, challenges, spectator betting (2026-12-03)

- **Recalibrate** (Admin): bulk-set Elo and SHC. Elo changes are `rating_adjustments` rows (delta, reason) applied at their point in the replay timeline; SHC changes are ledger `adjustment` rows. Nothing is overwritten.
- **Challenges** (`challenges`): pending → accepted → live → done (or declined / cancelled / void). The opponent is notified; accepted bouts are listed as upcoming; a court admin starts one, which opens the recorder pre-filled and closes betting. Committing links the bout (`matches.challenge_id`).
- **Betting** (`bets`, `engine/betting.ts`): any member except the fighters, up to `betting.maxStake` per bout; stakes go to the bank. Every bet is against the house at fair odds fixed when placed (1/p from the plain Elo estimate, draws excluded, capped at `maxOdds`). A winner gets stake + winnings − `betting.winTax` (16%) of the winnings. Losing stakes stay with the bank. Draw / cancel / void refunds. (Replaced the earlier pool-first rule on 2026-12-03.)
- **Draw bets** (migration 0011): members can also bet on a draw, at odds 1/P(draw). If the result is a draw, side bets are refunded and draw bets are paid; any decision loses draw bets.
- **Team practice bouts**: "Add a practice bout" can schedule a team match (`challenges.team` jsonb: format, daihyōsen, names, lineups). Its estimate comes from `engine/teamForecast.ts`. Starting it fills the recorder's teams; the team match row links back (`team_matches.challenge_id`) and bets settle when the team match is finished (abandoned or no winner = void).
- **Recorder notes**: the waza list follows the ippon target (`recorder.techniquesByTarget`; stances are not waza). Pressing the same ippon button at the same clock time edits that ippon instead of adding a second one.

## 7d. Access levels, boards, grades (2026-12-03)

- Levels: owner (1) · admin (2) · board (3) · shiaisha (4, bogu: challenge + bet) · non_shiaisha (5: bet). Board seats in `board_memberships` (emb / boa / bot, head / deputy / member). Rules: admin and board need ≥ 1 board; EMB exclusive; BoT and BoA can't lead each other (DB trigger + `engine/access.ts`).
- Permissions: `public.can(dojo, perm)` and `can()` in `lib/data.ts` (manage, approve_members, grant_shc, adjust_elo, propose_elo, discipline). `has_role` treats any board member as legacy recorder/coach and EMB as emb, so older policies keep working.
- BoT Elo changes are `rating_adjustments` with status `pending` until an owner/admin approves; only approved rows are replayed.
- Grades `members.grade` (9kyu … 8dan). 2 kyu and above require certificate (private `certificates` storage bucket), issue date and place in `member_details`, plus optional VKF number.
- Kendo Game page; link stored in `dojos.rules.extras.kendoGameUrl`.
- Phase 2 (not built): kyu/bogu exams and approvals by Head of BoT, disciplinary bogu revocation, test registration, board hierarchy.

## 8. Open questions

1. Market prices: the Tally form hides its item list behind logic, so the catalogue is loaded without prices. Send the price list when ready.
2. The buy-back challenge ladder and reward per level.
3. The referral reward (placeholder 50 SHC) and whether newcomers who use a code also get a bonus (placeholder 0). Fees are off by default; set one per type if the program ever charges.
4. Confirm proposed starting ratings, tier bands, Tmax = 90 s and the SHC stake rule.

## Summary (again)

The platform now covers the ladder, live shiai recording, SHC with decay and buy-back, coaching assessments and physical stats, and member registration with verification. To go live it needs a free Supabase project (run the five migrations and the seed) and a free Vercel project.

- **Recorder flag (2026-12-04):** `members.recorder` (SQL 0019 = sql-setup 20), a checkbox on the admin roster. `isRecorder` = `can(manage)` or the flag; it unlocks the Shiai tab, live recorder, team matches, scheduling and starting bouts, and voiding, nothing else. Since RLS doesn't know the flag, those actions write with the service key after the `isRecorder` check.

## 7e. Semesters and achievements (2026-12-03)

- **Semesters** (`engine/semester.ts`, stored in `dojos.rules.semesters`): board members, admins and the owner (`can(manage)`) add and edit semesters on the Admin desk. The current semester (Vietnam time) sets when semester income is due (memo `Semester income · <name>`, paid once), and its length replaces `shc.decay.wipeAfterDays` and `shc.buyBack.windowDays` (`applySemester` in `loadDojo`). Elo seasons (`seasons` table) are separate.
- **Achievements** (`engine/achievements.ts`): derived, never stored. 15 achievements with bronze/silver/gold from bout history, technique totals, peak tier, challenges sent and bets won. Shown on profiles and at `/d/[dojo]/achievements` (catalog and points leaderboard). No SHC rewards yet.
- **Editing** (2026-12-03): owner/admin edit tiers (name, role, starting Elo, badge colour) and the achievement catalog (name, group, metric, bronze/silver/gold thresholds, on/off) at `/d/[dojo]/admin/ranks`. Stored in `dojos.rules.tiers`, `rules.achievements`; hand-given medals for "awarded by the board" achievements in `rules.achievementAwards`.

- **Season title criteria (2026-12-04):** titles pick a metric by group (Elo: end-of-season, peak, gain, loss; W/D/L: wins/draws/losses, optionally only bouts with pre-bout win chance under/over N%; Ippon: total or one strike; Bouts: most bouts, most drawn-out bouts = ran to the timer or encho, `BoutLine.fullTime`; Board: manual). Params live on the title (`chance`, `target`, `min` = everyone reaching the amount instead of the top member) in `rules.titles`; `titleValue` scores them. Legacy `upsets` still works.

## 7f. Season reset (2026-12-03)

- One season = one RMIT Vietnam semester (`rules.semesters`). Elo is not reset.
- `/d/[dojo]/admin/season` (L3+ can preview; `grant_shc` can close): closing a semester pays the next semester's income (if set up and unpaid), a rank bonus by the tier each member finished in (`Tier.bonus`, members with ≥ 1 bout that season; memo `Season bonus · <name>`), and the season titles (`engine/season.ts`; automatic = top member per metric, ties share; manual = board's pick). Awards in `rules.titleAwards`, closed semesters in `rules.closedSeasons`. Runs once per semester.
- Achievements with `seasonal: true` count only from the current semester start (between semesters: the day after the last one ended).
- Titles shown by name (PR #15): members pick one held title on /me (`rules.shownTitles`, member → `season:title`); `PlayerLink` shows it. Board-picked titles can be set to "Any time" (`TitleDef.anytime`) and given from Tiers & achievements instead of at the season reset.
- SHC titles and achievements (2026-12-04): `engine/shcStats.ts` reads a member's ledger moves and won bets (`lib/shcData.ts`) into highest balance, earned, spent, sent to members, given to board funds, market purchases, biggest single bet win and total bet winnings. Eight "SHC" achievements and eight titles use them; title lines carry `shc` (season window, bank and board wallets excluded). `mergeRules` adds these defaults to clubs that had already saved their own lists; removing one records its key in `rules.retiredDefaults` so it stays removed.
- Fix: `mergeRules` now keeps every stored key, so edited achievements/awards/titles actually load (they were dropped before).

## 7g. SHC transfers, payouts, tasks, bogu (2026-12-04)
- **Transfers**: Wallet → Send. The receiver gets the amount; the sender also pays a fee to the house (`shc.transferFee`, default 3%, rounded up, at least 1). Two ledger `transfer` rows.
- **Semester income** (`engine/payouts.ts`): bogu members get `shc.semesterIncome` (100). Board seats add a bonus (`shc.seatBonus`: member 50, deputy/CFO 75, head 100); a member with several seats gets the highest only. Used by the Admin desk payout and the season reset.
- **Quests** (`tasks`, `task_claims`, 2026-12-04, replaced Tasks; `/tasks` redirects to `/quests`): a quest board of plate tiles by type (stamina training: hayasuburi, laps running, frog leap, other; club chore; donation: kendogi & equipment, creative work, food & drink, others). Members take up to 3 at a time (claim `active`), report done (`pending`), and another Level 3+ confirms (`approved`, ledger `grant` memo `Quest · …`) or rejects. Level 3+ post, edit, give a quest to a member, take it off the board, or delete it if nobody took it. Abandoning is free 3 times per semester (counter resets at each semester start, `seasonStartOf`); from the 4th, 10% of the reward (rounded up, min 1) is charged as a ledger `adjustment` to the bank.
- **Bogu status**: Admin → Bogu status lists everyone with a bogu switch and a "since" date (`members.bogu_since`). Owner, admin and BoT edit it. Shiaisha/non-shiaisha levels follow the switch.
- **Bogu rental** (Market): `shc.boguRent` = [100, 300] per semester for the first two semesters from `bogu_since` (4-month blocks if no calendar), one rental per semester, paid at once; stored as an `inventory_moves` row (`category bogu_rent`, `reason bogu_rent:<semester>`). EMB Head/CFO are notified to hand the set over.
- **Backlog (Sò, pipeline)**: a check-in feature so non-bogu members can stop SHC decay, possibly with SHC check-in rewards.

## 7h. Guild plates (2026-12-04)
- Every member has a plate (`components/GuildPlate.tsx`, `engine/plates.ts`): photo, pronouns, display name, grade, Elo, star sign. Material by grade: wood (3 kyu and below / ungraded), ceramic (2–1 kyu), bronze (shodan), silver (2 dan), gold (3 dan), platinum (4 dan), celestial (5 dan+). Textures and sheen are CSS (`.mat-*` in globals.css), echoing the SHC note design in Figma (gold, fine lines, red seal).
- Shape (2026-12-04 redesign): tsuba outline from the logo's outer frame, a clip-path polygon built by `lib/tsuba.ts` (union of two rounded rectangles, stepped corners). The frame is an outer clipped layer with padding; the plate is an inner clipped layer. Info is stacked vertically; the Guild Hall grid is 2 per row on phones, 3 on tablets, 4 on laptops. `size="sm"` is the compact version used elsewhere.
- Board seat border: colour per board (EMB red, BoT green, BoA blue) from the highest seat (ties: BoT, BoA, EMB), animated with a rotating conic gradient (`@property --plate-a`): member = one slow glint, deputy/CFO = two brighter glints, head = gold bands, faster, with a pulsing glow; static under prefers-reduced-motion. Plus a board chip on top.
- Single plates also appear: profile and My profile, challenge cards (challenger on incoming, both fighters on upcoming bouts), ladder name hover (`PlateHover`, mouse only), the recorder's pre-bout screen, and a bounty's target.
- A material-only badge (`MaterialBadge`) follows names via `PlayerLink badge=`. Guild Hall page lists all plates.
- `members.pronouns`, `members.avatar_path` (public `avatars` bucket), `members.zodiac` (star sign only, derived from the birth date on profile save; birth date stays private). SQL 0016 (= sql-setup 17).

- **Quest posting (2026-12-04):** any member can post a personal quest (`posted_as self`): the reward is held from their wallet (`escrow`, ledger `transfer` to the bank) plus a 5% posting fee (`shc.questFee`, rounded up, min 1, ledger `purchase`). It has one taker and pays out once; the poster or Level 3+ confirms it; withdrawing or deleting it before anyone is on it refunds the held reward (fee kept). Level 3+ can post for a board they sit on (`emb`/`boa`/`bot`), paid by the club; it waits for that board's Head (`approval pending`) unless the poster is that Head or Level 2+ (owner/admin). Owner/admin can also post as `club`. SQL 0017 (= sql-setup 18).
- **Approval and board wallets (2026-12-04, later):** personal quests need no approval. Board and club quests from a board member (Level 3) wait for approval: that board's Head (any Head for a club quest) or owner/admin, never the poster; owner/admin post without approval. Each board has a wallet: a `members` row with `is_bank = true` and `wallet_board` set, kept out of `d.members` and exposed as `d.boardWallets`. A board quest needs the wallet to cover the reward when posted and approved, and is paid from the wallet when each completion is confirmed. Owner/admin fund or drain a wallet from the house (`/boards`), members can send to one with a normal transfer (3% fee). Heads, Deputies (and the EMB CFO for EMB) see their wallet.
- **Bounties (2026-12-04):** quest type `bounty`, subtype `win` or `ippon`, `tasks.target_member`. Nobody picks it; `settleBounties` runs after each committed bout and gives the first fighter who beats the target (or scores an ippon on them) a claim reported as done, taking the bounty off the board. The giver confirms (and pays) it like any quest; a rejected claim puts the bounty back up. The target and the poster can't collect.
- **Who confirms quest results (Sò, 2026-12-04):** the quest giver (`confirmsQuest` in `lib/questsData.ts`): personal = the poster; board = anyone seated on that board, or owner/admin; club = owner/admin. Never the member who did it.
- **Quest achievements:** metrics `quests`, `quest_stamina`, `quest_chore`, `quest_donation`, `bounty_hunter`, `wanted` (bounties posted on you), `quest_giver` (approved quests posted), in the default catalog under the Quests group. SQL 0018 (= sql-setup 19).

### Donation units and weekly chores (2026-12-04, SQL 21)
- Donation quests pay per unit: `tasks.reward` is per unit, `unit_label` names the unit, `max_units` caps it (required on a personal one, whose escrow is reward × max). The member reports `task_claims.units`; the confirmer sets `paid_units` and is paid reward × paid_units (`claimPay`). A personal quest refunds the unused hold.
- Chore quests run a week from when taken (`choreWeekOver`): reporting and confirming open after 7 days, and any Level 3+ member can confirm (`confirmsQuest`).
- Decay activity counts quests too (`lastActive`, PR #35).

### Unverified grades count as none (2026-12-04, SQL 22)
- Sign-up no longer needs a certificate to state a 2 kyu+ grade: without one it's stored as `registrations.declared_grade` and, when EMB confirms the member, becomes `members.grade` with `grade_verified = false`.
- `countedGrade()` (data.ts) is the grade that counts: an unverified grade is treated as no grade (plain plate material, "Unverified" on the plate, guild counts). BoT verifies via a certificate claim from My profile.

### Challenge type colours (2026-12-04)
- `challengeKind()` (engine/challengeKind.ts): stake challenge (red), friendly challenge (blue), practice bout added by a court admin (green, `created_by` is not the challenger), team match (purple). Shown as a chip and a coloured left edge on the Challenges page.
- Quest types also have colours (`QUEST_TYPES[].color`): stamina orange, chore teal, donation magenta, bounty a fierce red gradient (`band`); used for the plate band, filter buttons and editor tiles.

### Title icons (2026-12-04)
- `rules.titleIcons` (title key → emoji, or public URL of an image uploaded to the avatars bucket under `<dojo>/title-icons/`). Set by Level 3+ via `setTitleIcon` on Tiers & achievements → Title icons (L3 see only that section). `titleOf()` now returns `{ name, icon }`; `<TitleIcon>` renders it (★ by default) in name tags, plates, profile and achievements.

### Buff/nerf groups and rules (2026-12-04)
- Catalog in `rules.modifiers` (ModifierDef: label, kind, shop item, group, enabled, effect) and `rules.modifierGroups` (name, `max` per fighter; 1 = OR). Empty = built-in list with default groups: Ippon bans (max 2), Head start (OR), Starting hansoku (OR). Edited by owner/admin at /admin/modifiers.
- Effect rules the recorder scores: points per ippon, ippon needed to win, head start, ½-ippon tiebreak, starting hansoku, toriketsu, targets that don't score (M/K/D/T); plus a shinpan note for anything it can't score.
- `groupProblem()` enforces limits in addChallengeModifier, the live recorder toggle (OR groups swap) and commitMatch. Saved bouts carry a copy of each modifier's kind/effect (`withEffects`), so catalog edits don't change past bouts; older bouts use the built-in list.

### Shiai timer presets (2026-12-04)
- Recorder: bout length presets 2–5 min plus the club's `boutLengths`, custom m:ss; encho limit (no limit / 1–3 min / custom). When the encho limit runs out the clock stops and the bout stays a draw unless decided.

### Ranked / Normal matches and matchmaking (SQL 23, 2026-12-04)
- `challenges.ranked`, `matches.ranked`, `team_matches.ranked` (default true). `replay()` keeps Elo unchanged for `ranked === false` bouts; SHC stake still settles.
- Ranked needs a stake of at least 10 SHC (`RANKED_MIN_STAKE`), per player for teams. Team challenges carry `pool` (member → share) and `accepts` (member → true); both pools must sum equally (`poolProblem`). `finishTeamMatch` pays the pool: losers pay their share to the bank, winners get their share minus `shc.winTax` (`team_matches.pool_settled`).
- `members.open_for_challenge` (Ranked) and `members.open_for_normal` auto-accept incoming challenges of that kind when the member can cover the stake.
- `match_queue`: Auto matchmaking. `joinQueue` inserts then `tryMatch` pairs within the same ranked/format/team size/stake, by closest Elo (`closestOpponent`, `teamGroup` + `balanceTeams`) or random (`randomOpponent`, `randomTeams`), creating an accepted challenge. A member can sit in several queues.
- Recorder: lists accepted/live challenges to pick; a new record calls `openLiveRecord` (accepted challenge, so members can bet); betting closes at the first Hajime via `closeBetting` (status → live). `startChallenge` no longer changes status.
- Uneven team queues (SQL 24, `match_queue.vs_size`): `team_size` is my side, `vs_size` the other. Uneven pairs match mirror entries (`unevenTeams`), fight kachinuki, and the smaller side's shares sum to the bigger side's pool (`unevenShares`, `myShare`). SHC is held per waiting entry; every queue allows repeat entries. The admin "Add a practice bout" form is gone (Normal/Ranked and the recorder cover it).

## Inbox decisions and profile grade verification (2026-12-04)
- Notifications that ask someone to decide carry `?ref=<kind>:<id>` in their link (`engine/refs.ts`): grade, order, reg, quest_post, quest_claim, elo (ids joined by "."). Older quest proposals are read from `#approve-<id>`.
- `lib/pendingData.ts` `decisionFor` says whether the viewer can decide it now; the inbox shows Approve / Deny (`DecideButtons`), which call `inboxDecide`. It runs the same decide function as the admin desk and marks the notification read (also when someone else already handled it).
- Every decide function also marks the decider's own notifications about that item read (`markRefRead`).
- Player profile: BoT, admins and the owner see a Grade card with pending claims (certificate link, Verify / Deny) and a quick grade form (saving verifies a self-declared grade).

## Achievement decrees and first-time unlock rewards (2026-12-04, SQL 25)
- `achievement_unlocks` (member, achievement, medal 1–3, reward, baseline, seen_at), unique per member/achievement/medal.
- `claimAchievements` (called once per visit by `AchievementDecree` in the dojo layout) records newly earned medals (`newUnlocks`), pays each first-time unlock reward from the Central Bank (ledger kind grant, memo "Achievement unlocked · …"), and returns unseen decrees. Medals dated before `UNLOCKS_FROM` (2026-12-04), or undated on a member's first check, are a quiet baseline: no reward, no decree.
- Rewards per medal are set per achievement (`AchievementDef.rewards`, default 10/25/50 SHC) in the achievements editor.
- The decree: tsuba-shaped edict, 褒賞状 header, medal (金/銀/銅), message, reward, Sò's signature 黎福成倫 in Yuji Syuku (Google Fonts, only those characters) with the RMIT 新生 seal (public/brand/stamp.svg) stamped over it.
- Decree messages (2026-12-04): club default in `rules.decreeMessage`, per achievement `message`, per medal `medalMessages`, edited in the achievements editor ("Message" row). Placeholders {member} {name} {medal} {feat} {group} {reward} {currency}; `decreeMessage()` in engine/achievements.ts.
- Elo is shown with thousands separators (`fmtElo` in lib/format.ts, client-safe).
- Inbox archive (2026-12-04, SQL 26 = notifications.archived_at): Inbox and Archive tabs. Archive / Move back / Archive all read; acting on a notification (or deciding the same item elsewhere) reads and archives it; notifications about something already handled show in the Archive.
- Bogu rental needs EMB confirmation (2026-12-04, no SQL): `rentBogu` creates a pending order (note `bogu_rent:<period>`) and holds the fee (ledger purchase with order_id). Any EMB member, the owner or an admin (`orderDeciders`) confirms (records the inventory rental) or denies (ledger refund) from the inbox or Admin → Item orders.
