---
name: shinsei-sql-migration
description: How to add a Supabase migration to Shinsei (numbering, project-file copy, GRANTs/RLS, handing SQL to Sò) and which migrations have run in production. Use whenever a change needs a new table, column, policy or any SQL.
---

# Writing a Shinsei migration

1. Check whether SQL is really needed: many rules live in `dojos.rules` (RuleSet, `engine/types.ts`,
   defaults `engine/defaults.ts`, merged by `mergeRules`) and need no SQL.
2. Next number: see "Next new migration" in CLAUDE.md. Repo file `supabase/migrations/00NN_*.sql` =
   project file `/mnt/project-files/shinsei-challengers/sql-setup/(NN+1)_*.sql`
   (e.g. 0026_taikai_quests.sql = sql-setup/27). Write both, same content.
3. New tables need explicit GRANTs for API roles (see 0005) plus RLS policies. RLS is on every table; actions RLS
   can't express check permission in code, then write with the service key.
4. Make the code tolerate the migration not having run yet where practical (Sò runs SQL after merge).
5. Sò runs new SQL in the Supabase SQL editor (or the Supabase connector with Sò accepting). Say clearly in the
   reply that the merge needs SQL, and link the sql-setup file. Never change GRANTs/RLS in production or delete
   data without Sò's go-ahead.
6. In the same PR, bump "Next new migration" in CLAUDE.md and add a line to the history below.

## History (production status)

- Production has everything through **0029 / sql-setup 30** (tables checked 2026-12-11).
- 0030 coach remarks (sql-setup/31) written 2026-12-11, see memory `shinsei-coach-remarks` for whether it ran.
- 0031 events (sql-setup/32) written and run 2026-12-15.
- 0032 exam grading scores (sql-setup/33) written 2026-12-15, see memory `shinsei-events` for whether it ran.
- 0033 practice check-in + push subscriptions (sql-setup/34) written and run 2026-12-16 (tables checked).
- 0034 gacha v2 (sql-setup/35) written 2026-12-16, see memory `shinsei-daily-gacha` for whether it ran.
- 0035 stamina log (sql-setup/36) written 2026-12-19, see memory `shinsei-player-performance` for whether it ran.
