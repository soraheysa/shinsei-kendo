# CLAUDE.md: Shinsei Challengers (RMIT Shinsei Kendo Club, 新生)

Core facts only. Feature rules live in project skills (`.claude/skills/`), loaded on demand:
invoke the matching skill before changing that area.

| Skill | Covers |
|---|---|
| `shinsei-ranking` | Elo, tiers, entry ratings, matches, matchmaking, stakes, betting, recorder, season |
| `shinsei-economy` | SHC flows, decay, market, quests + board wallets, congratulation bonus, gacha, skins/Creative, dashboard, ledger history |
| `shinsei-events-grading` | Events, RSVP, exams, grading score sheet, final results, coach remarks, stamina log |
| `shinsei-attendance` | Special training (vote, check-in, fines), practice check-in |
| `shinsei-platform` | Access levels, auth, Inbox/push, Home, nav/Admin Panel, Terms, speed/PWA, brand, deploy ids |
| `shinsei-sql-migration` | Writing a migration, numbering, GRANTs/RLS, which SQL has run |

## Token rules

- Do not read `src/app/d/[dojo]/actions.ts` (2,700 lines) or `src/lib/data.ts` (730 lines) whole:
  `grep -n` the function, read that range. Same for `docs/ARCHITECTURE.md` (jump to a section).
- Do not list or read every project-memory note; each skill names the notes for its area.
- Run only the tests you touched: `npx vitest run src/lib/engine/<file>.test.ts`. Full `npm test` once
  before merging.
- No subagents unless Sò asks.

## Standing rules (Sò)

- **After finishing any work, merge and push straight to `main` (production) without asking**
  (reconfirmed 2026-12-08). Use a PR (squash). If auto mode blocks the merge, ask once with a decision card.
- **New SQL is run by Sò**; say clearly in the reply when a merge needs SQL (skill `shinsei-sql-migration`).
- Never change Supabase GRANTs/RLS in production or delete data without Sò's go-ahead.
- **Go-live cleanse:** only when Sò confirms go-live, delete test shiai logged on the platform since
  2026-12-03 (keep legacy sheet bouts).
- Do not modify Sò's Figma files (read/export only).
- Reply style: outcome first, plain sentences, Sò's local time is Vietnam (UTC+7).
- Where Sò's rule is ambiguous, build the most likely reading and say which one. Unconfirmed placeholders
  and open rules: memory `shinsei-open-questions`.

## Stack and commands

Next.js 15.5 (App Router, server components + server actions) · React 19 · Supabase (Postgres, Auth, RLS)
· Tailwind 4 · Vitest · TypeScript. Node 22 on Vercel. Keep Next.js patched (Vercel blocks CVE-2025-66478).

```bash
npm run dev       # no env vars = read-only demo from data/legacy-shiai-2026.psv
npm test          # vitest, engine incl. exact parity with the old Google Sheet
npm run lint && npm run build
npm run gen:seed  # regenerate supabase/seed.sql
```

Env (`.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
(server only). Never commit secrets.

## Repo map

```
src/app/d/[dojo]/      all club pages (dojo slug "shinsei"); actions.ts = ALL server actions (grep it)
  page.tsx             member Home;  ladder/ full Ladder;  layout.tsx nav + phone tab bar
  admin/               panel: members, transactions, market, modifiers, ranks, season, bogu, grading,
                       events (types), terms, practice, dashboard
  challenges/ quests/ (gacha/) wallet/ shop/ guild/ boards/ inbox/ achievements/ creative/ game/ research/
  events/ training/    own actions.ts each
  shiai/live/          Live Recorder;  shiai/new back-fill;  p/[slug]/ profile;  me/ (recap);  join/
src/middleware.ts      auth cookie refresh, must_change_password, refuses magic-link sessions
src/lib/engine/        PURE TS rules, each with *.test.ts
src/lib/data.ts        loadDojo, can(), lastActive();  src/lib/*Data.ts page loaders
supabase/migrations/   0001 ... 0035
docs/ARCHITECTURE.md   design, data model, rules history
```

## Core design facts

- **Replay, don't store:** Elo, tiers, W/D/L, achievements are recomputed from confirmed bouts on each
  request (`engine/replay.ts`). Changing a rule re-rates history.
- **Money is a ledger:** SHC balance = sum of `ledger` rows, append-only. Inventory = sum of `inventory_moves`.
- **Rules are data:** `dojos.rules` (RuleSet in `engine/types.ts`, defaults `engine/defaults.ts`, `mergeRules`);
  many rule edits need no SQL.
- **Multi-tenant:** every row has a dojo; dojos can join an alliance.
- RLS on every table. Actions RLS can't express check permission in code, then write with the service key.
- Inbox notes only via `notify(svc, rows)` (`lib/push.ts`), never a direct insert.
- **Next new migration: 0036_*.sql** (= project file `sql-setup/37_*.sql`).

## Not built / waiting on Sò

Phase 2 discipline, homepage CMS (PRD draft), club gear inventory "Kura" (PRD draft), market prices,
buy-back ladder, referral reward amounts.

## Keeping this current

When a PR changes a rule, update the matching skill in the same PR; when it changes a standing rule or the
migration number, update this file. Keep this file under ~100 lines; new feature detail goes in a skill.
