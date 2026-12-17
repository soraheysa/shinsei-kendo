# CLAUDE.md: Shinsei Challengers (RMIT Shinsei Kendo Club, 新生)

Read this first. It replaces re-reading every memory note and doc. Only open the deeper
sources listed at the bottom when the task actually touches that area.

## Token rules for every session

- Do not read `src/app/d/[dojo]/actions.ts` (2,700 lines) or `src/lib/data.ts` (730 lines)
  whole. `grep -n` for the function you need, then read that range.
- Do not re-read `docs/ARCHITECTURE.md` end to end; jump to the section you need (headings below).
- Do not list or read every project-memory note. Use the pointer table at the bottom.
- Run only the tests you touched: `npx vitest run src/lib/engine/<file>.test.ts`.
  Full `npm test` once before merging.
- No subagents unless Sò asks.

## Standing rules (Sò)

- **After finishing any work, merge and push straight to `main` (production) without asking**
  (Sò, reconfirmed after launch 2026-12-08). Use a PR (squash) so history stays readable. If auto mode
  blocks the merge, ask once with a decision card.
- **New SQL is run by Sò** in the Supabase SQL editor (or via the Supabase connector with Sò
  accepting the prompt). Say clearly in the reply when a merge needs SQL.
- Never change Supabase GRANTs/RLS in production or delete data without Sò's go-ahead.
- **Go-live cleanse:** only when Sò confirms go-live, delete test shiai logged on the platform
  since 2026-12-03 (keep legacy sheet bouts).
- Do not modify Sò's Figma files (read/export only).
- Reply style: outcome first, plain sentences, Sò's local time is Vietnam (UTC+7).
- Where Sò's rule is ambiguous, build the most likely reading and say which reading you chose.
  Placeholders not confirmed by Sò are listed in `shinsei-open-questions`.

## Stack and commands

Next.js 15.5 (App Router, server components + server actions) · React 19 · Supabase
(Postgres, Auth, RLS) · Tailwind 4 · Vitest · TypeScript. Node 22 on Vercel.

```bash
npm install
npm run dev         # no env vars = read-only demo from data/legacy-shiai-2026.psv
npm test            # vitest, engine incl. exact parity with the old Google Sheet
npm run lint
npm run build
npm run gen:seed    # regenerate supabase/seed.sql
node scripts/gen-icons.mjs "$PWD"   # PWA icons from public/brand/logo-mark.svg
```

Env (`.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
(publishable key), `SUPABASE_SERVICE_ROLE_KEY` (server only, set by Sò). Never commit secrets.
Keep Next.js on a patched version (Vercel blocks CVE-2025-66478 builds).

## Repo map

```
src/app/d/[dojo]/          all club pages (dojo slug = "shinsei")
  actions.ts               ALL server actions (grep, don't read whole)
  page.tsx                 member Home (Sò 2026-12-16): Today to-do (practice check-in, gacha, special training, challenges to answer)
                           + swipe card of what is left (components/TodoCarousel, check-in > gacha > rest), Take quest buttons,
                           upcoming/ongoing events, my + new quests, betting board. Non-members still get the public top 3.
  ladder/                  the full Ladder (LadderView.tsx, also used by the demo home)
  layout.tsx               desktop nav (`nav` array) + phone tab bar
  admin/                   panel (section jump bar), terms (Terms & Charter editor), events (event + activity types editor), members = Membership (add + approve, directory with
                           Access/Edit profile/Remove per row), members/[id], transactions (+ /export CSV),
                           market, modifiers, ranks, season, bogu, grading (BoT+: exam list, [id] = score matrix + final kyu)
  challenges/ (MatchMaker) quests/ (+ gacha/ admin rate table) wallet/ shop/ guild/ boards/ inbox/
                           achievements/ creative/ (+ spec, template/[type]) game/ research/  (tasks/ → quests)
  events/                  club Events (own actions.ts, forms.tsx; [id] page, [id]/edit, [id]/ics, new)
  training/                special training: vote grid, confirm slot, check-in, BoT review (own actions.ts)
  shiai/live/              LiveRecorder.tsx, Bout.tsx;  shiai/new = back-fill
  p/[slug]/                player profile (+ assessment area: rating, Remarks.tsx, stats);  me/;  join/
src/app/login, account/password, auth/confirm, auth/callback
src/middleware.ts          auth cookie refresh, must_change_password, refuses magic-link sessions
src/lib/engine/            PURE TS rules, each with *.test.ts (elo, replay, stake, betting,
                           forecast, teamForecast, modifiers, team, matchmaking, quests, shc,
                           season, semester, achievements, unlocks, plates, access, payouts, training)
src/lib/data.ts            loadDojo, can(), lastActive(), Supabase or demo data
src/lib/*Data.ts           page data loaders;  supabase/server.ts, browser.ts
src/components/            GuildPlate, Koban, MobileNav, AchievementDecree, Radar, ui.tsx
supabase/migrations/       0001 ... 0030 (see numbering below)
public/brand, public/icons, public/sw.js, public/offline.html
docs/ARCHITECTURE.md       design, data model, rules history
```

## Core design facts

- **Replay, don't store:** Elo, tiers, W/D/L, achievements are recomputed from confirmed bouts
  on each request (`engine/replay.ts`). Changing a rule re-rates history. Elo corrections are
  `rating_adjustments` rows replayed at their timeline point (BoT ones need L2+ approval).
- **Money is a ledger:** SHC (koban) balance = sum of `ledger` rows, append-only. Inventory =
  sum of `inventory_moves`.
- **Rules are data:** `dojos.rules` (RuleSet in `engine/types.ts`, defaults in
  `engine/defaults.ts`, merged by `mergeRules`). Semesters, tiers, achievements, titles,
  modifiers, recorder waza lists, decree text etc. live there; many edits need no SQL.
- **Multi-tenant:** every row has a dojo; dojos can join an alliance.
- RLS is on every table. Actions that RLS can't express (recorder flag, admin account tools)
  check permission in code, then write with the service key.

## Business rules (short)

- **Elo is the official rank.** E = 1/(1+10^(ΔR/400)), K = 800/(N+20)+10, M = ippon factor ×
  time factor (Tmax 90 s). Start 1200 + 2 × legacy Rank Points. Tiers: Challenger ≥1560,
  Diamond ≥1480, Platinum ≥1400, Gold ≥1320, Silver ≥1240, Bronze. Buffs/nerfs shift the
  expectation. Hansoku ▲: two = ippon to opponent. Legacy Rank Points kept as archive only.
- **New members (Sò 2026-12-08, `engine/entry.ts`, rules.registration.entry):** join as L5 with start rating 0
  (= "no entry yet"). When BoT verifies their grade: 4 kyu+ = bogu, 3 kyu+ = shiaisha, Elo starts at an
  ABSOLUTE value (3k 100, 2k 200, 1k 400, 1d 700, 2d 1000, 3d 1400, 4d 1700, 5d+ 2000), set once. No 1200
  baseline for new members; existing members untouched. 4 kyu+ can be declared at sign-up.
- **Access levels:** L1 owner, L2 admin, L3 board (EMB / BoA / BoT seats head, deputy, member,
  EMB CFO), L4 shiaisha (bogu: challenge + bet), L5 non-shiaisha (bet only). `can()` perms:
  manage, approve_members, grant_shc, adjust_elo, propose_elo, discipline, grade. Grades are set
  only by BoT+; self-declared 2 kyu+ counts as no grade until verified. Per-member Recorder flag.
- **Matches:** Ranked moves Elo, min 10 SHC stake; Normal = practice. Auto matchmaking (closest
  Elo or random), open-for-challenge toggles, uneven team queues fight kachinuki.
- **Congratulation bonus** (Sò 2026-12-16, `engine/promotion.ts`, rules.shc.promotionBonus, no SQL): bank pays new bogu, 2 kyu,
  1 kyu, 1 dan +20, 2 dan +25, 3 dan +35, 4 dan +50, 5 dan +70, 6 dan+ +100 (ledger "grant", Inbox/push note), once per step per
  member (memo guard). Grade bonus only for a step up from a held grade (not first/entry grades or re-verifying); bogu via exam or admin toggle, not sign-up entry.
- **Stakes:** loser pays stake, winner gets it minus 8% win tax (from 2026-12-03).
- **Betting:** every spectator bet vs the house at odds 1/p fixed at bet time (cap ×10),
  16% tax on winnings, draw bets at 1/P(draw), betting closes at first Hajime.
  New-player damper (Sò 2026-12-17, rules.betting.newcomer, no SQL): a fighter with < 15 ranked bouts
  (Standing.rankedMatches) cuts the winnings part of every odd on that bout to 0.25 (×4 → ×1.75).
- **SHC flows:** semester income 100 (bogu only) + board seat bonus; transfers 3% fee;
  decay 3%/day after 14 days inactive (active = bout or quest in 14 days), wipe at semester end;
  market buffs/nerfs/hayasuburi instant, club items need EMB CFO then Head of EMB.
- **Quests:** every new quest is given by a board (Sò 2026-12-17): EMB/BoA/BoT, posted by a seat on it (L1/L2 any board),
  paid from that board's wallet, Head approval unless L2+. Chores always EMB, paid from the EMB fund (`payingBoard`/`giverFor`
  in engine/quests.ts; old club chores too). Personal and club posting removed (old ones still run; creative stays house-paid). Bounty (only a fighter with lower Elo than the target collects, Elo going into the bout; Sò 2026-12-16), donation per unit, weekly chores, taikai (reported from the tournament day; once that day is over it expires: off the board,
  into the Expired list, still reportable; computed from tasks.event_on, no SQL; Sò 2026-12-16). Confirmed by the quest giver,
  never the doer.
  Quests tabs (Sò 2026-12-16): My quest history (?tab=history: quests I took + quests I posted) and Posting history
  (?tab=posted: every quest posted, status/takers/paid out, `postedStatus`/`postedTally`; pending/rejected only L3+ and poster).
- **Special training** (SQL 28): bogu vote on Sat/Sun hour cells 9:00-22:00; BoT+ (`can(...,"grade")`)
  confirms a slot; bogu confirm + check in (opens 60 min before, closes at end; check-in = decay
  activity). Late = check-in >30 min after start. After the day ends BoT+ reviews, may excuse, approves:
  absent 10 / late 5 SHC × 1.2^(earlier consecutive misses), to the bank, capped at balance; on time
  resets the streak, excused skips it, walk-ins (no confirm) never fined. Defaults in `engine/training.ts`.
- **Gacha v2** (Sò 2026-12-16, SQL 35, `engine/gacha.ts`, rules.gacha version 2; v1 SQL 29): 1 FREE pull per member per Vietnam day
  (lighter free table, no punishments, ~3.5 SHC avg), then unlimited paid pulls 10 SHC or 5 for 45, plus free pull tickets won
  from the gacha. Prizes have tiers (punish/blank/common/uncommon/rare/epic/legend/mythic) and kinds shc/item/ticket/skin/duty
  (hayasuburi owed, honor system)/secret. Curses capped at balance. Two-step pity over all pulls (lands on paid pulls only): a
  Rare ITEM within every 10, Epic (item or SHC) odds +5%/pull after 35, certain at 50; Legendary/Mythic never forced. State
  (tickets, pity, free used) is replayed from gacha_pulls (paid, tier, tickets columns). Amounts are placeholders Sò will set.
  Scrolls = buff/nerf for bogu, SHC value for others. SECRET rates: quests/gacha owner/admin only (also editor for both tables +
  pity). A stored v1 table is ignored. Not decay activity. Launch pop-up from rules.gacha.launchOn.
- **Skins & Creative quests** (SQL 30, `engine/skins.ts`, `creative/`): shop_items.category "skin" (product type; "card_pack"
  reserved for TCG), skin_type plate/badge/theme/name/banner/hanko/koban, art in public bucket `skins`. Owned = inventory_moves,
  worn = members.equipped {slot: item id}, read via `lib/skinData.ts` lookOf(). Creative quests (tasks.category "creative",
  subtype = skin type) are posted only by owner/admin in /creative; entries (creative_submissions, private bucket `creative`)
  are file-checked against SKIN_SPECS, reviewed by owner/admin (approve pays reward from bank), then published with a price.
  Sale: buyer pays bank, bank pays creator rules.skins.creatorShare (default 30%, per-skin override) as ledger kind "royalty".
  Creative quest cards on the Quests board have the submit form + "My entries" with confirmation details (`creative/MyEntries.tsx`: sent, file check,
  reviewer + time, note, reward paid); submitting shows an "Entry received" receipt (Sò 2026-12-17).
  Drive archive (Sò 2026-12-16, `lib/gdrive.ts`, `lib/creativeArchive.ts`, no SQL): pending entries stay in Supabase; once sent back,
  withdrawn or published, the original moves to "Shinsei Creative entries" on Sò's Drive (file_info.drive, shown via creative/file/[id]).
  Env GOOGLE_DRIVE_CLIENT_ID/SECRET/REFRESH_TOKEN (OAuth, drive.file scope); unset = files stay in Supabase.
- **Coach remarks** (SQL 31, `engine/remarks.ts`, `lib/remarksData.ts`, profile `Remarks.tsx`): BoT+ (`can(...,"grade")`)
  write remarks on a member's profile: general, or tied to one bout (Remark link in bout history, or "Add note"
  on the Shiai log under "vs" and on Challenges > Recent, for red, white or both) or one special
  training session. Read by the member (unless "BoT only") and BoT+; member gets an inbox note. Author or L1/L2
  edit/delete. Part of the member assessment area with the radar "Dimension rating" (rating also BoT+ now;
  dimensions are placeholders until Sò defines them) and physical stats. Records still to come.
- **Events** (SQL 32, `engine/events.ts`, `lib/eventsData.ts`, rules.events): tables are service-key only (no member RLS
  reads), filtered in code. Publish without approval: owner, admin, Head/Deputy Head of any board; anyone proposes (Inbox
  ref `event:`). Examination type: BoT+ create, Head of BoT (or L1/L2) approves; bogu & kyu test = one group target "kyu" anyone takes (result: bogu yes/no + kyu 9-3 assigned, details.kyuResults),
  2 kyu+ needs the verified grade below; results → Head of BoT approves (ref `exam_results:`) → grades/bogu via
  `lib/gradeWrite.ts`. Activities sit on day N of the event (date poll moves the event). Cost per person or shared split;
  budget/pax = sum. RSVP going/maybe/declined, whole or picked activities, +1 guests, capacity + waitlist auto-promote,
  deadline. Real-money paid tracking (host/co-host/approvers/EMB CFO), VietQR, Google Calendar + .ics, Directions =
  Google Maps URLs (no key). Check-in counts as decay activity / Event-goer achievement per type toggle. Report: host,
  co-hosts, EMB+ write; L3+ read. Types editable at admin/events. Delete event (Sò 2026-12-15): managers, type DELETE. Approved exam results are FINAL (Sò 2026-12-17, `resultsFinal`):
  no edit/cancel/delete/re-record/re-score/RSVP change; RSVPs also frozen while results are pending. **Exam grading sheet** (SQL 33, `engine/grading.ts`, `admin/grading/` (list of exams, BoT+, in Admin Panel; Sò 2026-12-17) + `admin/grading/[id]` (old grading/ and events/[id]/grade redirect), rules.events.grading,
  editor at admin/events for Head of BoT/L1/L2): panel = details.examinerIds (verified 3 dan+, picked by BoT+); each scores 1-10 per
  item + comment (table event_scores; page = one matrix per sheet, criteria across, examinees down, number cells, Sò 2026-12-16; BoT+ confirm the final kyu/bogu in a Final result section there too, the only place ResultsForm is used; event page links there), sees others after submitting; sheets "kyu" (4 throughout + Kirikaeshi + 5 waza) and "2kyu"
  (waza out, Kihon Waza Keiko Ho + Jigeiko in); 1 kyu+ = no sheet, outside venue required (details.venue). Average suggests the
  result (bands are placeholders) and prefills ResultsForm; candidate sees own averages + comments after approval. Host can be a board (details.hostBoard emb/boa/bot/club):
  every seat of that board (club = L1/L2) manages it; hostMember = person in charge. Activity kind can be several (comma list).
- **Terms & Charter** (Sò 2026-12-16, `lib/charter.ts`, page `terms/`, public): Part 1 app terms (draft, Sò to confirm),
  Part 2 = full Club Charter v2.0 (adopted 14 May 2026). Linked from footer, More menu, join consent. Part 1 approved by Sò.
  Live text is edited by owner/admin at admin/terms (rules.terms, no SQL, live preview); blank = built-in copy in charter.ts.
- **Practice check-in** (Sò 2026-12-16, SQL 34, `engine/practice.ts`, `lib/practiceData.ts`, page `admin/practice` (Admin Panel, managers only)): any member checks in
  once per practice day (default Mon/Wed/Fri 17:00-21:00 VN) via a pop-up when they open the app in that window (closing it leaves a corner "Check in" button).
  Schedule + off days (rules.practice, no SQL) edited by owner/admin/EMB/BoT; they also see today's list. Counts as decay activity.
  Honor system (no location check).
- **Push notifications** (Sò 2026-12-16, SQL 34, `lib/push.ts`, `components/PushToggle.tsx`): every Inbox note is saved with
  `notify(svc, rows)` (never insert into notifications directly), which also web-pushes it to the member's devices (sent after
  the response). Members turn it on per device on Inbox or My profile; iPhone needs the Home Screen app. sw.js handles push +
  click. VAPID keys are Vercel env vars (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`).
- **Activity dashboard** (Sò 2026-12-16, `engine/dashboard.ts`, page `admin/dashboard`, no SQL): owner/admin/EMB. Period 7/30/90 days,
  semester, all. SHC volume (vs previous period), daily volume + daily active charts, volume by type, money flow (faucets/sinks/
  member-to-member, minted/burned, wallet balances), wealth spread (top 10% share, Gini, median), average earned, 7/14/30-day actives,
  lifetime value per member (all-time earned excl. opening, top 10 + column), activity mix, active ranking (score: bout/quest 3, check-ins 2, bet/gacha/market/transfer 1; my weights), going-quiet list.
- **Semester recap** (Sò 2026-12-16, `engine/recap.ts`, `lib/recapData.ts`, page `me/recap`, PNG `me/recap/card`): own recap per
  semester (bouts, Elo change, best win = lowest-chance win, rival, ippon, check-ins, SHC in/out, medals) + share card.
  Season reset sends everyone an Inbox/push note linking to it.
- **Season** = one RMIT semester; closing pays rank bonus and titles; Elo not reset.
- **Auth:** email + password only (magic link refused), reset email kept, temporary passwords
  force `/account/password`. Orphan auth accounts are released (`lib/orphanLogin.ts`).

## SQL migrations

- Repo file `supabase/migrations/00NN_*.sql` = project file `sql-setup/(NN+1)_*.sql`
  (e.g. 0026_taikai_quests.sql = sql-setup/27).
- Production has everything through **0029 / sql-setup 30** (tables checked 2026-12-11).
- 0030 coach remarks (sql-setup/31) written 2026-12-11, see memory `shinsei-coach-remarks` for whether it ran.
- 0031 events (sql-setup/32) written and run 2026-12-15.
- 0032 exam grading scores (sql-setup/33) written 2026-12-15, see memory `shinsei-events` for whether it ran.
- 0033 practice check-in + push subscriptions (sql-setup/34) written and run 2026-12-16 (tables checked).
- 0034 gacha v2 (sql-setup/35) written 2026-12-16, see memory `shinsei-daily-gacha` for whether it ran.
- Next new migration: **0035_*.sql**, also copied to `/mnt/project-files/shinsei-challengers/sql-setup/36_*.sql`.
- New tables need explicit GRANTs for API roles (see 0005) plus RLS policies.

## Deployment

- Vercel team `team_0Cd3el8RD9iKVsmLjBr3zZIc`, project `prj_rtgxbS1WWIjj2wnns3mUDbpbOndR`,
  production = `main`, https://shinsei-challengers.vercel.app, functions region hnd1.
- Supabase project `kvjdiykdtulfyjwtqsim` (ap-northeast-1). Default mailer only reaches team
  members; custom SMTP needed for bulk mail.
- **Speed (Sò 2026-12-16):** `d/[dojo]/loading.tsx` shows a skeleton + top bar the instant a link is tapped (keep it;
  without it a tap looks frozen until loadDojo finishes). Use `<Link>` for internal pages, never `<a>` (full reload).
  Middleware and loadDojo read the user with `auth.getClaims()` (local JWT check), not `getUser()`; a must_change_password
  token is confirmed with getUser. `staleTimes.dynamic = 30` in next.config: revisits within 30 s come from the client cache.
- PWA: `public/sw.js` caches only `/_next/static`, `/brand`, `/icons`; bump `VERSION` to purge.
  Fixed overlays must sit above z-30 (phone tab bar).
  Pull to refresh (`components/PullToRefresh.tsx`) runs only in the installed app, at scroll top, never from
  fixed layers, open dialogs, `data-no-pull` elements or `shiai/live`; it calls `router.refresh()`.

## Brand

Gradient amber `#F2AF43` → orange `#EA4607`, stamp red `#B52025`. Tokens in
`src/app/globals.css` (`--brand`, `--brand-amber`, `--shu`, `--ai`). SVGs in `public/brand/`.
Figma "Main hub" `758qn6o8rAii1B2ttrpkKn`; SHC koban file `kx8UUI3IwMZSpBUQf8pq30`.
figma.com asset URLs are blocked from the cloud container (use exports/screenshots via the
Figma connector).

- **Nav (Sò 2026-12-11):** Live Recorder is a red button in the header (desktop nav end, phone header beside the menu), recorders only; Shiai Log sits in the Shinsei Challengers group (recorders only); back-fill is a button on the Shiai log page.
- **Admin panel (Sò 2026-12-08):** Membership page = Add member + Approve members side by side, then one
  member list (access editor folds open per row). Semesters & Season Reset is one section. Transaction history
  (`lib/transactionsData.ts`) = whole ledger with filters + CSV, for owner/admin/EMB (`isEmb`).

## Not built / waiting on Sò

Phase 2 grading exams and discipline, homepage CMS (PRD draft), club gear
inventory "Kura" (PRD draft), market prices, buy-back ladder, referral reward amounts.

## Where to look deeper (only when needed)

| Topic | Source |
|---|---|
| Elo, SHC, recorder, challenges, access, semesters | `docs/ARCHITECTURE.md` sections 4, 5, 7b, 7c, 7d, 7e, 7f |
| Betting, stakes, market, quests history | memory `shinsei-challenges-betting`, `shinsei-quests-wallets` |
| Access levels, grades, Phase 2 | memory `shinsei-access-levels` |
| Semesters, achievements, titles, decree | memory `shinsei-semesters-achievements` |
| Ranked / matchmaking | memory `shinsei-ranked-matchmaking` |
| Deployment, auth gotchas | memory `shinsei-deployment` |
| Plates, PWA, inbox, brand | memory `shinsei-guild-plates`, `shinsei-pwa-mobile`, `shinsei-inbox-decisions`, `shinsei-brand` |
| Special training, attendance fines | memory `shinsei-special-training` |
| Skins, Creative quests, royalties | memory `shinsei-skins-creative` |
| Coach remarks, member assessment area | memory `shinsei-coach-remarks` |
| Events page, event types, exams | memory `shinsei-events` |
| Unconfirmed placeholders, open rules | memory `shinsei-open-questions` |
| Site copy rewrite sheet | memory `shinsei-site-copy` |
| Homepage CMS / Kura PRDs | memory `shinsei-homepage-cms`, `shinsei-club-inventory` |
| Legacy Google Sheet rules | memory `shinsei-challengers-rules` |

Keep this file current: when a PR changes a rule, the migration number, or a standing rule,
update the matching line here in the same PR. Keep it under ~200 lines.
