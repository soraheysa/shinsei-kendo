---
name: shinsei-attendance
description: Shinsei attendance rules - weekend special training (slot vote, BoT confirm, check-in, absence/late fines) and the Mon/Wed/Fri practice check-in pop-up with schedule and off days. Use before changing training/, admin/practice or check-in logic.
---

# Special training and practice check-in

## Special training (SQL 28, `engine/training.ts`, pages `training/` with own actions.ts)

- Bogu vote on Sat/Sun hour cells 9:00-22:00; BoT+ (`can(...,"grade")`) confirms a slot.
- Bogu confirm + check in (opens 60 min before, closes at end; check-in = decay activity).
- Late = check-in >30 min after start.
- After the day ends BoT+ reviews, may excuse, approves fines: absent 10 / late 5 SHC × 1.2^(earlier
  consecutive misses), to the bank, capped at balance. On time resets the streak, excused skips it,
  walk-ins (no confirm) never fined. Defaults in `engine/training.ts`.

## Practice check-in (Sò 2026-12-16, SQL 34, `engine/practice.ts`, `lib/practiceData.ts`)

- Any member checks in once per practice day (default Mon/Wed/Fri 17:00-21:00 VN) via a pop-up when they open
  the app in that window (closing it leaves a corner "Check in" button). Also on Home's Today to-do.
- Schedule + off days (rules.practice, no SQL) edited at `admin/practice` (Admin Panel) by owner/admin/EMB/BoT;
  they also see today's list.
- Counts as decay activity. Honor system (no location check).

## Deeper sources

- Memory: `shinsei-special-training`, `shinsei-practice-checkin`
- Tests: `npx vitest run src/lib/engine/{training,practice}.test.ts`
