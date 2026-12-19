---
name: shinsei-events-grading
description: Shinsei club Events (RSVP, activities, costs, approval), examinations, the exam grading score sheet, final kyu/bogu results, BoT coach remarks / member assessment area, and the stamina log. Use before changing events/, admin/grading/, admin/events or profile remarks.
---

# Events, exams, grading, coach remarks

## Events (SQL 32, `engine/events.ts`, `lib/eventsData.ts`, rules.events, pages `events/`)

- Tables are service-key only (no member RLS reads), filtered in code.
- Publish without approval: owner, admin, Head/Deputy Head of any board; anyone proposes (Inbox ref `event:`).
- Host can be a board (details.hostBoard emb/boa/bot/club): every seat of that board (club = L1/L2) manages it;
  hostMember = person in charge. Activity kind can be several (comma list).
- Activities sit on day N of the event (date poll moves the event). Cost per person or shared split;
  budget/pax = sum.
- RSVP going/maybe/declined, whole or picked activities, +1 guests, capacity + waitlist auto-promote, deadline.
- Real-money paid tracking (host/co-host/approvers/EMB CFO), VietQR, Google Calendar + .ics, Directions =
  Google Maps URLs (no key).
- Share (Sò 2026-12-18, `events/share.tsx`): published events have "Share event" on the page and a small Share on
  upcoming cards; phone share sheet, else copies invite text + link. Link needs sign-in (no public events yet).
- Check-in counts as decay activity / Event-goer achievement per type toggle.
- Report: host, co-hosts, EMB+ write; L3+ read. Types editable at admin/events.
- Delete event (Sò 2026-12-15): managers, type DELETE.

## Examinations

- Examination type: BoT+ create, Head of BoT (or L1/L2) approves.
- Bogu & kyu test = one group target "kyu" anyone takes (result: bogu yes/no + kyu 9-3 assigned,
  details.kyuResults). 2 kyu+ needs the verified grade below.
- Results → Head of BoT approves (ref `exam_results:`) → grades/bogu via `lib/gradeWrite.ts`
  (also triggers the congratulation bonus, see shinsei-economy).
- Approved results are FINAL (Sò 2026-12-17, `resultsFinal`): no edit/cancel/delete/re-record/re-score/RSVP
  change; RSVPs also frozen while results are pending.

## Exam grading sheet (SQL 33, `engine/grading.ts`, rules.events.grading)

- Pages: `admin/grading/` (list of exams, BoT+, in Admin Panel; Sò 2026-12-17) and `admin/grading/[id]`
  (old grading/ and events/[id]/grade redirect). Sheet editor at admin/events for Head of BoT/L1/L2.
- Panel = details.examinerIds (verified 3 dan+, picked by BoT+); each scores 1-10 per item + comment
  (table event_scores); sees others after submitting.
- Page = one matrix per sheet, criteria across, examinees down, number cells (Sò 2026-12-16). BoT+ confirm the
  final kyu/bogu in a Final result section there, the only place ResultsForm is used; event page links there.
- Sheets "kyu" (4 throughout + Kirikaeshi + 5 waza) and "2kyu" (waza out, Kihon Waza Keiko Ho + Jigeiko in);
  1 kyu+ = no sheet, outside venue required (details.venue).
- Average suggests the result (bands are placeholders) and prefills ResultsForm; candidate sees own averages +
  comments after approval.

## Coach remarks (SQL 31, `engine/remarks.ts`, `lib/remarksData.ts`, profile `p/[slug]/Remarks.tsx`)

- BoT+ (`can(...,"grade")`) write remarks on a member's profile: general, or tied to one bout (Remark link in
  bout history, or "Add note" on the Shiai log under "vs" and on Challenges > Recent, for red, white or both) or
  one special training session.
- Read by the member (unless "BoT only") and BoT+; member gets an inbox note. Author or L1/L2 edit/delete.
- Part of the member assessment area with the radar "Dimension rating" (BoT+; dimensions are placeholders until
  Sò defines them) and physical stats. Records still to come.

## Stamina log (Sò 2026-12-19, SQL 0035 = sql-setup/36, `engine/stamina.ts`, `lib/staminaData.ts`, profile `p/[slug]/Stamina.tsx`)

- Tests in `rules.coaching.stamina` (default `DEFAULT_STAMINA_TESTS`): kendo core = hayasuburi, kirikaeshi (reps),
  kakarigeiko, oikomi (reps × seconds per rep), quick men / kote / kote-men (continuous 50/100/200 + time, kakarite
  counts); basic = push-ups (reps), running (km + pace). Kinds: reps, sets, burst, run. `off: true` hides a test.
- Sustainable = average of the last `staminaWindow` (5) confirmed sessions (Sò: average for simplicity).
- Logged by the member, a recorder (stands in for "team manager") or BoT+. Pending until confirmed by a BoT+
  member who checked in (practice or special training) that day, never their own; owner/admin always may.
  A logger who could confirm it is confirmed at once. Inbox note to BoT present (else owner/admin).
- Replaces body metrics push-ups/1 min, hayasuburi/1 min, 2.4 km run (`RETIRED_BODY_METRICS`, hidden).
- Plan (doc https://claude.ai/artifact/CtsSiXrcajD96ZPF1JxWaL): 2 recorder tags (kamae, sei/gyaku dō, morote/katate,
  hidari/migi, physique snapshot), 3 proficiency page replaces the Dimension rating radar, 4 Elo v2 link
  (waits for Elo v2), 5 second recorder. Memory `shinsei-player-performance`.

## Deeper sources

- Memory: `shinsei-events`, `shinsei-coach-remarks`, `shinsei-access-levels` (grades, Phase 2)
- Tests: `npx vitest run src/lib/engine/{events,grading,remarks,stamina}.test.ts`
