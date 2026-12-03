# Shinsei Challengers

Shiai tracking, Kendo Elo ranking and the SHC (Shinsei Hayasuburi Credit) economy for **RMIT Shinsei Kendo Club**, built to grow into a multi-dojo / dojo-alliance platform.

| Module | What it does |
|---|---|
| **Ladder** | Official rank = Kendo Elo (expected score, dynamic K = 800/(N+20)+10, match multiplier M = Ippon factor × Time factor). Tiers Challenger → Bronze from rating bands. |
| **Profiles** | Rating journey, record, ippon for/against, men/kote/dō/tsuki split, head-to-head, bout history with win probability and K × M. |
| **Live recorder** | Courtside timer for designated recorders, in steps: match type (individual or team X vs Y, positional or kachinuki) → lineup and time limit → buffs/nerfs per side with a pre-bout estimate and Elo at stake → the bout (hajime/yame, ippon, hansoku, encho) with a live win estimate that updates on every point. |
| **Challenges & betting** | Members challenge each other; accepted bouts go on an upcoming list where other members bet SHC against the house at odds from the win estimate (16% tax on winnings; fighters' own stake pays 8% win tax). A court admin starts the bout in the recorder; bets settle on commit. |
| **Shiai log** | Every bout by day, with marks and rating change. Recorders can back-fill bouts. |
| **Coaching** | Coach radar assessments and remarks, physical/stamina stats (private to member + coaches). |
| **Registration** | Email-verified applications with optional student-domain and semester invite-code checks, board approval, role management. |
| **SHC wallet** | Every credit is a ledger row: openings, stakes, purchases, grants, semester income, inactivity decay, buy-backs. Balance = sum of ledger. |
| **Challenger Market** | Buffs, nerfs, hayasuburi skip/grant and club items. Orders are approved by an admin before credit moves. |
| **Research lab** | Replays all bouts with any Elo parameters and reports Brier score, log-loss and favourite-win rate (MSc groundwork). |

## Stack

Next.js 15 (App Router, server actions) · Supabase (Postgres, Auth, Row Level Security) · Tailwind CSS 4 · Vitest. Hosts free on Vercel Hobby + Supabase Free.

## Run it

```bash
npm install
npm run dev          # no env vars → read-only demo from the sheet export
npm test             # engine tests, incl. exact parity with the Google Sheet
npm run elo:report   # print the Elo ladder from the imported history
```

### Connect a real database

1. Create a free Supabase project. In **SQL editor**, run the files in `supabase/migrations/` in order (0001 → 0005, each file on its own; 0005 grants the API roles table access, which newer Supabase projects no longer do by default), then `supabase/seed.sql` (regenerate with `npm run gen:seed`).
2. In **Authentication → Providers** enable Email (magic link) and optionally Google. Set the Site URL to your deployed URL.
3. Give each member an `invite_email` in the `members` table; on first login their account links automatically. Set your own role to `owner`.
4. Copy `.env.example` to `.env.local` (or Vercel env vars) and fill in the URL, anon key and service-role key.

## Layout

```
src/lib/engine/      pure TS rating engine (Elo, legacy rules, replay, tiers) + tests
src/lib/data.ts      data access (Supabase or demo)
src/app/d/[dojo]/    dojo-scoped pages and server actions
supabase/            schema + RLS migration, generated seed
data/                legacy sheet export (142 bouts, Feb–Jun 2026)
docs/ARCHITECTURE.md design notes, data model, roadmap
```
