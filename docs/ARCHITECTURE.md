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
| `members` | A person in a dojo: role (owner/admin/recorder/member), dan, start date, `invite_email` for auto-linking on first login, `is_bank` for the Central Bank. |
| `seasons`, `season_entries` | Season windows and each member's starting rating. |
| `matches` | Red/white, ippon marks as arrays (`{Ⓜ,K}`), duration, encho, stake, status (pending → confirmed / disputed / void), who recorded and confirmed. |
| `ledger` | Every SHC movement: opening, match, purchase, grant, buy_in, refund, adjustment, transfer. Balance = sum. |
| `shop_items`, `orders` | Market catalogue (buff, nerf, item, haya_skip, haya_grant) and orders awaiting approval. |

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
- **Stake settlement (proposal):** both players stake the same amount; on confirmation `ΔSHC = round(stake × 2 × M × (S − E))` moves from loser to winner. Even match: winner gets about the stake. Big upset: up to twice the stake. Favourite beating a novice: almost nothing. It is zero-sum, so SHC does not inflate, and a bet cannot exceed either player's balance.
- **Market:** members build an order; admin approves; credit moves to the Central Bank. Prices are editable data. All 21 catalogue entries from the Tally form are loaded with prices blank.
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

## 7. Open questions for Sò

1. Meaning of ▲ and △ marks (red side counts ▲ as an ippon, white side subtracts it).
2. How SHC is earned besides stakes (hayasuburi, attendance, admin grants?).
3. Price of each buff, nerf and item.
4. What a buy-in is.
5. Who may record bouts (any member with opponent confirmation, or senpai only).
6. Confirm the proposed starting ratings, tier bands, Tmax = 90 s, and the SHC stake rule.

## Summary (again)

The MVP is built, tested against your sheet (all 12 active players' Rank Points and W/D/L match), and makes Kendo Elo the official rank. To go live it needs the GitHub repo, a free Supabase project and a free Vercel project, plus your answers on the six open questions.
