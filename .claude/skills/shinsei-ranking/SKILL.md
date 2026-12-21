---
name: shinsei-ranking
description: Shinsei rules for Elo, tiers, new-member entry ratings, matches/challenges, matchmaking, stakes, spectator betting, Live Recorder and season close. Use before changing any of these.
---

# Ranking, matches and betting

## Elo (the official rank)

- E = 1/(1+10^(ΔR/400)), K = 800/(N+20)+10, M = ippon factor × time factor (Tmax 90 s).
- Start 1200 + 2 × legacy Rank Points (existing members only). Legacy Rank Points kept as archive only.
- Tiers: Challenger ≥1560, Diamond ≥1480, Platinum ≥1400, Gold ≥1320, Silver ≥1240, Bronze.
- Buffs/nerfs shift the expectation. Hansoku ▲: two = ippon to opponent.
- Replayed from confirmed bouts (`engine/replay.ts`); corrections are `rating_adjustments` rows (BoT ones need L2+ approval).

## New members (Sò 2026-12-08, `engine/entry.ts`, rules.registration.entry)

Join as L5 with start rating 0 (= "no entry yet"). When BoT verifies their grade: 4 kyu+ = bogu,
3 kyu+ = shiaisha, Elo starts at an ABSOLUTE value (3k 100, 2k 200, 1k 400, 1d 700, 2d 1000, 3d 1400,
4d 1700, 5d+ 2000), set once. No 1200 baseline for new members; existing members untouched.
4 kyu+ can be declared at sign-up.

## Matches

- Ranked moves Elo, min 10 SHC stake; Normal = practice.
- Auto matchmaking (closest Elo or random), open-for-challenge toggles, uneven team queues fight kachinuki.
- Stakes: loser pays stake, winner gets it minus 8% win tax (from 2026-12-03).

## Betting

- Every spectator bet vs the house at odds 1/p fixed at bet time (cap ×10), 16% tax on winnings,
  draw bets at 1/P(draw), betting closes at first Hajime.
- New-player damper (Sò 2026-12-17, rules.betting.newcomer, no SQL): a fighter with < 15 ranked bouts
  (Standing.rankedMatches) cuts the winnings part of every odd on that bout to 0.25 (×4 → ×1.75).

## Recorder and nav

- Per-member Recorder flag. Live Recorder (`shiai/live/LiveRecorder.tsx`, `Bout.tsx`) is a red header button
  (desktop nav end, phone header beside the menu), recorders only. Shiai Log sits in the Shinsei Challengers
  group (recorders only); back-fill (`shiai/new`) is a button on the Shiai log page.

## Shiai tags (Sò 2026-12-19, phase 2 of player performance, no SQL, `engine/tags.ts`)

- All in the bout's event log (`matches.events`, `engine/live.ts`): `kamae` events (set at Hajime from profile style,
  switch mid-bout within ittō: chūdan/jōdan/katate jōdan or nitō: sei/gyaku; a later event with the same `at`
  corrects), ippon detail (D → sei/gyaku dō; striker in jōdan → morote/katate; opponent in jōdan or nitō →
  hidari/migi), optional `attempt` events, a `physique` event added by commitLiveMatch (height, weight, reach,
  left-handed, age), and `tags_confirmed` from BoT+ via the Shiai log "Tags" dialog (`shiai/tagActions.ts`).
- Waza → shikake/ōji + timing by Sò's table (`wazaTags`; overrides in rules.recorder.wazaTags): debana, ai-uchi =
  sen sen no sen; suriage, kaeshi, nuki, uchiotoshi, "after a block" = go no sen (ōji); everything else sen no sen.
- Profile: arm reach (`reach_cm`) and dominant hand (`left_handed` 0/1) are body metrics, optional.
- Back-fill (`shiai/new`) has no event log, so no tags.

## Season

One RMIT semester; closing pays rank bonus and titles; Elo not reset. Season reset sends everyone an
Inbox/push note linking to their semester recap (`engine/recap.ts`, `me/recap`).

## Deeper sources

- `docs/ARCHITECTURE.md` sections 4, 7b, 7c, 7e
- Memory: `shinsei-challenges-betting`, `shinsei-ranked-matchmaking`, `shinsei-recorder-v2`,
  `shinsei-entry-elo`, `shinsei-semesters-achievements`, `shinsei-challengers-rules` (legacy sheet)
- Tests: `npx vitest run src/lib/engine/{engine,betting,forecast,teamForecast,matchmaking,entry,live,season,tags}.test.ts`
