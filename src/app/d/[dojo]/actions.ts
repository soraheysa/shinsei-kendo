"use server";
/**
 * All writes go through these server actions. Row Level Security in Postgres
 * is the real guard; these add business validation and SHC settlement.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { LEVELS, boardWallet, isBoguRental, orderDeciders, isLevel3, rentedPeriods, seatPositions, embSeats, fmtNum, orderApprovers, holdings, type ChallengeModifier, balances, isListed, can, isAdmin, isCoach, isEmb, isRecorder, lastActive, loadDojo, mergeRules, standings, challengeFighters, challengeSides, type Challenge, type Member, type QueueEntry } from "@/lib/data";
import { GRADES, danOf, gradeLabel, isClaimable, validateAccess, validateClaim, type Seat } from "@/lib/engine/access";
import { NO_ENTRY_RATING, declarableGrades, entryFor } from "@/lib/engine/entry";
import { marksFromState, reduceLive, timeUpResult, type LiveEvent } from "@/lib/engine/live";
import { groupProblem, modifierCatalog, modifierForItem, validateModifierCatalog, withEffects, type AppliedModifier, type ModifierDef, type ModifierGroup } from "@/lib/engine/modifiers";
import { betChances, quoteOdds, settleBets } from "@/lib/engine/betting";
import { challengeForecast } from "@/lib/challengeEstimate";
import { DAIHYOSEN, teamBoutRules, teamStatus, type TeamBoutResult, type TeamFormat, type TeamPlan } from "@/lib/engine/team";
import { countIppons, decideOutcome } from "@/lib/engine/ippon";
import type { Outcome, RuleSet } from "@/lib/engine/types";
import { buyBackLevel, decayOwed } from "@/lib/engine/shc";
import { slugify } from "@/lib/engine/legacyImport";
import { OPEN_STATUSES, feeFor, isMemberType, isRmitEmail, makeReferralCode, nextMembershipNo, normaliseCode, referralCredits, statusAfterApply } from "@/lib/engine/registration";
import { replay } from "@/lib/engine/replay";
import { clubToday, incomeMemo, sortSemesters, validateSemesters, type Semester } from "@/lib/engine/semester";
import { activeTitles, awardId, seasonLine, titleMetricOf, seasonTitles, titleWinners, validateTitles, type TitleDef } from "@/lib/engine/season";
import { DEFAULT_DECREE_MESSAGE, MEDALS, decreeMessage, newUnlocks, validateCatalog, type AchievementDef } from "@/lib/engine/achievements";
import { achievementsFor } from "@/lib/achievementsData";
import { needText } from "@/components/Achievements";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";
import { zodiacOf } from "@/lib/engine/plates";
import { RANKED_MIN_STAKE, balanceTeams, closestOpponent, myShare, poolProblem, randomOpponent, randomTeams, teamGroup, unevenShares, unevenTeams } from "@/lib/engine/matchmaking";
import { MAX_ACTIVE_QUESTS, POSTED_AS_LABEL, POSTING_FEE, QUEST_TYPES, abandonPenalty, bountyCollector, choreWeekLabel, choreWeekOver, holdsSlot, isChore, isTaikai, perUnit, postingFee, taikaiOpen, questType, unitName, type PostedAs } from "@/lib/engine/quests";
import { abandonsThisSemester, confirmsQuest } from "@/lib/questsData";
import { withShc } from "@/lib/shcData";
import { questApprovers, refLink, refOf } from "@/lib/pendingData";
import { SHC_DEFAULT_KEYS } from "@/lib/engine/shcStats";
import { DEFAULT_TRANSFER_FEE, boguRentQuote, semesterPay, transferFee } from "@/lib/engine/payouts";
import { isAlreadyRegistered, orphanedLoginId } from "@/lib/orphanLogin";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}

export async function recordMatch(_: unknown, f: FormData): Promise<{ error?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only designated personnel can log results." };
  const red = str(f, "red"), white = str(f, "white");
  if (!red || !white || red === white) return { error: "Pick two different players." };
  const redMarks = JSON.parse(str(f, "redMarks") || "[]") as string[];
  const whiteMarks = JSON.parse(str(f, "whiteMarks") || "[]") as string[];
  if (redMarks.length > 2 || whiteMarks.length > 2) return { error: "A sanbon shobu bout has at most 2 ippon per side." };
  const bet = Number(str(f, "bet") || 0);
  const bal = balances(d);
  if (bet < 0 || !Number.isInteger(bet)) return { error: "Stake must be a whole number." };
  if (bet > 0 && (bet > (bal.get(red) ?? 0) || bet > (bal.get(white) ?? 0)))
    return { error: `Both players need at least ${bet} ${d.dojo.currency} to stake it.` };
  const dur = str(f, "duration");
  const sb = supabaseService(); // after the isRecorder check: Recorder-flag members aren't covered by RLS
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { data: inserted, error } = await sb.from("matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null,
    played_on: str(f, "playedOn") || new Date().toISOString().slice(0, 10),
    seq: Date.now() % 2_000_000_000,
    red_id: red, white_id: white, red_marks: redMarks, white_marks: whiteMarks,
    duration_sec: dur ? Number(dur) : null, encho: f.get("encho") === "on", bet,
    notes: str(f, "notes") || null, recorded_by: d.me!.profileId, status: "confirmed",
    confirmed_by: d.me!.profileId, confirmed_at: new Date().toISOString(),
  }).select("id").single();
  if (error) return { error: error.message };
  await settleShc(dojo, inserted.id);
  await settleBounties(dojo, inserted.id);
  revalidatePath(`/d/${dojo}/shiai`);
  redirect(`/d/${dojo}/shiai`);
}

/** Commit a bout from the live recorder. The server re-derives the score from
 *  the event log rather than trusting the client's view. */
export async function commitLiveMatch(input: {
  dojo: string; red: string; white: string; bet: number; regulationSec: number; playedOn: string;
  events: LiveEvent[]; endedAt: number;
  modifiers?: AppliedModifier[]; teamMatchId?: string | null; teamPosition?: string | null; challengeId?: string | null; ranked?: boolean;
}): Promise<{ error?: string; outcome?: Outcome; ippons?: Record<"red" | "white", number> }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only designated personnel can log results." };
  if (!input.red || !input.white || input.red === input.white) return { error: "Pick two different players." };
  const known = new Set(d.members.map((m) => m.id));
  if (!known.has(input.red) || !known.has(input.white)) return { error: "Both players must be members of this dojo." };
  const cat = modifierCatalog(d.rules);
  const modifiers = cleanModifiers(input.modifiers, cat.defs);
  if (modifiers === null) return { error: "Unknown buff or nerf." };
  const gp = groupProblem(modifiers, cat.defs, cat.groups);
  if (gp) return { error: gp };
  const bet = Math.max(0, Math.floor(Number(input.bet) || 0));
  const bal = balances(d);
  if (bet > 0 && (bet > (bal.get(input.red) ?? 0) || bet > (bal.get(input.white) ?? 0)))
    return { error: `Both players need at least ${bet} ${d.dojo.currency} to stake it.` };
  const sb = supabaseService(); // after the isRecorder check: Recorder-flag members aren't covered by RLS
  let teamMatchId: string | null = null;
  if (input.teamMatchId) {
    const { data: tm } = await sb.from("team_matches").select("id, status, dojo_id").eq("id", input.teamMatchId).maybeSingle();
    if (!tm || tm.dojo_id !== d.dojo.id || tm.status !== "in_progress") return { error: "That team match is not open." };
    teamMatchId = tm.id;
  }
  let challengeId: string | null = null;
  if (input.challengeId) {
    const c = d.challenges.find((x) => x.id === input.challengeId);
    if (!c || !["accepted", "live"].includes(c.status)) return { error: "That challenge is not open any more." };
    if (c.team) return { error: "This is a team bout: record it as a team match." };
    if (!((c.challenger === input.red && c.opponent === input.white) || (c.challenger === input.white && c.opponent === input.red)))
      return { error: "The players don't match the challenge." };
    challengeId = c.id;
  }
  // Ranked (moves Elo) comes from the challenge or team match; a bout recorded on its own uses the recorder's toggle.
  let ranked = input.ranked !== false;
  if (challengeId) ranked = d.challenges.find((x) => x.id === challengeId)?.ranked !== false;
  if (teamMatchId) { const { data: tmr } = await sb.from("team_matches").select("ranked").eq("id", teamMatchId).maybeSingle(); ranked = tmr?.ranked !== false; }
  // Re-derive the result from the event log under the bout's own rules.
  const rules = teamBoutRules(modifiers, Boolean(teamMatchId) && input.teamPosition === DAIHYOSEN);
  const st = reduceLive(input.events, input.endedAt, rules);
  const outcome: Outcome = st.winner ?? timeUpResult(st.score, rules);
  const marks = marksFromState(st);
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { data: inserted, error } = await sb.from("matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null, played_on: input.playedOn, seq: Date.now() % 2_000_000_000,
    red_id: input.red, white_id: input.white,
    red_marks: marks.red, white_marks: marks.white,
    red_hansoku: st.hansoku.filter((h) => h.side === "red").length,
    white_hansoku: st.hansoku.filter((h) => h.side === "white").length,
    duration_sec: Math.round(st.elapsedMs / 1000), encho: st.encho, regulation_sec: input.regulationSec, bet,
    modifiers, outcome, team_match_id: teamMatchId, ...(challengeId ? { challenge_id: challengeId } : {}), ...(ranked === false ? { ranked: false } : {}), team_position: teamMatchId ? (input.teamPosition ?? null) : null,
    events: input.events, status: "confirmed", recorded_by: d.me!.profileId, confirmed_by: d.me!.profileId, confirmed_at: new Date().toISOString(),
  }).select("id").single();
  if (error) return { error: sql23(error.message) };
  await settleShc(input.dojo, inserted.id);
  await settleBounties(input.dojo, inserted.id);
  if (challengeId) {
    await supabaseService().from("challenges").update({ status: "done", match_id: inserted.id }).eq("id", challengeId);
    // Bets are on the challenger (red) or the opponent (white), whichever side they stood on.
    const c = d.challenges.find((x) => x.id === challengeId)!;
    const flipped = c.challenger !== input.red;
    const betOutcome: Outcome = outcome === "draw" ? "draw" : (outcome === "red") !== flipped ? "red" : "white";
    await settleChallengeBets(d.dojo.id, challengeId, betOutcome);
  }
  revalidatePath(`/d/${input.dojo}`, "layout");
  const ippons = { red: st.ippons.filter((i) => i.side === "red").length, white: st.ippons.filter((i) => i.side === "white").length };
  return { outcome, ippons };
}

/**
 * Keep only known modifiers, one of each per side, with the catalog's effect copied in (so later catalog
 * edits don't change this bout). null = something unknown.
 */
function cleanModifiers(list: AppliedModifier[] | undefined, defs: ModifierDef[]): AppliedModifier[] | null {
  if (!list) return [];
  if (!Array.isArray(list) || list.length > 20) return null;
  const seen = new Set<string>();
  const out: AppliedModifier[] = [];
  for (const m of list) {
    if (!m || !defs.some((x) => x.key === m.key) || (m.by !== "red" && m.by !== "white")) return null;
    const k = `${m.by}:${m.key}`;
    if (!seen.has(k)) { seen.add(k); out.push({ key: m.key, by: m.by }); }
  }
  return withEffects(out, defs);
}

/** Open a team match (X vs Y). Its bouts are committed one by one with its id. */
export async function createTeamMatch(input: {
  dojo: string; format: TeamFormat; redName: string; whiteName: string; red: string[]; white: string[];
  daihyosen: boolean; regulationSec: number; playedOn: string; challengeId?: string | null; ranked?: boolean;
}): Promise<{ error?: string; id?: string }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only designated personnel can log results." };
  if (input.format !== "positional" && input.format !== "kachinuki") return { error: "Pick a team format." };
  const known = new Set(d.members.filter((m) => isListed(m)).map((m) => m.id));
  const red = (input.red ?? []).filter(Boolean), white = (input.white ?? []).filter(Boolean);
  if (!red.length || !white.length) return { error: "Each team needs at least one player." };
  if (red.length > 15 || white.length > 15) return { error: "At most 15 players per team." };
  if ([...red, ...white].some((id) => !known.has(id))) return { error: "Every player must be a member of this dojo." };
  if (new Set(red).size !== red.length || new Set(white).size !== white.length) return { error: "A player can only appear once in a team." };
  if (red.some((id) => white.includes(id))) return { error: "A player can't be on both teams." };
  const sb = supabaseService(); // after the isRecorder check: Recorder-flag members aren't covered by RLS
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { data, error } = await sb.from("team_matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null, played_on: input.playedOn, format: input.format,
    red_name: input.redName.trim().slice(0, 60) || "Aka", white_name: input.whiteName.trim().slice(0, 60) || "Shiro",
    red_lineup: red, white_lineup: white, daihyosen: Boolean(input.daihyosen), regulation_sec: input.regulationSec,
    recorded_by: d.me!.profileId,
    ...(input.challengeId && d.challenges.some((c) => c.id === input.challengeId && c.team && ["accepted", "live"].includes(c.status)) ? { challenge_id: input.challengeId } : {}),
    ...((() => { const c = input.challengeId ? d.challenges.find((x) => x.id === input.challengeId) : undefined; const r = c ? c.ranked !== false : input.ranked !== false; return r ? {} : { ranked: false }; })()),
  }).select("id").single();
  if (error) return { error: sql23(error.message) };
  return { id: data.id };
}

/** Close a team match. The server recomputes the team result from the saved bouts. */
export async function finishTeamMatch(input: { dojo: string; id: string; abandon?: boolean }): Promise<{ error?: string; winner?: Outcome | null }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only designated personnel can log results." };
  const sb = supabaseService(); // after the isRecorder check: Recorder-flag members aren't covered by RLS
  const { data: tm } = await sb.from("team_matches").select("*").eq("id", input.id).maybeSingle();
  if (!tm || tm.dojo_id !== d.dojo.id) return { error: "Team match not found." };
  const { data: bouts } = await sb.from("matches").select("red_id, white_id, red_marks, white_marks, outcome, team_position, created_at")
    .eq("team_match_id", tm.id).eq("status", "confirmed").order("created_at");
  const plan: TeamPlan = { format: tm.format, daihyosen: tm.daihyosen, red: { name: tm.red_name, players: tm.red_lineup }, white: { name: tm.white_name, players: tm.white_lineup } };
  const results: TeamBoutResult[] = (bouts ?? []).map((b) => {
    const ri = countIppons(b.red_marks ?? []), wi = countIppons(b.white_marks ?? []);
    return { red: b.red_id, white: b.white_id, label: b.team_position ?? "", winner: (b.outcome as Outcome | null) ?? decideOutcome(ri, wi), ippons: { red: ri, white: wi }, daihyosen: b.team_position === DAIHYOSEN };
  });
  const status = teamStatus(plan, results);
  if (!input.abandon && !status.done) return { error: "The team match isn't decided yet." };
  const { error } = await sb.from("team_matches").update({
    status: input.abandon ? "abandoned" : "finished", winner: input.abandon ? null : status.winner,
    summary: { wins: status.wins, ippons: status.ippons, reason: input.abandon ? "Abandoned" : status.reason },
    finished_at: new Date().toISOString(),
  }).eq("id", tm.id);
  if (error) return { error: error.message };
  if (tm.challenge_id) {
    // Bets on an upcoming team match settle on the team result.
    const outcome: Outcome | "void" = input.abandon || !status.winner ? "void" : (status.winner as Outcome);
    await supabaseService().from("challenges").update({ status: outcome === "void" ? "void" : "done" }).eq("id", tm.challenge_id);
    await settleChallengeBets(d.dojo.id, tm.challenge_id, outcome);
    // Team SHC pools (Sò, 2026-12-04): each loser pays their share; each winner gets their share minus the win tax.
    const c = d.challenges.find((x) => x.id === tm.challenge_id);
    if (c?.pool && outcome !== "void" && outcome !== "draw" && !tm.pool_settled) {
      const bank = d.members.find((m) => m.isBank);
      const tax = d.rules.shc.winTax ?? 0;
      const won = outcome === "red" ? tm.red_lineup : tm.white_lineup, lost = outcome === "red" ? tm.white_lineup : tm.red_lineup;
      const rows = [
        ...lost.filter((id: string) => (c.pool![id] ?? 0) > 0).map((id: string) => ({ dojo_id: d.dojo.id, from_member: id, to_member: bank?.id ?? null, amount: c.pool![id], kind: "match", memo: "Team match pool (lost)" })),
        ...won.filter((id: string) => (c.pool![id] ?? 0) > 0).map((id: string) => ({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: id, amount: Math.floor(c.pool![id] * (1 - tax)), kind: "match", memo: `Team match pool (won, ${Math.round(tax * 100)}% tax)` })),
      ].filter((r) => r.amount > 0);
      if (rows.length) await supabaseService().from("ledger").insert(rows);
      await supabaseService().from("team_matches").update({ pool_settled: true }).eq("id", tm.id);
    }
  }
  revalidatePath(`/d/${input.dojo}`, "layout");
  return { winner: input.abandon ? null : status.winner };
}

/** Confirm via RPC (opponent or official), then settle the SHC stake. */
export async function confirmMatch(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const sb = await supabaseServer();
  const { error } = await sb.rpc("confirm_match", { p_match: id });
  if (error) throw new Error(error.message);
  await settleShc(dojo, id);
  revalidatePath(`/d/${dojo}`, "layout");
}

async function settleShc(dojo: string, matchId: string) {
  const svc = supabaseService();
  const { data: m } = await svc.from("matches").select("*").eq("id", matchId).single();
  if (!m || m.shc_settled || !m.bet) {
    await svc.from("matches").update({ shc_settled: true }).eq("id", matchId);
    return;
  }
  const d = await loadDojo(dojo);
  if (!d) return;
  const players = d.members.filter((x) => !x.isBank).map((x) => ({ id: x.id, name: x.name, startShc: 0, startRating: x.startRating ?? undefined }));
  const matches = d.matches.some((x) => x.id === matchId)
    ? d.matches
    : [...d.matches, {
        id: m.id, playedOn: m.played_on, seq: m.seq, red: m.red_id, white: m.white_id, redMarks: m.red_marks, whiteMarks: m.white_marks,
        durationSec: m.duration_sec, encho: m.encho, bet: m.bet,
        modifiers: m.modifiers ?? [], outcome: m.outcome ?? null, regulationSec: m.regulation_sec ?? null, ranked: m.ranked !== false,
      }];
  const table = replay(players, matches, d.rules, d.ratingAdjustments);
  const redDelta = table.get(m.red_id)?.history.find((h) => h.matchId === matchId)?.shcDelta ?? 0;
  const whiteDelta = table.get(m.white_id)?.history.find((h) => h.matchId === matchId)?.shcDelta ?? 0;
  if (redDelta !== 0 || whiteDelta !== 0) {
    // Loser pays the winner; anything the loser pays beyond the winner's gain is the win tax, to the house.
    const [winner, loser, gain, loss] = redDelta > 0 ? [m.red_id, m.white_id, redDelta, -whiteDelta] : [m.white_id, m.red_id, whiteDelta, -redDelta];
    const rows: Record<string, unknown>[] = [];
    if (gain > 0) rows.push({ dojo_id: m.dojo_id, from_member: loser, to_member: winner, amount: gain, kind: "match", match_id: matchId, memo: "Shiai stake settlement" });
    const bank = d.members.find((x) => x.isBank);
    if (loss > gain && bank) rows.push({ dojo_id: m.dojo_id, from_member: loser, to_member: bank.id, amount: loss - gain, kind: "match", match_id: matchId, memo: `Shiai win tax (${Math.round((d.rules.shc.winTax ?? 0) * 100)}% of the stake)` });
    if (rows.length) await svc.from("ledger").insert(rows);
  }
  await svc.from("matches").update({ shc_settled: true }).eq("id", matchId);
}

export async function voidMatch(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) throw new Error("Only designated personnel can void results.");
  const sb = supabaseService();
  const { error } = await sb.from("matches").update({ status: "void" }).eq("id", id).eq("dojo_id", d.dojo.id);
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}/shiai`);
}

/**
 * Market order (Sò, 2026-12-04). Buffs, nerfs and hayasuburi go through at once
 * when the member has enough SHC: paid to the bank and added to their inventory.
 * Items (real gear) wait for the EMB CFO, then the Head of EMB; SHC is taken at
 * the final approval.
 */
export async function placeOrder(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const me = d.me.memberId;
  let cart: Record<string, number>;
  try { cart = JSON.parse(str(f, "cart") || "{}"); } catch { return { error: "Couldn't read your cart." }; }
  type Line = { item_id: string; name: string; qty: number; price: number; category: string };
  const lines: (Line | null)[] = Object.entries(cart)
    .filter(([, q]) => Number(q) > 0)
    .map(([itemId, q]) => {
      const it = d.shop.find((s) => s.id === itemId);
      const qty = Math.floor(Number(q));
      return it && it.price != null && qty > 0 && qty <= 999 ? { item_id: it.id, name: it.name, qty, price: it.price, category: it.category } : null;
    });
  if (!lines.length || lines.some((l) => !l)) return { error: "Your cart is empty or has an item without a price." };
  const all = lines as Line[];
  const total = all.reduce((s, l) => s + l.qty * l.price, 0);
  const have = balances(d).get(me) ?? 0;
  if (total > have) return { error: `That costs ${fmtNum(total)} ${d.dojo.currency}; you have ${fmtNum(have)}.` };
  const svc = supabaseService();
  const bank = d.members.find((m) => m.isBank);
  const note = str(f, "note") || null;
  const instant = all.filter((l) => l.category !== "item"), gear = all.filter((l) => l.category === "item");
  const strip = (ls: Line[]) => ls.map(({ category: _c, ...l }) => l);
  const done: string[] = [];
  // Don't take credit if the inventory table isn't there yet (SQL 14 not run).
  const { error: ready } = await svc.from("inventory_moves").select("id").limit(1);
  if (ready) return { error: "The market is being upgraded. Try again soon (an admin needs to finish setup)." };
  if (instant.length) {
    const sum = instant.reduce((s, l) => s + l.qty * l.price, 0);
    const { data: order, error } = await svc.from("orders").insert({ dojo_id: d.dojo.id, member_id: me, lines: strip(instant), total: sum, note, status: "approved", decided_at: new Date().toISOString() }).select("id").single();
    if (error) return { error: error.message };
    const memo = instant.map((l) => `${l.qty}× ${l.name}`).join(", ");
    if (sum > 0) {
      const { error: le } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: me, to_member: bank?.id ?? null, amount: sum, kind: "purchase", order_id: order.id, memo, created_by: d.me.profileId });
      if (le) return { error: le.message };
    }
    const { error: ie } = await svc.from("inventory_moves").insert(instant.map((l) => ({ dojo_id: d.dojo.id, member_id: me, shop_item_id: l.item_id, item_name: l.name, category: l.category, qty: l.qty, reason: "Bought", order_id: order.id, created_by: d.me!.profileId })));
    if (ie) return { error: `Paid, but the inventory couldn't be updated (${ie.message}). Tell an admin.` };
    done.push(`Bought ${memo}. It's in your wallet.`);
  }
  if (gear.length) {
    const sum = gear.reduce((s, l) => s + l.qty * l.price, 0);
    const { data: pend, error } = await svc.from("orders").insert({ dojo_id: d.dojo.id, member_id: me, lines: strip(gear), total: sum, note, status: "pending", stage: "cfo" }).select("id").single();
    if (error) return { error: error.message };
    await notifyMembers(d.dojo.id, embSeats(d, "cfo"), "Item order to approve (CFO)", `${d.members.find((m) => m.id === me)?.name}: ${gear.map((l) => `${l.qty}× ${l.name}`).join(", ")} (${fmtNum(sum)} ${d.dojo.currency})`, refLink(`/d/${dojo}/admin#orders`, "order", pend.id));
    done.push(`Item order sent: the EMB CFO approves it first, then the Head of EMB. ${d.dojo.currency} is taken only when it's approved.`);
  }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: done.join(" ") };
}

/** Notify specific members (by member id). */
async function notifyMembers(dojoId: string, memberIds: string[], title: string, body: string, link: string) {
  if (!memberIds.length) return notifyAdmins(dojoId, title, body, link);
  const svc = supabaseService();
  const { data } = await svc.from("members").select("profile_id").in("id", memberIds).not("profile_id", "is", null);
  const rows = (data ?? []).map((m) => ({ dojo_id: dojoId, profile_id: m.profile_id, title, body, link }));
  if (rows.length) await svc.from("notifications").insert(rows);
}

export async function decideOrder(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me?.memberId) throw new Error("Not signed in");
  const order = d.orders.find((o) => o.id === id);
  if (!order || order.status !== "pending") throw new Error("Order is not pending");
  const stage = order.stage ?? "head";
  const rental = isBoguRental(order);
  if (!orderDeciders(d, order).includes(d.me.memberId)) throw new Error(rental ? "The EMB, the owner or an admin confirms bogu rentals." : stage === "cfo" ? "The EMB CFO approves this step." : "The Head of EMB approves this step.");
  const svc = supabaseService();
  const buyer = d.members.find((m) => m.id === order.memberId);
  const { data: prof } = await svc.from("members").select("profile_id").eq("id", order.memberId).maybeSingle();
  const what = order.lines.map((l) => `${l.qty}× ${l.name}`).join(", ");
  const now = new Date().toISOString();
  if (rental) {
    // Bogu rental (Sò, 2026-12-04): the fee was held when it was asked for. Confirm = record the rental; deny = give it back.
    const { data: upd } = await svc.from("orders").update({ status: decision === "approve" ? "approved" : "rejected", stage: null, decided_by: d.me.profileId, decided_at: now }).eq("id", id).eq("status", "pending").select("id");
    if (!upd?.length) throw new Error("Order is not pending");
    const bank = d.members.find((m) => m.isBank);
    if (decision === "approve") {
      await svc.from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: order.memberId, item_name: order.lines[0]?.name ?? "Bogu rental", category: "bogu_rent", qty: 1, reason: order.note, order_id: order.id, created_by: d.me.profileId });
      await notify(d.dojo.id, prof?.profile_id, "Bogu rental confirmed", `${what}. Collect your bogu set from the EMB.`, `/d/${dojo}/wallet`);
    } else {
      if (order.total > 0) await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: order.memberId, amount: order.total, kind: "refund", order_id: order.id, memo: `Refund · ${what} (not confirmed)`, created_by: d.me.profileId });
      await notify(d.dojo.id, prof?.profile_id, "Bogu rental not confirmed", `${what}. Your ${fmtNum(order.total)} ${d.dojo.currency} is back in your wallet. No club set is free right now; ask the EMB.`, `/d/${dojo}/wallet`);
    }
  } else if (decision !== "approve") {
    await svc.from("orders").update({ status: "rejected", decided_by: d.me.profileId, decided_at: now }).eq("id", id);
    await notify(d.dojo.id, prof?.profile_id, "Item order not approved", what, `/d/${dojo}/shop`);
  } else if (stage === "cfo") {
    await svc.from("orders").update({ stage: "head" }).eq("id", id);
    await notifyMembers(d.dojo.id, embSeats(d, "head"), "Item order to approve (Head of EMB)", `${buyer?.name}: ${what} (${fmtNum(order.total)} ${d.dojo.currency}). CFO approved.`, refLink(`/d/${dojo}/admin#orders`, "order", order.id));
  } else {
    const have = balances(d).get(order.memberId) ?? 0;
    if (order.total > have) throw new Error(`${buyer?.name} no longer has enough ${d.dojo.currency}.`);
    const bank = d.members.find((m) => m.isBank);
    if (order.total > 0) {
      const { error } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: order.memberId, to_member: bank?.id ?? null, amount: order.total, kind: "purchase", order_id: order.id, memo: what, created_by: d.me.profileId });
      if (error) throw new Error(error.message);
    }
    await svc.from("orders").update({ status: "approved", stage: null, decided_by: d.me.profileId, decided_at: now }).eq("id", id);
    await notify(d.dojo.id, prof?.profile_id, "Item order approved", `${what}. Collect it from the EMB.`, `/d/${dojo}/wallet`);
  }
  await markRefRead(d, id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** A member uses hayasuburi they own (skip their own, or grant to someone). */
export async function spendHayasuburi(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in first." };
  const me = d.me.memberId;
  const item = str(f, "item"), blocks = Math.floor(Number(str(f, "blocks")));
  const own = holdings(d, me).find((h) => (h.itemId ?? h.name) === item && h.category.startsWith("haya"));
  if (!own) return { error: "You don't own that." };
  if (!(blocks > 0) || blocks > own.qty) return { error: `You have ${own.qty} block(s) of 10.` };
  const target = own.category === "haya_grant" ? d.members.find((m) => m.id === str(f, "target") && isListed(m) && m.id !== me) : null;
  if (own.category === "haya_grant" && !target) return { error: "Pick who gets the hayasuburi." };
  const reason = own.category === "haya_grant" ? `Granted ${blocks * 10} hayasuburi to ${target!.name}` : `Skipped ${blocks * 10} hayasuburi`;
  const { error } = await supabaseService().from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: me, shop_item_id: own.itemId, item_name: own.name, category: own.category, qty: -blocks, reason, created_by: d.me.profileId });
  if (error) return { error: error.message };
  const name = d.members.find((m) => m.id === me)?.name;
  await notifyAdmins(d.dojo.id, `Hayasuburi: ${name}`, reason, `/d/${dojo}/admin`);
  if (target) {
    const { data: prof } = await supabaseService().from("members").select("profile_id").eq("id", target.id).maybeSingle();
    await notify(d.dojo.id, prof?.profile_id, `${name} granted you ${blocks * 10} hayasuburi`, "Time to swing.", `/d/${dojo}/wallet`);
  }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${reason}.` };
}

/** A fighter brings a buff (for themselves) or nerf (on the opponent) from their inventory to an accepted challenge. */
export async function addChallengeModifier(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in first." };
  const me = d.me.memberId;
  const c = d.challenges.find((x) => x.id === str(f, "challenge"));
  if (!c || c.team || ![c.challenger, c.opponent].includes(me)) return { error: "Only the two fighters can do this." };
  if (c.status !== "accepted") return { error: "Buffs and nerfs can be added once the challenge is accepted and before it starts." };
  const own = holdings(d, me).find((h) => (h.itemId ?? h.name) === str(f, "item"));
  const cat = modifierCatalog(d.rules);
  const def = own ? modifierForItem(own.name, cat.defs) : undefined;
  if (!own || !def) return { error: "Pick a buff or nerf you own." };
  // Group limits (Sò, 2026-12-04), e.g. at most 2 ippon bans on the same fighter.
  const side = (id: string) => (id === c.challenger ? "red" : "white") as "red" | "white";
  const gp = groupProblem([...(c.modifiers ?? []).map((x) => ({ key: x.key, by: side(x.by) })), { key: def.key, by: side(me) }], cat.defs, cat.groups);
  if (gp) return { error: gp };
  const svc = supabaseService();
  const { data: mv, error } = await svc.from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: me, shop_item_id: own.itemId, item_name: own.name, category: own.category, qty: -1, reason: "Used in a challenge", challenge_id: c.id, created_by: d.me.profileId }).select("id").single();
  if (error) return { error: error.message };
  const mods = [...(c.modifiers ?? []), { key: def.key, by: me, item: own.name, moveId: mv.id }];
  const { error: ce } = await svc.from("challenges").update({ modifiers: mods }).eq("id", c.id);
  if (ce) return { error: ce.message };
  const opp = me === c.challenger ? c.opponent : c.challenger;
  const { data: prof } = await svc.from("members").select("profile_id").eq("id", opp).maybeSingle();
  await notify(d.dojo.id, prof?.profile_id, `${d.members.find((m) => m.id === me)?.name} used ${def.kind === "nerf" ? "a nerf on you" : "a buff"}: ${def.label}`, "It applies when the bout starts.", `/d/${dojo}/challenges`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${own.name} added. It applies when the bout starts.` };
}

/** Owner/admin: save the buff/nerf catalog and groups (Sò, 2026-12-04). Past bouts keep the effects they were played with. */
export async function saveModifierCatalog(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins edit buffs and nerfs." };
  let defs: ModifierDef[], groups: ModifierGroup[];
  try { ({ defs, groups } = JSON.parse(str(f, "catalog"))); } catch { return { error: "Couldn't read the changes. Refresh and try again." }; }
  if (!Array.isArray(defs) || !Array.isArray(groups) || defs.length > 60 || groups.length > 20) return { error: "Too many entries." };
  const problem = validateModifierCatalog(defs, groups);
  if (problem) return { error: problem };
  const { error } = await patchRules(d, (raw) => ({ ...raw, modifiers: defs, modifierGroups: groups }));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Buffs and nerfs saved. New bouts use them; past bouts keep the rules they were played with." };
}

/** Take a buff/nerf back off a challenge before it starts (returned to the inventory). */
export async function removeChallengeModifier(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) throw new Error("Sign in first.");
  const c = d.challenges.find((x) => x.id === str(f, "challenge"));
  const idx = Number(str(f, "index"));
  const mod = c?.modifiers?.[idx];
  if (!c || !mod || mod.by !== d.me.memberId || c.status !== "accepted") throw new Error("You can't change this now.");
  await returnModifiers(d.dojo.id, c.id, [mod], d.me.profileId);
  await supabaseService().from("challenges").update({ modifiers: c.modifiers!.filter((_, i) => i !== idx) }).eq("id", c.id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Give buffs/nerfs back to their owners (challenge cancelled, voided, or taken off). */
async function returnModifiers(dojoId: string, challengeId: string, mods: ChallengeModifier[], by: string) {
  if (!mods.length) return;
  const svc = supabaseService();
  const { data: moves } = await svc.from("inventory_moves").select("*").in("id", mods.map((m) => m.moveId).filter(Boolean) as string[]);
  const rows = (moves ?? []).map((v) => ({ dojo_id: dojoId, member_id: v.member_id, shop_item_id: v.shop_item_id, item_name: v.item_name, category: v.category, qty: 1, reason: "Returned from a challenge", challenge_id: challengeId, created_by: by }));
  if (rows.length) await svc.from("inventory_moves").insert(rows);
}

export async function grantShc(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !can(d.me, "grant_shc")) throw new Error("Your role can't grant or charge credit.");
  const amount = Number(str(f, "amount"));
  const member = str(f, "member");
  const direction = str(f, "direction"); // grant | charge
  if (!member || !Number.isInteger(amount) || amount <= 0) throw new Error("Pick a member and a positive whole amount");
  const bank = d.members.find((m) => m.isBank);
  const sb = await supabaseServer();
  const row = direction === "charge"
    ? { from_member: member, to_member: bank?.id ?? null }
    : { from_member: bank?.id ?? null, to_member: member };
  const { error } = await sb.from("ledger").insert({ dojo_id: d.dojo.id, ...row, amount, kind: direction === "charge" ? "adjustment" : "grant", memo: str(f, "memo") || null, created_by: d.me.profileId });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

// ───────────── coaching ─────────────

export async function addAssessment(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  // Dimension ratings are written by BoT and above, like coach remarks (Sò 2026-12-11).
  if (!d?.me || !can(d.me, "grade")) throw new Error("The Board of Training, the owner and admins rate members");
  const scores: Record<string, number> = {};
  for (const dim of d.rules.coaching.dimensions) {
    const v = Number(f.get(`score:${dim}`));
    if (Number.isFinite(v) && v >= 1 && v <= 10) scores[dim] = v;
  }
  const sb = await supabaseServer();
  const { error } = await sb.from("assessments").insert({
    dojo_id: d.dojo.id, member_id: str(f, "member"), coach_id: d.me.memberId,
    assessed_on: str(f, "assessedOn") || new Date().toISOString().slice(0, 10),
    scores, remark: str(f, "remark") || null, visible_to_member: f.get("private") !== "on", created_by: d.me.profileId,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function addBodyMetrics(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  const member = str(f, "member");
  if (!d?.me || !(isCoach(d.me) || d.me.memberId === member)) throw new Error("Not allowed");
  const metrics: Record<string, number> = {};
  for (const m of d.rules.coaching.bodyMetrics) {
    const raw = str(f, m.key);
    if (raw !== "" && Number.isFinite(Number(raw))) metrics[m.key] = Number(raw);
  }
  if (!Object.keys(metrics).length) throw new Error("Enter at least one value");
  const sb = await supabaseServer();
  const { error } = await sb.from("body_metrics").insert({ dojo_id: d.dojo.id, member_id: member, measured_on: str(f, "measuredOn") || new Date().toISOString().slice(0, 10), metrics, created_by: d.me.profileId });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

// ───────────── SHC policies ─────────────

/** Credit every active member the semester income. */
export async function paySemesterIncome(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !can(d.me, "grant_shc")) throw new Error(`You can't grant ${d?.dojo.currency ?? "credits"}.`);
  const amount = Number(str(f, "amount")) || d.rules.shc.semesterIncome;
  const label = str(f, "label") || "Semester income";
  if (d.ledger.some((l) => l.kind === "income" && l.memo === label)) throw new Error(`"${label}" has already been paid.`);
  const bank = d.members.find((m) => m.isBank);
  // Shiaisha (bogu) get the base amount; board seats add a bonus (Sò, 2026-12-04).
  const rows = d.members.filter((m) => isListed(m)).map((m) => ({ m, pay: semesterPay(!!m.bogu, seatPositions(d, m.id), amount, d.rules.shc.seatBonus) }))
    .filter((x) => x.pay.total > 0)
    .map(({ m, pay }) => ({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: m.id, amount: pay.total, kind: "income", memo: label, created_by: d.me!.profileId }));
  if (!rows.length) throw new Error("Nobody qualifies: semester income goes to bogu members and board seats.");
  const sb = await supabaseServer();
  const { error } = await sb.from("ledger").insert(rows);
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Post inactivity decay owed by every member (returns to the Central Bank). */
export async function runDecay(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !can(d.me, "grant_shc")) throw new Error("You can't post decay.");
  const bank = d.members.find((m) => m.isBank);
  const bal = balances(d);
  const active = lastActive(d);
  const now = new Date();
  const rows = [];
  for (const m of d.members.filter((x) => !x.isBank)) {
    const lastDecay = d.ledger.filter((l) => l.kind === "decay" && l.from === m.id).map((l) => l.createdAt).sort().pop() ?? null;
    const owed = decayOwed(active.get(m.id) ?? d.ledger.find((l) => l.to === m.id)?.createdAt ?? null, lastDecay, now, bal.get(m.id) ?? 0, d.rules.shc);
    if (owed.amount > 0) rows.push({ dojo_id: d.dojo.id, from_member: m.id, to_member: bank?.id ?? null, amount: owed.amount, kind: "decay", memo: `Inactivity decay, ${owed.days} day(s)`, created_by: d.me.profileId });
  }
  if (rows.length) {
    const sb = await supabaseServer();
    const { error } = await sb.from("ledger").insert(rows);
    if (error) throw new Error(error.message);
  }
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Member with 0 SHC asks to buy back in. */
export async function requestBuyBack(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me?.memberId) throw new Error("Members only");
  if ((balances(d).get(d.me.memberId) ?? 0) > 0) throw new Error("Buy-back opens when your balance reaches 0");
  if (d.buyBacks.some((b) => b.memberId === d.me!.memberId && ["requested", "assigned"].includes(b.status))) throw new Error("You already have an open buy-back");
  const done = d.buyBacks.filter((b) => b.memberId === d.me!.memberId && b.status === "completed").map((b) => b.completedAt ?? b.createdAt);
  const lvl = buyBackLevel(done, new Date(), d.rules.shc);
  const sb = await supabaseServer();
  const { error } = await sb.from("buy_backs").insert({ dojo_id: d.dojo.id, member_id: d.me.memberId, level: lvl.level, challenge: lvl.challenge, reward: lvl.reward, status: "requested" });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Admin marks a buy-back challenge done (credits the reward) or failed. */
export async function decideBuyBack(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me)) throw new Error("Admins only");
  const b = d.buyBacks.find((x) => x.id === id);
  if (!b) throw new Error("Not found");
  const sb = await supabaseServer();
  if (decision === "completed" && b.reward > 0) {
    const bank = d.members.find((m) => m.isBank);
    const { error } = await sb.from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: b.memberId, amount: b.reward, kind: "buy_in", memo: `Buy-back level ${b.level}: ${b.challenge}`, created_by: d.me.profileId });
    if (error) throw new Error(error.message);
  }
  await sb.from("buy_backs").update({ status: decision, decided_by: d.me.profileId, completed_at: decision === "completed" ? new Date().toISOString() : null }).eq("id", id);
  revalidatePath(`/d/${dojo}`, "layout");
}

// ───────────── registration & roster ─────────────

/** Tell every EMB member (owner/admin/emb) about something waiting for them. */
/** Tell owners and admins (e.g. an Elo change waiting for approval). */
async function notifyAdmins(dojoId: string, title: string, body: string, link: string) {
  const svc = supabaseService();
  const { data: board } = await svc.from("members").select("profile_id").eq("dojo_id", dojoId).in("role", ["owner", "admin"]).not("profile_id", "is", null);
  const rows = (board ?? []).map((b) => ({ dojo_id: dojoId, profile_id: b.profile_id, title, body, link }));
  if (rows.length) await svc.from("notifications").insert(rows);
}

async function notifyEmb(dojoId: string, title: string, body: string, link: string) {
  const svc = supabaseService();
  const { data: seats } = await svc.from("board_memberships").select("member_id").eq("dojo_id", dojoId).eq("board", "emb");
  const embIds = (seats ?? []).map((x) => x.member_id);
  const { data: board } = await svc.from("members").select("id, profile_id, role").eq("dojo_id", dojoId).not("profile_id", "is", null);
  const rows = (board ?? []).filter((b) => ["owner", "admin", "emb"].includes(b.role) || embIds.includes(b.id))
    .map((b) => ({ dojo_id: dojoId, profile_id: b.profile_id, title, body, link }));
  if (rows.length) await svc.from("notifications").insert(rows);
}

async function notify(dojoId: string, profileId: string | null | undefined, title: string, body: string, link: string) {
  if (!profileId) return;
  await supabaseService().from("notifications").insert({ dojo_id: dojoId, profile_id: profileId, title, body, link });
}

/** Owner, Admin and BoT seats: the people who verify grades. */
async function notifyGraders(dojoId: string, title: string, body: string, link: string) {
  const svc = supabaseService();
  const { data: seats } = await svc.from("board_memberships").select("member_id").eq("dojo_id", dojoId).eq("board", "bot");
  const botIds = (seats ?? []).map((x) => x.member_id);
  const { data: people } = await svc.from("members").select("id, profile_id, role").eq("dojo_id", dojoId).eq("active", true).not("profile_id", "is", null);
  const rows = (people ?? []).filter((p) => ["owner", "admin"].includes(p.role) || (p.role === "board" && botIds.includes(p.id)))
    .map((p) => ({ dojo_id: dojoId, profile_id: p.profile_id, title, body, link }));
  if (rows.length) await svc.from("notifications").insert(rows);
}

/** Uploads a certificate (image or PDF, 5 MB max) to the private bucket. */
async function uploadCertificate(file: File, folder: string): Promise<{ path: string } | { error: string }> {
  if (file.size > 5 * 1024 * 1024) return { error: "Certificate must be 5 MB or smaller." };
  if (!/^image\/|^application\/pdf$/.test(file.type)) return { error: "Certificate must be an image (JPG, PNG…) or a PDF." };
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  const path = `${folder}/certificate-${Date.now()}.${ext}`;
  const { error } = await supabaseService().storage.from("certificates").upload(path, file, { contentType: file.type, upsert: false });
  return error ? { error: error.message } : { path };
}

export async function applyToJoin(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Please sign in first." };
  if (d.me.memberId) return { error: "You are already registered." };
  if (f.get("consent") !== "on") return { error: "Please tick the consent box." };
  const reg = d.rules.registration;
  const memberType = str(f, "member_type");
  if (!isMemberType(reg, memberType)) return { error: "Please choose who you are joining as." };
  // The email is already proven by the sign-in link / Google.
  const email = (d.me.email ?? "").toLowerCase();
  const rmitEmail = isRmitEmail(reg, email);
  if (memberType === "rmit" && !rmitEmail)
    return { error: `RMIT students and staff register with their RMIT email (${reg.studentDomains.map((x) => "@" + x).join(", ")}). Sign out and sign in with it.` };
  const displayName = str(f, "display_name");
  const fullName = str(f, "full_name") || null;
  if (!displayName) return { error: "Please choose a display name." };
  if (memberType !== "rmit" && !fullName) return { error: "Please add your full name." };
  // Referral codes belong to members; applicants can't read the roster, so check with the service key.
  const svc = supabaseService();
  const code = normaliseCode(str(f, "referral_code"));
  let referredBy: string | null = null;
  if (code) {
    const { data: hit } = await svc.from("members").select("id").eq("dojo_id", d.dojo.id).eq("referral_code", code).maybeSingle();
    if (!hit) return { error: "We couldn't find that invitation code. Check it with the member who gave it to you, or leave it blank." };
    referredBy = hit.id;
  } else if (reg.requireReferralCode) return { error: "An invitation code from a current member is required." };
  // Optional: an existing 2 kyu+ grade, verified later by BoT and above. Sign-up doesn't require the certificate
  // (Sò, 2026-12-04): without one it's saved as a declared grade, which counts as no grade until verified.
  // 4 kyu and 3 kyu can be declared too (Sò, 2026-12-08): they decide bogu and shiaisha. Only 2 kyu+ carry a certificate.
  const claimGrade = str(f, "claim_grade");
  const claimFile = f.get("certificate");
  const withCert = isClaimable(claimGrade) && claimFile instanceof File && claimFile.size > 0;
  if (claimGrade && !declarableGrades(d.rules.registration.entry).includes(claimGrade)) return { error: "Only 4 kyu and above can be declared. Lower kyu are given by the Board of Training after an exam." };
  if (claimGrade && withCert) {
    const problem = validateClaim({ grade: claimGrade, issuedOn: str(f, "grade_issued_on"), issuedPlace: str(f, "grade_issued_place"), hasFile: claimFile instanceof File && claimFile.size > 0 });
    if (problem) return { error: problem };
  }
  const fee = feeFor(reg, memberType);
  const status = statusAfterApply(fee, null);
  const { data: created, error } = await svc.from("registrations").insert({
    dojo_id: d.dojo.id, profile_id: d.me.profileId, member_type: memberType, email: d.me.email,
    rmit_email: rmitEmail, display_name: displayName, full_name: fullName,
    referral_code_used: code || null, referred_by: referredBy, fee_due: fee, consent: true, status,
    ...(claimGrade && !withCert ? { declared_grade: claimGrade } : {}),
  }).select("id").single();
  if (error) return { error: error.message.includes("registrations_one_open") ? "You already have a registration in progress." : error.message.includes("declared_grade") ? "Declaring a grade without a certificate needs SQL 22 in Supabase first. Add your certificate, or leave the grade blank for now." : error.message };
  if (claimGrade && withCert && claimFile instanceof File) {
    const up = await uploadCertificate(claimFile, `${d.dojo.id}/applicants/${d.me.profileId}`);
    if ("error" in up) return { error: `Your registration was sent, but the certificate didn't upload (${up.error}). Add it from your profile once you're confirmed.` };
    const { error: ce } = await svc.from("grade_claims").insert({
      dojo_id: d.dojo.id, profile_id: d.me.profileId, registration_id: created.id, grade: claimGrade,
      issued_on: str(f, "grade_issued_on"), issued_place: str(f, "grade_issued_place").slice(0, 120), certificate_path: up.path,
    });
    if (ce) return { error: `Your registration was sent, but the grade claim wasn't saved (${ce.message}). Add it from your profile once you're confirmed.` };
  }
  if (status === "payment_submitted")
    await notifyEmb(d.dojo.id, "New registration to confirm", `${displayName} (${reg.memberTypes.find((t) => t.key === memberType)?.label}).`, refLink(`/d/${dojo}/admin#applications`, "reg", created.id));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: true };
}

/** Applicant submits the bank-transfer reference after paying. */
export async function submitPayment(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Please sign in first." };
  const ref = str(f, "payment_reference");
  if (ref.length < 4) return { error: "Please paste the reference from your bank transfer." };
  const mine = d.registrations.find((r) => r.profileId === d.me!.profileId && r.status === "pending_payment");
  if (!mine) return { error: "No application is waiting for payment." };
  const { error } = await supabaseService().from("registrations")
    .update({ payment_reference: ref, payment_submitted_at: new Date().toISOString(), status: "payment_submitted" })
    .eq("id", mine.id).eq("profile_id", d.me.profileId).eq("status", "pending_payment");
  if (error) return { error: error.message };
  await notifyEmb(d.dojo.id, "Membership fee to confirm", `${mine.displayName} paid, ref ${ref}.`, refLink(`/d/${dojo}/admin#applications`, "reg", mine.id));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: true };
}

export async function withdrawApplication(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me) throw new Error("Sign in first");
  await supabaseService().from("registrations").update({ status: "withdrawn" })
    .eq("dojo_id", d.dojo.id).eq("profile_id", d.me.profileId).in("status", OPEN_STATUSES);
  revalidatePath(`/d/${dojo}`, "layout");
}

/**
 * EMB confirms the fee transfer and activates the member (or rejects / sends back for payment).
 * Writes use the service key after the role check, because activation touches
 * members, seasons, body metrics and the ledger in one go.
 */
// A submit button's name/value isn't sent when a server action handles the
// form, so each decision button gets its own action.
const withDecision = (fn: (f: FormData) => Promise<unknown>, decision: string) => async (f: FormData) => { f.set("decision", decision); await fn(f); };
export async function confirmRegistration(f: FormData) { await withDecision(decideRegistration, "approve")(f); }
export async function unpaidRegistration(f: FormData) { await withDecision(decideRegistration, "unpaid")(f); }
export async function rejectRegistration(f: FormData) { await withDecision(decideRegistration, "reject")(f); }

export async function decideRegistration(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me || !isEmb(d.me)) throw new Error("EMB team only");
  const r = d.registrations.find((x) => x.id === id);
  if (!r || !OPEN_STATUSES.includes(r.status as never)) throw new Error("Application is not open");
  const svc = supabaseService();
  const now = new Date().toISOString();
  const note = str(f, "note") || null;
  const link = `/d/${dojo}/join`;
  if (decision === "approve") {
    const reg = d.rules.registration;
    const display = r.displayName;
    let slug = slugify(display) || "member";
    if (d.members.some((m) => m.slug === slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: codes } = await svc.from("members").select("referral_code, membership_no").eq("dojo_id", d.dojo.id);
    const referralCode = makeReferralCode(display, (codes ?? []).map((c) => c.referral_code).filter(Boolean));
    const membershipNo = nextMembershipNo((codes ?? []).map((c) => c.membership_no));
    const { data: member, error } = await svc.from("members").insert({
      dojo_id: d.dojo.id, profile_id: r.profileId, invite_email: r.email, slug, display_name: display,
      // Bogu and shiaisha follow the grade once BoT verifies it (applyEntry), so everyone starts as L5.
      role: "non_shiaisha", bogu: false,
      registration_id: r.id,
      member_type: r.memberType, membership_no: membershipNo, referral_code: referralCode, referred_by: r.referredBy,
    }).select("id").single();
    if (error) throw new Error(error.message);
    const { data: season } = await svc.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
    if (season) await svc.from("season_entries").insert({ season_id: season.id, member_id: member.id, start_rating: NO_ENTRY_RATING });
    await svc.from("member_details").insert({ member_id: member.id, dojo_id: d.dojo.id, full_name: r.fullName });
    const bank = d.members.find((m) => m.isBank);
    const credits: { to: string; amount: number; kind: string; memo: string }[] = [];
    const welcome = Number(str(f, "welcome") || 0);
    if (welcome > 0) credits.push({ to: member.id, amount: welcome, kind: "income", memo: "Welcome credit" });
    for (const c of referralCredits(reg, r.referredBy, member.id)) credits.push({ ...c, kind: "referral", memo: c.to === member.id ? c.memo : `${c.memo}: ${display}` });
    if (credits.length) {
      const { error: le } = await svc.from("ledger").insert(credits.map((c) => ({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: c.to, amount: c.amount, kind: c.kind, memo: c.memo, created_by: d.me!.profileId })));
      if (le) throw new Error(le.message);
    }
    await svc.from("registrations").update({ status: "approved", member_id: member.id, decided_by: d.me.profileId, decided_at: now, admin_note: note }).eq("id", id);
    // A grade claimed at sign-up now belongs to the member and waits for BoT and above.
    const { data: linked } = await svc.from("grade_claims").update({ member_id: member.id }).eq("registration_id", r.id).eq("status", "pending").select("id, grade");
    if (linked?.length) await notifyGraders(d.dojo.id, "Grade to verify", `${display} claims ${gradeLabel(linked[0].grade)} (certificate attached).`, refLink(`/d/${dojo}/p/${slug}`, "grade", linked[0].id));
    // A grade declared without a certificate is kept as self-declared: it counts as no grade until BoT verifies it.
    else if (r.declaredGrade) {
      await svc.from("members").update({ grade: r.declaredGrade, dan: danOf(r.declaredGrade), grade_verified: false }).eq("id", member.id);
      if (!isClaimable(r.declaredGrade)) await notifyGraders(d.dojo.id, "Grade to verify", `${display} says ${gradeLabel(r.declaredGrade)}. Verify it on their profile to give bogu, shiaisha and entry Elo.`, `/d/${dojo}/p/${slug}`);
    }
    await notify(d.dojo.id, r.profileId, "Welcome to the dojo!", `You're member #${membershipNo}. Your invitation code is ${referralCode}. Finish your profile when you have a minute.${r.declaredGrade && !linked?.length ? (isClaimable(r.declaredGrade) ? ` Send your ${gradeLabel(r.declaredGrade)} certificate from your profile: until it's verified you count as ungraded.` : ` The Board of Training will verify your ${gradeLabel(r.declaredGrade)}: until then you count as ungraded.`) : ""}`, `/d/${dojo}/me`);
    if (r.referredBy && reg.referralReward > 0) {
      const referrer = await svc.from("members").select("profile_id").eq("id", r.referredBy).maybeSingle();
      await notify(d.dojo.id, referrer.data?.profile_id, `+${reg.referralReward} ${d.dojo.currency} referral reward`, `${display} joined with your code.`, `/d/${dojo}/wallet`);
    }
  } else if (decision === "unpaid") {
    // Transfer not found: send it back to the applicant to fix the reference.
    await svc.from("registrations").update({ status: "pending_payment", admin_note: note ?? "We couldn't find your transfer. Please check the reference." }).eq("id", id);
    await notify(d.dojo.id, r.profileId, "Please check your membership payment", note ?? "We couldn't find your transfer yet.", link);
  } else {
    await svc.from("registrations").update({ status: "rejected", decided_by: d.me.profileId, decided_at: now, admin_note: note }).eq("id", id);
    await svc.from("grade_claims").update({ status: "withdrawn" }).eq("registration_id", r.id).eq("status", "pending");
    await notify(d.dojo.id, r.profileId, "Your application was not approved", note ?? "Talk to a board member for details.", link);
  }
  await markRefRead(d, id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** A member edits their own profile: public fields on members, private ones in member_details. */
export async function updateMyProfile(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Only registered members can edit a profile." };
  return saveProfile(d, d.me.memberId, f);
}

/** Owner/admin: edit any member's profile, personal details and email. */
export async function updateMemberAsAdmin(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !isAdmin(d.me)) return { error: "Only owners and admins can edit member records." };
  const m = d.members.find((x) => x.id === str(f, "member") && !x.isBank);
  if (!m) return { error: "Member not found." };
  if (m.role === "owner" && d.me.role !== "owner" && m.id !== d.me.memberId) return { error: "Only the owner can edit the owner's record." };
  const svc = supabaseService();
  const email = str(f, "email").toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "That email doesn't look right." };
  const { data: row } = await svc.from("members").select("profile_id, invite_email").eq("id", m.id).single();
  if (row?.profile_id) {
    const { data: prof } = await svc.from("profiles").select("email").eq("id", row.profile_id).single();
    if (email && email !== (prof?.email ?? "").toLowerCase()) {
      // Changes the sign-in email too; marked confirmed so they aren't locked out.
      const { error: ae } = await svc.auth.admin.updateUserById(row.profile_id, { email, email_confirm: true });
      if (ae) return { error: `Couldn't change the sign-in email: ${ae.message}` };
      await svc.from("profiles").update({ email }).eq("id", row.profile_id);
    }
  } else if ((email || null) !== (row?.invite_email ?? null)) {
    const { error: ie } = await svc.from("members").update({ invite_email: email || null }).eq("id", m.id);
    if (ie) return { error: ie.message };
  }
  const r = await saveProfile(d, m.id, f);
  if (r.ok) revalidatePath(`/d/${dojo}/admin/members`, "layout");
  return r;
}

async function saveProfile(d: NonNullable<Awaited<ReturnType<typeof loadDojo>>>, memberId: string, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const t = (k: string) => str(f, k) || null;
  const n = (k: string) => (str(f, k) === "" ? null : Number(str(f, k)));
  const displayName = str(f, "display_name");
  if (!displayName) return { error: "Display name can't be empty." };
  // Grade and certificate are not edited here: BoT and above assign grades (requestGradeVerification / assignGrade).
  // Authorisation is checked by the caller; the service key writes only this member's rows.
  const svc = supabaseService();
  const { error: me } = await svc.from("members").update({
    display_name: displayName, style: t("style"), kendo_since: str(f, "kendo_since") ? `${str(f, "kendo_since")}-01` : null,
  }).eq("id", memberId).eq("dojo_id", d.dojo.id);
  if (me) return { error: me.message };
  // Plate fields (SQL 17). Kept separate so the profile still saves before that SQL runs.
  await svc.from("members").update({ pronouns: (t("pronouns") ?? "")?.slice(0, 30) || null, zodiac: zodiacOf(t("date_of_birth")) }).eq("id", memberId).eq("dojo_id", d.dojo.id);
  const { error: de } = await svc.from("member_details").upsert({
    member_id: memberId, dojo_id: d.dojo.id, full_name: t("full_name"), phone: t("phone"), date_of_birth: t("date_of_birth"),
    student_id: t("student_id"), previous_dojo: t("previous_dojo"), emergency_name: t("emergency_name"),
    emergency_phone: t("emergency_phone"), medical_notes: t("medical_notes"), updated_at: new Date().toISOString(),
    vkf_number: (t("vkf_number") ?? "")?.slice(0, 40) || null,
  });
  if (de) return { error: de.message };
  const metrics: Record<string, number> = {};
  for (const k of ["height_cm", "weight_kg"]) { const v = n(k); if (v != null && v > 0) metrics[k] = v; }
  const latest = [...d.bodyMetrics].filter((b) => b.memberId === memberId).pop()?.metrics ?? {};
  if (Object.entries(metrics).some(([k, v]) => latest[k] !== v)) {
    const { error: be } = await svc.from("body_metrics").insert({ dojo_id: d.dojo.id, member_id: memberId, metrics, created_by: d.me?.profileId ?? null });
    if (be) return { error: be.message };
  }
  revalidatePath(`/d/${d.dojo.slug}`, "layout");
  return { ok: true };
}

/** A member asks BoT and above to verify a 2 kyu+ grade they already hold. */
export async function requestGradeVerification(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Only registered members can do this." };
  const memberId = d.me.memberId;
  if (d.gradeClaims.some((c) => c.memberId === memberId && c.status === "pending")) return { error: "You already have a grade waiting for the board. Withdraw it first to send a new one." };
  const file = f.get("certificate");
  const grade = str(f, "grade"), issuedOn = str(f, "grade_issued_on"), issuedPlace = str(f, "grade_issued_place");
  const problem = validateClaim({ grade, issuedOn, issuedPlace, hasFile: file instanceof File && file.size > 0 });
  if (problem) return { error: problem };
  const up = await uploadCertificate(file as File, `${d.dojo.id}/${memberId}`);
  if ("error" in up) return { error: `Upload failed: ${up.error}` };
  const { data: claim, error } = await supabaseService().from("grade_claims").insert({
    dojo_id: d.dojo.id, profile_id: d.me.profileId, member_id: memberId, grade, issued_on: issuedOn, issued_place: issuedPlace.slice(0, 120), certificate_path: up.path,
  }).select("id").single();
  if (error) return { error: error.message };
  const me = d.members.find((m) => m.id === memberId);
  await notifyGraders(d.dojo.id, "Grade to verify", `${me?.name ?? "A member"} claims ${gradeLabel(grade)} (certificate attached).`, refLink(me ? `/d/${dojo}/p/${me.slug}` : `/d/${dojo}/admin#grades`, "grade", claim.id));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: true };
}

export async function withdrawGradeClaim(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me?.memberId) throw new Error("Sign in first");
  await supabaseService().from("grade_claims").update({ status: "withdrawn" })
    .eq("id", str(f, "id")).eq("member_id", d.me.memberId).eq("status", "pending");
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Writes a member's new grade and its history row. Caller has checked can(…, "grade"). */
async function setGrade(d: NonNullable<Awaited<ReturnType<typeof loadDojo>>>, memberId: string, grade: string | null, source: "claim" | "assigned", claimId: string | null, note: string | null) {
  const svc = supabaseService();
  const before = d.members.find((m) => m.id === memberId)?.grade ?? null;
  const { error } = await svc.from("members").update({ grade, dan: danOf(grade), grade_verified: grade != null }).eq("id", memberId).eq("dojo_id", d.dojo.id);
  if (error) return error.message;
  const { error: he } = await svc.from("grade_events").insert({
    dojo_id: d.dojo.id, member_id: memberId, from_grade: before, to_grade: grade, source, claim_id: claimId, note, created_by: d.me!.profileId,
  });
  if (he) return he.message;
  return grade ? applyEntry(d, memberId, grade) : null;
}

/**
 * New members only (Sò, 2026-12-08): a verified grade makes 4 kyu+ bogu, 3 kyu+ shiaisha, and sets the
 * absolute entry Elo once. A new member is marked by a start rating of NO_ENTRY_RATING (written at approval);
 * existing members (null or a legacy seed) are never touched, and the entry Elo is set only once.
 */
async function applyEntry(d: NonNullable<Awaited<ReturnType<typeof loadDojo>>>, memberId: string, grade: string): Promise<string | null> {
  const m = d.members.find((x) => x.id === memberId);
  if (!m || m.startRating !== NO_ENTRY_RATING) return null;
  const e = entryFor(grade, d.rules.registration.entry);
  const svc = supabaseService();
  const patch: Record<string, unknown> = {};
  if (e.bogu && !m.bogu) { patch.bogu = true; patch.bogu_since = clubToday(); }
  if (e.shiaisha && m.role === "non_shiaisha") patch.role = "shiaisha";
  if (Object.keys(patch).length) {
    let { error } = await svc.from("members").update(patch).eq("id", memberId).eq("dojo_id", d.dojo.id);
    if (error?.message.includes("bogu_since")) { delete patch.bogu_since; ({ error } = await svc.from("members").update(patch).eq("id", memberId).eq("dojo_id", d.dojo.id)); }
    if (error) return error.message;
  }
  if (e.rating != null) {
    const { data: season } = await svc.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
    if (season) {
      const { error } = await svc.from("season_entries").update({ start_rating: e.rating }).eq("season_id", season.id).eq("member_id", memberId);
      if (error) return error.message;
    }
  }
  return null;
}

/** BoT and above: confirm or reject a claimed grade. */
export async function approveGradeClaim(f: FormData) { await withDecision(decideGradeClaim, "approve")(f); }
export async function rejectGradeClaim(f: FormData) { await withDecision(decideGradeClaim, "reject")(f); }

/** Verify or deny a grade claim from a player's profile (Sò, 2026-12-04), with a message instead of an error page. */
export async function gradeDecide(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  try { await decideGradeClaim(f); } catch (e) { return { error: e instanceof Error ? e.message : "Couldn't do that." }; }
  return { ok: str(f, "decision") === "approve" ? "Grade verified." : "Claim denied." };
}

export async function decideGradeClaim(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !can(d.me, "grade")) throw new Error("Board of Training and above only");
  const c = d.gradeClaims.find((x) => x.id === id);
  if (!c || c.status !== "pending" || !c.memberId) throw new Error("This claim isn't waiting for a decision");
  const m = d.members.find((x) => x.id === c.memberId);
  if (!m) throw new Error("Member not found");
  const note = str(f, "note") || null;
  const svc = supabaseService();
  const now = new Date().toISOString();
  if (decision === "approve") {
    const err = await setGrade(d, m.id, c.grade, "claim", c.id, note);
    if (err) throw new Error(err);
    await svc.from("member_details").upsert({ member_id: m.id, dojo_id: d.dojo.id, grade_issued_on: c.issuedOn, grade_issued_place: c.issuedPlace, certificate_path: c.certificatePath, updated_at: now });
  }
  await svc.from("grade_claims").update({ status: decision === "approve" ? "approved" : "rejected", decided_by: d.me.profileId, decided_at: now, note }).eq("id", c.id).eq("status", "pending");
  const profile = (await svc.from("members").select("profile_id").eq("id", m.id).maybeSingle()).data?.profile_id;
  await notify(d.dojo.id, profile, decision === "approve" ? `Grade confirmed: ${gradeLabel(c.grade)}` : "Your grade claim wasn't confirmed",
    note ?? (decision === "approve" ? "The Board of Training checked your certificate." : "Talk to the Board of Training for details."), `/d/${dojo}/me`);
  await markRefRead(d, c.id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** BoT and above: give a member a grade (e.g. after a club exam), or clear it. */
export async function assignGrade(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !can(d.me, "grade")) return { error: "Only the Board of Training and above can assign grades." };
  const m = d.members.find((x) => x.id === str(f, "member") && isListed(x));
  if (!m) return { error: "Pick a member." };
  const grade = str(f, "grade") || null;
  if (grade && !GRADES.includes(grade)) return { error: "Pick a grade from the list." };
  if (grade === (m.grade ?? null) && m.gradeVerified) return { error: `${m.name} already holds ${gradeLabel(grade)}.` };
  const note = str(f, "note").slice(0, 200) || null;
  const err = await setGrade(d, m.id, grade, "assigned", null, note);
  if (err) return { error: err };
  const profile = (await supabaseService().from("members").select("profile_id").eq("id", m.id).maybeSingle()).data?.profile_id;
  await notify(d.dojo.id, profile, grade ? `New grade: ${gradeLabel(grade)}` : "Your grade was cleared", note ?? "Set by the Board of Training.", `/d/${dojo}/me`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${m.name}: ${gradeLabel(grade)}` };
}

/** Marks the signed-in member's notifications about this item read (their link carries ?ref=kind:id). */
async function markRefRead(d: Dojo, id: string) {
  if (!d.me?.profileId || !/^[0-9a-f-]+$/i.test(id)) return;
  const now = new Date().toISOString();
  const run = (patch: Record<string, string>) => supabaseService().from("notifications").update(patch)
    .eq("dojo_id", d.dojo.id).eq("profile_id", d.me!.profileId).like("link", `%ref=%${id}%`);
  // Read and moved to the Archive (SQL 26); before SQL 26, just read.
  const { error } = await run({ read_at: now, archived_at: now });
  if (error) await run({ read_at: now });
}

/**
 * Approve or deny straight from an inbox notification (Sò, 2026-12-04), then mark that notification read.
 * Runs the same decision as the admin desk, quests board or profile, with the same permission checks.
 */
export async function inboxDecide(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo"), noteId = str(f, "note"), approve = str(f, "decision") === "approve";
  const d = await loadDojo(dojo);
  if (!d?.me?.profileId) return { error: "Sign in first." };
  const n = d.notifications.find((x) => String(x.id) === noteId);
  const ref = refOf(n?.link);
  if (!n || !ref) return { error: "This notification has no action." };
  const g = new FormData();
  g.set("dojo", dojo); g.set("id", ref.id); g.set("decision", approve ? "approve" : "reject");
  let error: string | undefined;
  try {
    if (ref.kind === "grade") await decideGradeClaim(g);
    else if (ref.kind === "order") await decideOrder(g);
    else if (ref.kind === "reg") { if (approve) { g.set("level", "non_shiaisha"); g.set("welcome", String(d.rules.shc.semesterIncome)); } await decideRegistration(g); }
    else if (ref.kind === "quest_post") await decideQuestPost(g, approve);
    else if (ref.kind === "quest_claim") await decideTask(g, approve);
    else if (ref.kind === "elo") for (const id of ref.id.split(".").filter((x) => d.pendingAdjustments.some((a) => a.id === x))) { g.set("id", id); await decideAdjustment(g); }
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't do that.";
  }
  // Read once acted on, and also when someone else already handled it.
  if (!error || /already|not pending|isn't waiting|not open/i.test(error))
    await archiveNotes(d.me.profileId, [n.id], true);
  revalidatePath(`/d/${dojo}`, "layout");
  return error ? { error } : { ok: approve ? "Approved." : "Denied." };
}

/** Read + archive (or restore) notifications of one person. Falls back to read only before SQL 26. */
async function archiveNotes(profileId: string, ids: number[], archive: boolean): Promise<string | null> {
  if (!ids.length) return null;
  const now = new Date().toISOString();
  const svc = supabaseService();
  const { error } = await svc.from("notifications").update(archive ? { read_at: now, archived_at: now } : { archived_at: null }).in("id", ids).eq("profile_id", profileId);
  if (!error) return null;
  if (archive) await svc.from("notifications").update({ read_at: now }).in("id", ids).eq("profile_id", profileId);
  return /archived_at/.test(error.message) ? "Run SQL 26 (notification archive) in Supabase first." : error.message;
}

/** Inbox archive (Sò, 2026-12-04): archive or restore one notification, or archive everything read. */
export async function archiveNotification(f: FormData) {
  const dojo = str(f, "dojo"), what = str(f, "what");
  const d = await loadDojo(dojo);
  if (!d?.me?.profileId) return;
  const mine = d.notifications;
  const ids = what === "read" ? mine.filter((n) => n.readAt && !n.archivedAt).map((n) => n.id)
    : mine.filter((n) => String(n.id) === str(f, "id")).map((n) => n.id);
  const err = await archiveNotes(d.me.profileId, ids, what !== "restore");
  if (err) console.error("archiveNotification", err); // before SQL 26: read, not archived
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function markNotificationsRead(f: FormData) {
  const dojo = str(f, "dojo");
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return;
  await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("profile_id", auth.user.id).is("read_at", null);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Owner/admin: set a member's access level, bogu status and board seats. */
export async function setMemberAccess(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !isAdmin(d.me)) return { error: "Only owners and admins can change access." };
  const memberId = str(f, "member");
  const m = d.members.find((x) => x.id === memberId && !x.isBank);
  if (!m) return { error: "Member not found." };
  const level = str(f, "level");
  if (!LEVELS.some((l) => l.role === level)) return { error: "Pick a level." };
  if ((level === "owner" || m.role === "owner") && d.me.role !== "owner") return { error: "Only the owner can give or change Owner." };
  const seats: Seat[] = [];
  for (const b of ["emb", "boa", "bot"] as const) {
    const pos = str(f, `board_${b}`);
    if (pos === "head" || pos === "deputy" || pos === "member" || (pos === "cfo" && b === "emb")) seats.push({ board: b, position: pos });
  }
  const problem = validateAccess(level, seats);
  if (problem) return { error: problem };
  const bogu = level === "shiaisha" ? true : level === "non_shiaisha" ? false : f.get("bogu") === "on";
  const sb = await supabaseServer();
  const { error } = await sb.from("members").update({ role: level, bogu }).eq("id", memberId);
  if (error) return { error: error.message };
  // Recorder flag (SQL 20): logs shiai whatever the level. Owner/admin/board already can.
  const recorder = f.get("recorder") === "on";
  if (recorder !== Boolean(m.recorder)) {
    const { error: re } = await supabaseService().from("members").update({ recorder }).eq("id", memberId);
    if (re) return { error: re.message.includes("recorder") ? "Run SQL 20 (recorder flag) in Supabase first." : re.message };
  }
  const { error: de } = await sb.from("board_memberships").delete().eq("member_id", memberId);
  if (de) return { error: de.message };
  if (seats.length) {
    const { error: ie } = await sb.from("board_memberships").insert(seats.map((s) => ({ dojo_id: d.dojo.id, member_id: memberId, board: s.board, position: s.position })));
    if (ie) return { error: ie.message };
  }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Saved" };
}

/** Owner/admin: take a member off the club list, or bring them back. Their bouts,
 *  ratings and ledger stay, so history and other players' Elo don't change. */
// A button with its own formAction loses its name/value in React, so each
// choice gets its own action instead of a "action" field.
export async function removeMember(f: FormData) { f.set("action", "remove"); return setMemberListed(f); }
export async function restoreMember(f: FormData) { f.set("action", "restore"); return setMemberListed(f); }
export async function deleteMember(f: FormData) { f.set("action", "delete"); return setMemberListed(f); }

export async function setMemberListed(f: FormData) {
  const dojo = str(f, "dojo"), memberId = str(f, "member"), action = str(f, "action");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !isAdmin(d.me)) throw new Error("Only owners and admins can remove members.");
  const m = d.members.find((x) => x.id === memberId && !x.isBank);
  if (!m) throw new Error("Member not found");
  if (m.id === d.me.memberId) throw new Error("You can't remove yourself.");
  if (m.role === "owner" && d.me.role !== "owner") throw new Error("Only the owner can remove an owner.");
  const svc = supabaseService();
  if (action === "remove") {
    // Close their open challenges (refunding bets), drop board seats and sign-in access.
    for (const c of d.challenges.filter((c) => ["pending", "accepted", "live"].includes(c.status) && challengeFighters(c).includes(m.id))) {
      await svc.from("challenges").update({ status: "void" }).eq("id", c.id);
      await settleChallengeBets(d.dojo.id, c.id, "void");
      await returnModifiers(d.dojo.id, c.id, c.modifiers ?? [], d.me.profileId);
    }
    await svc.from("board_memberships").delete().eq("member_id", m.id);
    const { error } = await svc.from("members").update({ active: false, role: m.role === "owner" || m.role === "admin" || m.role === "board" ? "non_shiaisha" : m.role }).eq("id", m.id);
    if (error) throw new Error(error.message);
  } else if (action === "restore") {
    const { error } = await svc.from("members").update({ active: true }).eq("id", m.id);
    if (error) throw new Error(error.message);
  } else if (action === "delete") {
    // Permanent delete only for someone with no bouts and no credit history.
    const hasHistory = [...d.matches, ...d.pending].some((x) => x.red === m.id || x.white === m.id) || d.ledger.some((l) => l.from === m.id || l.to === m.id);
    if (hasHistory) throw new Error("This member has bouts or credit history, so they can only be removed, not deleted.");
    const { error } = await svc.from("members").delete().eq("id", m.id);
    if (error) throw new Error(error.message);
  } else throw new Error("Unknown action");
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Owner/admin: link for the Kendo Game section (stored in the dojo's rules). */
export async function setGameLink(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only owners and admins can change this." };
  const url = str(f, "url");
  if (url && !/^https:\/\/[^\s]+$/.test(url)) return { error: "Use a full https:// link." };
  const sb = await supabaseServer();
  const { data: row } = await sb.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const rules = { ...(row?.rules ?? {}), extras: { ...((row?.rules ?? {}).extras ?? {}), kendoGameUrl: url || null, kendoGameNote: str(f, "note").slice(0, 280) || null } };
  const { error } = await sb.from("dojos").update({ rules }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: url ? "Link saved." : "Link removed." };
}

// ───────────── tiers & achievements (owner/admin) ─────────────

async function patchRules(d: NonNullable<Awaited<ReturnType<typeof loadDojo>>>, patch: (raw: Record<string, unknown>) => Record<string, unknown>) {
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  return svc.from("dojos").update({ rules: patch(raw) }).eq("id", d.dojo.id);
}

export async function saveTiers(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can change tiers." };
  let list: { name: string; role: string; min: number; color?: string; bonus?: number }[];
  try { list = JSON.parse(str(f, "tiers")); } catch { return { error: "Couldn't read the tiers." }; }
  if (!Array.isArray(list) || list.length < 1 || list.length > 20) return { error: "Keep between 1 and 20 tiers." };
  const clean = list.map((t) => ({ name: String(t.name ?? "").trim().slice(0, 30), role: String(t.role ?? "").trim().slice(0, 40), min: Math.round(Number(t.min)), color: t.color || undefined, bonus: Math.max(0, Math.round(Number(t.bonus) || 0)) }));
  if (clean.some((t) => !t.name)) return { error: "Every tier needs a name." };
  if (new Set(clean.map((t) => t.name.toLowerCase())).size !== clean.length) return { error: "Two tiers have the same name." };
  if (clean.some((t) => !Number.isFinite(t.min) || t.min < 0)) return { error: "Minimum Elo must be 0 or more." };
  const sorted = [...clean].sort((a, b) => b.min - a.min);
  if (new Set(sorted.map((t) => t.min)).size !== sorted.length) return { error: "Two tiers start at the same Elo." };
  sorted[sorted.length - 1].min = 0; // the bottom tier catches everyone
  const tiers = sorted.map((t, i) => ({ ...t, rank: i + 1 }));
  const { error } = await patchRules(d, (raw) => ({ ...raw, tiers }));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Tiers saved. The ladder uses them right away." };
}

/** SHC default keys of this list (achievements "shc_", titles "t_") an admin removed, so the merge doesn't add them back. */
function retire(raw: Record<string, unknown>, list: { key: string }[], kind: "shc_" | "t_"): string[] {
  const keep = new Set(list.map((a) => a.key));
  const out = new Set((raw.retiredDefaults as string[] | undefined) ?? []);
  for (const k of SHC_DEFAULT_KEYS) if (k.startsWith(kind)) { if (keep.has(k)) out.delete(k); else out.add(k); }
  return [...out];
}

export async function resetAchievements(prev: unknown, f: FormData) { f.set("reset", "1"); return saveAchievements(prev, f); }

export async function saveAchievements(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can change achievements." };
  if (str(f, "reset")) {
    const { error } = await patchRules(d, (raw) => { const r = { ...raw }; delete r.achievements; return r; });
    if (error) return { error: error.message };
    revalidatePath(`/d/${dojo}`, "layout");
    return { ok: "Back to the default achievements." };
  }
  let list: AchievementDef[];
  try { list = JSON.parse(str(f, "catalog")); } catch { return { error: "Couldn't read the achievements." }; }
  if (!Array.isArray(list) || list.length > 100) return { error: "Too many achievements (100 max)." };
  const clean: AchievementDef[] = list.map((a) => ({
    key: String(a.key || crypto.randomUUID().slice(0, 8)).slice(0, 40), name: String(a.name ?? "").trim().slice(0, 40), group: String(a.group ?? "Other").trim().slice(0, 30) || "Other",
    metric: String(a.metric), levels: [0, 1, 2].map((i) => Number(a.levels?.[i] ?? 0)) as [number, number, number], enabled: a.enabled !== false, seasonal: !!a.seasonal,
    ...(String(a.message ?? "").trim() ? { message: String(a.message).trim().slice(0, 400) } : {}),
    ...(Array.isArray(a.medalMessages) && a.medalMessages.some((x) => String(x ?? "").trim()) ? { medalMessages: [0, 1, 2].map((i) => String(a.medalMessages?.[i] ?? "").trim().slice(0, 400)) as [string, string, string] } : {}),
    ...(Array.isArray(a.rewards) ? { rewards: [0, 1, 2].map((i) => Math.max(0, Math.round(Number(a.rewards?.[i] ?? 0)) || 0)) as [number, number, number] } : {}),
  }));
  const problem = validateCatalog(clean);
  if (problem) return { error: problem };
  const decree = str(f, "decree_message").trim().slice(0, 400);
  const { error } = await patchRules(d, (raw) => {
    const r: Record<string, unknown> = { ...raw, achievements: clean, retiredDefaults: retire(raw, clean, "shc_") };
    if (f.has("decree_message")) { if (decree && decree !== DEFAULT_DECREE_MESSAGE) r.decreeMessage = decree; else delete r.decreeMessage; }
    return r;
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Achievements saved." };
}

export async function awardAchievement(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can award achievements." };
  const key = str(f, "achievement"), member = str(f, "member"), level = Number(str(f, "level"));
  const def = (d.rules.achievements ?? []).find((a) => a.key === key);
  if (!def || def.metric !== "manual") return { error: "Pick a hand-awarded achievement." };
  const m = d.members.find((x) => x.id === member && !x.isBank);
  if (!m) return { error: "Pick a member." };
  if (![0, 1, 2, 3].includes(level)) return { error: "Pick a medal." };
  const { error } = await patchRules(d, (raw) => {
    const awards = { ...((raw.achievementAwards as Record<string, Record<string, number>>) ?? {}) };
    const byMember = { ...(awards[key] ?? {}) };
    if (level) byMember[member] = level; else delete byMember[member];
    awards[key] = byMember;
    return { ...raw, achievementAwards: awards };
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: level ? `${def.name} given to ${m.name}.` : `${def.name} taken back from ${m.name}.` };
}

// ───────────── season titles and season reset ─────────────

export async function resetTitles(prev: unknown, f: FormData) { f.set("reset", "1"); return saveTitles(prev, f); }

export async function saveTitles(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can change titles." };
  if (str(f, "reset")) {
    const { error } = await patchRules(d, (raw) => { const r = { ...raw }; delete r.titles; return r; });
    if (error) return { error: error.message };
    revalidatePath(`/d/${dojo}`, "layout");
    return { ok: "Back to the default titles." };
  }
  let list: TitleDef[];
  try { list = JSON.parse(str(f, "titles")); } catch { return { error: "Couldn't read the titles." }; }
  if (!Array.isArray(list) || list.length > 50) return { error: "Too many titles (50 max)." };
  const clean: TitleDef[] = list.map((t) => {
    const m = titleMetricOf(String(t.metric));
    const chance = m?.chance && t.chance && (t.chance.op === "under" || t.chance.op === "over") ? { op: t.chance.op, pct: Math.round(Number(t.chance.pct)) } : null;
    const target = m?.target && t.target ? String(t.target) : null;
    return { key: String(t.key || crypto.randomUUID().slice(0, 8)).slice(0, 40), name: String(t.name ?? "").trim().slice(0, 40), metric: String(t.metric), enabled: t.enabled !== false, anytime: t.metric === "manual" && !!t.anytime, ...(chance ? { chance } : {}), ...(target ? { target } : {}), ...(m && !m.manual && t.min != null ? { min: Number(t.min) } : {}) };
  });
  const problem = validateTitles(clean);
  if (problem) return { error: problem };
  const { error } = await patchRules(d, (raw) => ({ ...raw, titles: clean, retiredDefaults: retire(raw, clean, "t_") }));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Titles saved." };
}

/**
 * Close a season (semester): rank bonus by end-of-season tier, season titles,
 * and the next semester's SHC income. Runs once per semester.
 */
export async function runSeasonReset(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo"), semId = str(f, "semester");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !can(d.me, "grant_shc")) return { error: `Only people who can grant ${d?.dojo.currency ?? "credits"} can run the season reset.` };
  const sems = sortSemesters(d.rules.semesters ?? []);
  const sem = sems.find((s) => s.id === semId);
  if (!sem) return { error: "Pick a semester." };
  if ((d.rules.closedSeasons ?? []).includes(sem.id)) return { error: `${sem.name} has already been closed.` };
  const bonusMemo = `Season bonus · ${sem.name}`;
  if (d.ledger.some((l) => l.memo === bonusMemo)) return { error: `${sem.name} bonuses were already paid.` };
  const bank = d.members.find((m) => m.isBank);
  const listed = d.members.filter((m) => isListed(m));
  const st = standings(d);
  const lines = withShc(d, listed.map((m) => st.get(m.id)).filter((x): x is NonNullable<typeof x> => !!x).map((x) => seasonLine(x, d.rules.tiers, sem.startsOn, sem.endsOn)), sem.startsOn, sem.endsOn);
  const rows: Record<string, unknown>[] = [];
  for (const l of lines) if (l.bonus > 0)
    rows.push({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: l.id, amount: l.bonus, kind: "income", memo: bonusMemo, created_by: d.me.profileId });
  // Next semester's income, if it is set up and not paid yet.
  const next = sems.find((s) => s.startsOn > sem.endsOn);
  let incomeNote = "No next semester set up yet, so no income was paid.";
  if (next) {
    const memo = incomeMemo(next);
    if (d.ledger.some((l) => l.kind === "income" && l.memo === memo)) incomeNote = `${next.name} income was already paid.`;
    else {
      let paid = 0, total = 0;
      for (const m of listed) {
        const pay = semesterPay(!!m.bogu, seatPositions(d, m.id), d.rules.shc.semesterIncome, d.rules.shc.seatBonus);
        if (pay.total <= 0) continue;
        rows.push({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: m.id, amount: pay.total, kind: "income", memo, created_by: d.me.profileId });
        paid++; total += pay.total;
      }
      incomeNote = `${next.name} income paid to ${paid} members (${fmtNum(total)} ${d.dojo.currency}: ${d.rules.shc.semesterIncome} each for bogu members plus board seat bonuses).`;
    }
  }
  // Titles: automatic winners plus the board's picks for manual titles.
  const titles = seasonTitles(d.rules.titles as TitleDef[] | undefined);
  const winners = titleWinners(titles, lines);
  const awards: NonNullable<RuleSet["titleAwards"]> = [];
  for (const t of titles) {
    const ids = t.metric === "manual" ? [str(f, `title:${t.key}`)].filter((id) => id && listed.some((m) => m.id === id)) : winners[t.key] ?? [];
    for (const id of ids) awards.push({ season: sem.id, seasonName: sem.name, title: t.key, titleName: t.name, member: id });
  }
  if (rows.length) {
    const { error } = await supabaseService().from("ledger").insert(rows);
    if (error) return { error: error.message };
  }
  const { error } = await patchRules(d, (raw) => ({
    ...raw,
    titleAwards: [...((raw.titleAwards as RuleSet["titleAwards"]) ?? []), ...awards],
    closedSeasons: [...((raw.closedSeasons as string[]) ?? []), sem.id],
  }));
  if (error) return { error: error.message };
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "?";
  if (awards.length) {
    const { data: prof } = await supabaseService().from("members").select("id, profile_id").in("id", awards.map((a) => a.member));
    for (const a of awards) await notify(d.dojo.id, prof?.find((p) => p.id === a.member)?.profile_id, `You earned the title "${a.titleName}"`, `${sem.name} season`, `/d/${dojo}/achievements`);
  }
  revalidatePath(`/d/${dojo}`, "layout");
  const paid = lines.filter((l) => l.bonus > 0);
  return { ok: `${sem.name} closed. Rank bonus paid to ${paid.length} members (${paid.reduce((n, l) => n + l.bonus, 0)} ${d.dojo.currency}). ${awards.length} titles given${awards.length ? ` (${awards.map((a) => `${a.titleName}: ${name(a.member)}`).join(", ")})` : ""}. ${incomeNote}` };
}

/** Owner/admin: give (or take back) a title that can be given at any time. */
export async function awardTitle(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can give titles." };
  const t = activeTitles(d.rules.titles as TitleDef[] | undefined).find((x) => x.key === str(f, "title") && x.metric === "manual" && x.anytime);
  if (!t) return { error: "Pick a title that can be given at any time." };
  const m = d.members.find((x) => x.id === str(f, "member") && !x.isBank);
  if (!m) return { error: "Pick a member." };
  const take = str(f, "take") === "1";
  const season = `anytime-${clubToday().slice(0, 4)}`;
  const { error } = await patchRules(d, (raw) => {
    const list = ((raw.titleAwards as RuleSet["titleAwards"]) ?? []).filter((a) => !(take && a.title === t.key && a.member === m.id));
    if (!take && !list.some((a) => a.title === t.key && a.member === m.id && a.season === season)) list.push({ season, seasonName: clubToday().slice(0, 4), title: t.key, titleName: t.name, member: m.id });
    return { ...raw, titleAwards: list };
  });
  if (error) return { error: error.message };
  if (!take) {
    const { data: row } = await supabaseService().from("members").select("profile_id").eq("id", m.id).maybeSingle();
    await notify(d.dojo.id, row?.profile_id, `You earned the title "${t.name}"`, "", `/d/${dojo}/me#title`);
  }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: take ? `${t.name} taken back from ${m.name}.` : `${t.name} given to ${m.name}.` };
}

/** A member picks which of their titles shows next to their name (or none). */
export async function setShownTitle(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  const me = d?.me?.memberId;
  if (!d || d.mode !== "live" || !me) return { error: "Sign in as a member first." };
  const pick = str(f, "award");
  if (pick && !(d.rules.titleAwards ?? []).some((a) => a.member === me && awardId(a) === pick)) return { error: "You don't hold that title." };
  const { error } = await patchRules(d, (raw) => {
    const shown = { ...((raw.shownTitles as Record<string, string>) ?? {}) };
    if (pick) shown[me] = pick; else delete shown[me];
    return { ...raw, shownTitles: shown };
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: pick ? "Your title now shows next to your name." : "No title shown next to your name." };
}

/**
 * Level 3+ give a title its own icon (Sò, 2026-12-04): an emoji (or a few characters), or a small uploaded image.
 * Stored in rules.titleIcons by title key; an empty emoji and no file clears it back to ★.
 */
export async function setTitleIcon(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!isLevel3(d.me)) return { error: "Board members (Level 3) and above set title icons." };
  const t = activeTitles(d.rules.titles as TitleDef[] | undefined).find((x) => x.key === str(f, "title"));
  if (!t) return { error: "Pick a title." };
  const clear = str(f, "clear") === "1";
  let icon: string | null = clear ? null : str(f, "emoji").trim() || null;
  if (icon && [...icon].length > 4) return { error: "Keep the icon to one emoji (or up to 4 characters)." };
  const file = f.get("image");
  if (!clear && file instanceof File && file.size > 0) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return { error: "Use a JPG, PNG, WebP or GIF." };
    if (file.size > 512 * 1024) return { error: "Keep the image under 512 KB (it shows at text size)." };
    const ext = file.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${d.dojo.id}/title-icons/${t.key.replace(/[^a-z0-9_-]/gi, "")}-${Date.now()}.${ext}`;
    const { error } = await supabaseService().storage.from("avatars").upload(path, file, { contentType: file.type, upsert: false });
    if (error) return { error: error.message.includes("not found") ? "Run SQL 17 (guild plates) in Supabase first." : error.message };
    icon = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${path}`;
  }
  const { error } = await patchRules(d, (raw) => {
    const icons = { ...((raw.titleIcons as Record<string, string>) ?? {}) };
    if (icon) icons[t.key] = icon; else delete icons[t.key];
    return { ...raw, titleIcons: icons };
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: icon ? `${t.name} has its new icon.` : `${t.name} is back to ★.` };
}

// ───────────── semesters ─────────────

export async function deleteSemester(prev: unknown, f: FormData) { f.set("delete", "1"); return saveSemester(prev, f); }

/** Board (L3+): add or edit a semester. Stored in dojos.rules.semesters. */
export async function saveSemester(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !can(d.me, "manage")) return { error: "Only board members, admins and the owner can change semesters." };
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const list = ((raw.semesters as Semester[] | undefined) ?? []).slice();
  const id = str(f, "id") || crypto.randomUUID();
  const sem: Semester = { id, name: str(f, "name").slice(0, 60), startsOn: str(f, "starts_on"), endsOn: str(f, "ends_on") };
  const next = str(f, "delete") ? list.filter((s) => s.id !== id) : [...list.filter((s) => s.id !== id), sem];
  const problem = str(f, "delete") ? null : validateSemesters(next);
  if (problem) return { error: problem };
  const { error } = await svc.from("dojos").update({ rules: { ...raw, semesters: sortSemesters(next) } }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: str(f, "delete") ? "Semester removed." : "Saved." };
}

/** Owner/admin: approve or reject an Elo change proposed by BoT. */
export async function approveAdjustment(f: FormData) { await withDecision(decideAdjustment, "approve")(f); }
export async function rejectAdjustment(f: FormData) { await withDecision(decideAdjustment, "reject")(f); }

export async function decideAdjustment(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d || !can(d.me, "adjust_elo")) throw new Error("Only owners and admins approve Elo changes.");
  const sb = await supabaseServer();
  const { error } = await sb.from("rating_adjustments").update({
    status: decision === "approve" ? "approved" : "rejected", approved_by: d.me!.profileId, approved_at: new Date().toISOString(),
    // Approved changes take effect now, after the bouts played since the proposal.
    ...(decision === "approve" ? { played_on: new Date().toISOString().slice(0, 10), seq: Date.now() % 2_000_000_000 } : {}),
  }).eq("id", id).eq("status", "pending");
  if (error) throw new Error(error.message);
  await markRefRead(d, id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/**
 * Create a sign-in account for a member. If the email already has an account
 * that nobody uses (no linked member, no open registration), that account is
 * released: it gets the new password and is linked to this member.
 * Returns an error message, or null on success.
 */
async function createOrReuseLogin(svc: ReturnType<typeof supabaseService>, email: string, memberId: string, password: string, mustChange: boolean): Promise<string | null> {
  const { error } = await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { must_change_password: mustChange } });
  if (!error) return null;
  if (!isAlreadyRegistered(error.message)) return error.message;
  const orphan = await orphanedLoginId(svc, email);
  if (!orphan) return "this email's account is already linked to another member or has an open registration";
  const { data: u } = await svc.auth.admin.getUserById(orphan);
  const { error: upd } = await svc.auth.admin.updateUserById(orphan, { password, email_confirm: true, user_metadata: { ...(u.user?.user_metadata ?? {}), must_change_password: mustChange } });
  if (upd) return upd.message;
  const { error: link } = await svc.from("members").update({ profile_id: orphan }).eq("id", memberId).is("profile_id", null);
  return link ? link.message : null;
}

/**
 * Owner/admin: create sign-in accounts with a temporary password for members
 * who have an email on file but no account yet. They must choose their own
 * password at first sign-in (user_metadata.must_change_password).
 */
export async function createDefaultLogins(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can do this." };
  const password = String(f.get("password") ?? "");
  if (password.length < 8) return { error: "The temporary password needs at least 8 characters." };
  const svc = supabaseService();
  const { data: rows } = await svc.from("members").select("id, display_name, invite_email").eq("dojo_id", d.dojo.id).is("profile_id", null).eq("is_bank", false).eq("active", true).not("invite_email", "is", null);
  const done: string[] = [], failed: string[] = [];
  for (const r of rows ?? []) {
    const email = String(r.invite_email ?? "").trim().toLowerCase();
    if (!email) continue;
    const error = await createOrReuseLogin(svc, email, r.id, password, true);
    (error ? failed : done).push(error ? `${r.display_name} (${error})` : r.display_name);
  }
  revalidatePath(`/d/${dojo}`, "layout");
  if (!done.length && !failed.length) return { ok: "Everyone with an email already has an account. Nothing to do." };
  return { ok: `Created ${done.length} account${done.length === 1 ? "" : "s"}${done.length ? `: ${done.join(", ")}` : ""}. They sign in with their email and the temporary password, then must choose their own.${failed.length ? ` Not created: ${failed.join("; ")}.` : ""}` };
}

/** Owner only: set a member's sign-in password (creates the account if they have an email but none yet). Logged. */
export async function setMemberPassword(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || d.me?.role !== "owner") return { error: "Only the owner can manage passwords." };
  const m = d.members.find((x) => x.id === str(f, "member") && !x.isBank);
  if (!m) return { error: "Member not found." };
  const password = String(f.get("password") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  const mustChange = f.get("must_change") === "on";
  const svc = supabaseService();
  const { data: row } = await svc.from("members").select("profile_id, invite_email").eq("id", m.id).single();
  let created = false;
  if (row?.profile_id) {
    const { data: u } = await svc.auth.admin.getUserById(row.profile_id);
    const { error } = await svc.auth.admin.updateUserById(row.profile_id, { password, user_metadata: { ...(u.user?.user_metadata ?? {}), must_change_password: mustChange } });
    if (error) return { error: error.message };
  } else {
    const email = String(row?.invite_email ?? "").trim().toLowerCase();
    if (!email) return { error: `${m.name} has no email on file. Add one above first.` };
    const error = await createOrReuseLogin(svc, email, m.id, password, mustChange);
    if (error) return { error };
    created = true;
  }
  const at = new Date().toISOString();
  await patchRules(d, (raw) => ({ ...raw, passwordResets: [...(((raw.passwordResets as unknown[]) ?? []).slice(-99)), { member: m.id, by: d.me!.memberId, at, mustChange, created }] }));
  const { data: prof } = await svc.from("members").select("profile_id").eq("id", m.id).maybeSingle();
  await notify(d.dojo.id, prof?.profile_id, "Your password was changed by the club owner", mustChange ? "You'll be asked to choose your own password when you next sign in." : "Ask the owner for your new password.", `/account/password`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${created ? "Account created for" : "Password set for"} ${m.name}.${mustChange ? " They must choose their own at next sign-in." : ""}` };
}

// ───────────── market items ─────────────

type MarketRow = { id?: string; category: string; name: string; description?: string | null; price: number | null; unit?: string | null; stock?: number | null; active: boolean; sort: number };
const SHOP_CATEGORIES = ["buff", "nerf", "item", "haya_skip", "haya_grant"];

/** Owner, admins and SHC granters (EMB, BoA): edit market items and prices. Items are hidden, never deleted (orders refer to them). */
export async function saveMarket(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !can(d.me, "grant_shc")) return { error: "Only the owner, admins, EMB and BoA can edit the market." };
  let rows: MarketRow[];
  try { rows = JSON.parse(str(f, "items")); } catch { return { error: "Couldn't read the items." }; }
  if (!Array.isArray(rows) || rows.length > 300) return { error: "Too many items." };
  const clean = rows.map((r, i) => ({
    id: r.id || undefined, dojo_id: d.dojo.id, category: String(r.category), name: String(r.name ?? "").trim().slice(0, 80),
    description: String(r.description ?? "").trim().slice(0, 300) || null,
    price: r.price == null || String(r.price) === "" ? null : Math.round(Number(r.price)),
    unit: String(r.unit ?? "").trim().slice(0, 30) || null,
    stock: r.stock == null || String(r.stock) === "" ? null : Math.round(Number(r.stock)),
    active: r.active !== false, sort: i,
  }));
  for (const r of clean) {
    if (!r.name) return { error: "Every item needs a name." };
    if (!SHOP_CATEGORIES.includes(r.category)) return { error: `${r.name}: pick a category.` };
    if (r.price != null && (!Number.isFinite(r.price) || r.price < 0)) return { error: `${r.name}: the price must be 0 or more (or empty for "not set").` };
    if (r.stock != null && (!Number.isFinite(r.stock) || r.stock < 0)) return { error: `${r.name}: stock must be 0 or more (or empty for unlimited).` };
  }
  const svc = supabaseService();
  const existing = clean.filter((r) => r.id), fresh = clean.filter((r) => !r.id).map(({ id: _id, ...r }) => r);
  if (existing.length) { const { error } = await svc.from("shop_items").upsert(existing); if (error) return { error: error.message }; }
  if (fresh.length) { const { error } = await svc.from("shop_items").insert(fresh); if (error) return { error: error.message }; }
  revalidatePath(`/d/${dojo}`, "layout");
  const priced = clean.filter((r) => r.active && r.price != null).length;
  return { ok: `Market saved. ${priced} of ${clean.filter((r) => r.active).length} visible items have a price.` };
}

export async function addMember(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me)) throw new Error("Admins only");
  const name = str(f, "name");
  let slug = slugify(name) || "member";
  if (d.members.some((m) => m.slug === slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const sb = await supabaseServer();
  const { error } = await sb.from("members").insert({ dojo_id: d.dojo.id, slug, display_name: name, invite_email: str(f, "email") || null, role: str(f, "level") === "shiaisha" ? "shiaisha" : "non_shiaisha", bogu: str(f, "level") === "shiaisha" });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

// ───────────── recalibration ─────────────

/** Owner/admin: set any player's Elo and SHC balance. Each change is logged
 *  (rating adjustment or ledger adjustment) with the reason given. */
export async function recalibrate(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Please sign in." };
  const eloDirect = can(d.me, "adjust_elo"), eloPropose = !eloDirect && can(d.me, "propose_elo"), shcOk = can(d.me, "grant_shc");
  if (!eloDirect && !eloPropose && !shcOk) return { error: "You don't have permission to recalibrate." };
  const reason = str(f, "reason");
  if (reason.length < 3) return { error: "Give a reason (it is shown in the history)." };
  const table = standings(d);
  const bal = balances(d);
  const bank = d.members.find((m) => m.isBank);
  const today = new Date().toISOString().slice(0, 10);
  const seq = Date.now() % 2_000_000_000;
  const ratingRows: Record<string, unknown>[] = [];
  const ledgerRows: Record<string, unknown>[] = [];
  for (const m of d.members.filter((x) => !x.isBank)) {
    const eloIn = str(f, `elo_${m.id}`), shcIn = str(f, `shc_${m.id}`);
    if (eloIn !== "" && !eloDirect && !eloPropose) return { error: "Your board can't change Elo." };
    if (shcIn !== "" && !shcOk) return { error: `Your board can't change ${d.dojo.currency} balances.` };
    if (eloIn !== "") {
      const target = Number(eloIn);
      if (!Number.isFinite(target) || target < 0 || target > 4000) return { error: `Elo for ${m.name} must be a number between 0 and 4000.` };
      const delta = Math.round((target - (table.get(m.id)?.rating ?? d.rules.elo.defaultRating)) * 100) / 100;
      if (Math.abs(delta) >= 0.5) ratingRows.push({ dojo_id: d.dojo.id, member_id: m.id, delta, reason, played_on: today, seq, created_by: d.me!.profileId, status: eloDirect ? "approved" : "pending" });
    }
    if (shcIn !== "") {
      const target = Number(shcIn);
      if (!Number.isInteger(target) || target < 0) return { error: `${d.dojo.currency} for ${m.name} must be a whole number, 0 or more.` };
      const diff = target - (bal.get(m.id) ?? 0);
      if (diff !== 0)
        ledgerRows.push({
          dojo_id: d.dojo.id, amount: Math.abs(diff), kind: "adjustment", memo: `Recalibration: ${reason}`, created_by: d.me!.profileId,
          ...(diff > 0 ? { from_member: bank?.id ?? null, to_member: m.id } : { from_member: m.id, to_member: bank?.id ?? null }),
        });
    }
  }
  if (!ratingRows.length && !ledgerRows.length) return { error: "Nothing changed. Type a new value next to a player first." };
  const sb = await supabaseServer();
  let eloIds: string[] = [];
  if (ratingRows.length) { const { data: rows, error } = await sb.from("rating_adjustments").insert(ratingRows).select("id"); if (error) return { error: error.message }; eloIds = (rows ?? []).map((x) => x.id); }
  if (ledgerRows.length) { const { error } = await sb.from("ledger").insert(ledgerRows); if (error) return { error: error.message }; }
  if (eloPropose && ratingRows.length) await notifyAdmins(d.dojo.id, "Elo changes waiting for approval", `${ratingRows.length} change(s) proposed: ${reason}`, eloIds.length ? refLink(`/d/${dojo}/admin#recalibrate`, "elo", eloIds.join(".")) : `/d/${dojo}/admin#recalibrate`);
  revalidatePath(`/d/${dojo}`, "layout");
  if (eloPropose && ratingRows.length) return { ok: `Sent ${ratingRows.length} Elo change(s) to Admin for approval${ledgerRows.length ? ` and saved ${ledgerRows.length} ${d.dojo.currency} change(s)` : ""}.` };
  return { ok: `Saved ${ratingRows.length} Elo and ${ledgerRows.length} ${d.dojo.currency} change${ratingRows.length + ledgerRows.length === 1 ? "" : "s"}.` };
}

// ───────────── challenges ─────────────

const OPEN_CHALLENGE = ["pending", "accepted", "live"];

const NEED_SQL23 = "Run SQL 23 (ranked matches and matchmaking) in Supabase first.";
const sql23 = (m: string) => (/ranked|accepts|pool|open_for_|match_queue|pairing/.test(m) ? NEED_SQL23 : m);
/** Auto-accept: Ranked and Normal each have their own "open" toggle (Sò, 2026-12-04). */
const isOpenFor = (m: Member | undefined, ranked: boolean) => !!m && (ranked ? !!m.openForChallenge : !!m.openForNormal);
type D = NonNullable<Awaited<ReturnType<typeof loadDojo>>>;

/**
 * Challenge someone (Sò, 2026-12-04). Ranked: moves Elo, stake at least 10 SHC. Normal: no Elo, stake optional.
 * If the opponent is "open for challenge" (and can cover the stake) it's accepted at once.
 */
export async function createChallenge(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean | string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const me = d.me.memberId;
  const opponent = str(f, "opponent");
  const ranked = str(f, "ranked") !== "0";
  if (!d.me.bogu) return { error: "Only bogu members (shiaisha) can challenge. You can still bet on bouts." };
  const opp = d.members.find((m) => m.id === opponent && isListed(m));
  if (!opp || opponent === me) return { error: "Pick someone else to challenge." };
  if (!opp.bogu) return { error: `${opp.name} isn't a bogu member, so they can't be challenged.` };
  const stake = Number(str(f, "stake") || 0);
  if (!Number.isInteger(stake) || stake < 0) return { error: "Stake must be a whole number." };
  if (ranked && stake < RANKED_MIN_STAKE) return { error: `Ranked matches need a stake of at least ${RANKED_MIN_STAKE} ${d.dojo.currency}.` };
  const bal = balances(d);
  if (stake > (bal.get(me) ?? 0)) return { error: `You don't have ${stake} ${d.dojo.currency} to stake.` };
  if (d.challenges.some((c) => !c.team && OPEN_CHALLENGE.includes(c.status) && ((c.challenger === me && c.opponent === opponent) || (c.challenger === opponent && c.opponent === me))))
    return { error: `You already have an open challenge with ${opp.name}.` };
  const auto = isOpenFor(opp, ranked) && stake <= (bal.get(opponent) ?? 0);
  const svc = supabaseService();
  const now = new Date().toISOString();
  const { error } = await svc.from("challenges").insert({
    dojo_id: d.dojo.id, challenger_id: me, opponent_id: opponent, stake, ranked,
    message: str(f, "message").slice(0, 280) || null, proposed_for: str(f, "proposed_for") || null, created_by: d.me.profileId,
    ...(auto ? { status: "accepted", responded_at: now } : {}),
  });
  if (error) return { error: sql23(error.message) };
  const myName = d.members.find((m) => m.id === me)?.name ?? "Someone";
  const { data: oppRow } = await svc.from("members").select("profile_id").eq("id", opponent).single();
  await notify(d.dojo.id, oppRow?.profile_id, auto ? `${myName} challenged you (auto-accepted)` : `${myName} challenged you`, `${ranked ? "Ranked" : "Normal"} match${stake ? `, stake ${stake} ${d.dojo.currency}` : ""}.${auto ? " You're open for challenges, so it's on the upcoming list." : " Accept or decline."}`, `/d/${dojo}/challenges`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: auto ? `${opp.name} is open for challenges: it's accepted and on the upcoming list.` : "Challenge sent. They have been notified." };
}

/**
 * Team challenge (Sò, 2026-12-04): pick your teammates and the other team. Every player sets in an SHC share;
 * the two pools must match (Ranked: at least 10 per player). Everyone except you accepts (auto if they're open).
 */
export async function createTeamChallenge(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const me = d.me.memberId;
  if (!d.me.bogu) return { error: "Only bogu members (shiaisha) can challenge." };
  const ranked = str(f, "ranked") !== "0";
  let red: string[], white: string[], pool: Record<string, number>;
  try { ({ red, white, pool } = JSON.parse(str(f, "plan"))); } catch { return { error: "Couldn't read the teams." }; }
  red = (red ?? []).filter(Boolean); white = (white ?? []).filter(Boolean);
  if (!red.includes(me)) red = [me, ...red.filter((x) => x !== me)];
  // Sides may be uneven, e.g. 1 vs 3 (Sò, 2026-12-04); the pools still have to match in total.
  if (!red.length || !white.length || red.length + white.length < 2) return { error: "Both sides need players." };
  if (red.length > 7 || white.length > 7) return { error: "At most 7 players per team." };
  const all = [...red, ...white];
  if (new Set(all).size !== all.length) return { error: "A player can only appear once." };
  for (const id of all) {
    const m = d.members.find((x) => x.id === id && isListed(x));
    if (!m) return { error: "Every player must be a member." };
    if (!m.bogu) return { error: `${m.name} isn't a bogu member.` };
  }
  pool = Object.fromEntries(all.map((id) => [id, Math.floor(Number(pool?.[id] ?? 0))]));
  const pp = poolProblem(red, white, pool, ranked, d.dojo.currency);
  if (pp) return { error: pp };
  const bal = balances(d);
  const short = all.find((id) => (pool[id] ?? 0) > (bal.get(id) ?? 0));
  if (short) return { error: `${d.members.find((m) => m.id === short)?.name} doesn't have ${pool[short]} ${d.dojo.currency}.` };
  const accepts: Record<string, boolean> = { [me]: true };
  for (const id of all) if (id !== me && isOpenFor(d.members.find((m) => m.id === id), ranked) && (pool[id] ?? 0) <= (bal.get(id) ?? 0)) accepts[id] = true;
  const done = all.every((id) => accepts[id]);
  const team: TeamPlan = { format: str(f, "format") === "kachinuki" ? "kachinuki" : "positional", daihyosen: f.get("daihyosen") === "on",
    red: { name: str(f, "red_name").slice(0, 60) || "Aka", players: red }, white: { name: str(f, "white_name").slice(0, 60) || "Shiro", players: white } };
  const svc = supabaseService();
  const { error } = await svc.from("challenges").insert({
    dojo_id: d.dojo.id, challenger_id: red[0], opponent_id: white[0], stake: 0, ranked, team, pool, accepts,
    status: done ? "accepted" : "pending", ...(done ? { responded_at: new Date().toISOString() } : {}),
    message: str(f, "message").slice(0, 280) || null, proposed_for: str(f, "proposed_for") || null, created_by: d.me.profileId,
  });
  if (error) return { error: sql23(error.message) };
  const myName = d.members.find((m) => m.id === me)?.name ?? "Someone";
  await notifyMembers(d.dojo.id, all.filter((id) => !accepts[id]), `${myName}: ${ranked ? "Ranked" : "Normal"} team match`, `${red.length} vs ${white.length}. Accept or decline.`, `/d/${dojo}/challenges`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: done ? "Everyone is open for challenges: the team match is on the upcoming list." : "Team challenge sent. It goes on the upcoming list once everyone accepts." };
}

/** Turn "open for challenge" on or off. Turning it on also accepts challenges already waiting for you. */
export async function setOpenForChallenge(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) throw new Error("Sign in first.");
  const me = d.me.memberId;
  const on = str(f, "on") === "1";
  const ranked = str(f, "kind") !== "normal";
  const svc = supabaseService();
  const { error } = await svc.from("members").update(ranked ? { open_for_challenge: on } : { open_for_normal: on }).eq("id", me);
  if (error) throw new Error(sql23(error.message));
  if (on) {
    const bal = balances(d).get(me) ?? 0;
    for (const c of d.challenges.filter((x) => x.status === "pending" && (x.ranked !== false) === ranked)) {
      if (!c.team && c.opponent === me && c.stake <= bal) await svc.from("challenges").update({ status: "accepted", responded_at: new Date().toISOString() }).eq("id", c.id);
      else if (c.team && challengeFighters(c).includes(me) && !c.accepts?.[me] && (c.pool?.[me] ?? 0) <= bal) await acceptTeamSeat(d, c, me);
    }
  }
  revalidatePath(`/d/${dojo}`, "layout");
}

async function acceptTeamSeat(d: D, c: Challenge, me: string) {
  const accepts = { ...(c.accepts ?? {}), [me]: true };
  const done = challengeFighters(c).every((id) => accepts[id]);
  await supabaseService().from("challenges").update({ accepts, ...(done ? { status: "accepted", responded_at: new Date().toISOString() } : {}) }).eq("id", c.id).eq("status", "pending");
  if (done) await notifyMembers(d.dojo.id, challengeFighters(c), "Team match is on", "Everyone accepted. It's on the upcoming list.", `/d/${d.dojo.slug}/challenges`);
}

/**
 * Join a matchmaking queue (Sò, 2026-12-04): Ranked or Normal, individual or team (size), at a stake
 * (per player for teams; Ranked defaults to 10 SHC). Pairs at once with the closest Elo if someone fits.
 */
export async function joinQueue(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  if (!d.me.bogu) return { error: "Only bogu members (shiaisha) can queue for matches." };
  const me = d.me.memberId;
  const ranked = str(f, "ranked") !== "0";
  const format = str(f, "format") === "team" ? "team" : "individual";
  const size = (k: string) => Math.min(7, Math.max(1, Math.floor(Number(str(f, k)) || 2)));
  // Teams can be uneven, e.g. 1 vs 3 (Sò, 2026-12-04). team_size is my side, vs_size the other side.
  const teamSize = format === "team" ? size("team_size") : 1;
  const vsSize = format === "team" ? size("vs_size") : 1;
  if (format === "team" && teamSize + vsSize < 3) return { error: "A team match needs at least 3 fighters (for example 1 vs 2)." };
  const stake = Math.floor(Number(str(f, "stake") || (ranked ? RANKED_MIN_STAKE : 0)));
  // Normal individual queues always pair at random (Sò, 2026-12-04).
  const pairing = (!ranked && format === "individual") || str(f, "pairing") === "random" ? "random" : "elo";
  if (!Number.isInteger(stake) || stake < 0) return { error: "Stake must be a whole number." };
  if (ranked && stake < RANKED_MIN_STAKE) return { error: `Ranked needs at least ${RANKED_MIN_STAKE} ${d.dojo.currency}.` };
  // SHC is held per queue entry: everything you're already waiting with counts against your balance.
  const share = myShare(stake, teamSize, vsSize);
  const held = d.queue.filter((q) => q.memberId === me).reduce((s, q) => s + myShare(q.stake, q.teamSize, q.vsSize), 0);
  const bal = balances(d).get(me) ?? 0;
  if (held + share > bal) return { error: `This needs ${share} ${d.dojo.currency}; you have ${bal}${held ? `, with ${held} already held by your other queues` : ""}.` };
  // Any queue can take several entries from the same member (Sò, 2026-12-04); each holds its own SHC.
  const svc = supabaseService();
  const row = { dojo_id: d.dojo.id, member_id: me, ranked, format, team_size: teamSize, stake, pairing };
  let { data: entry, error } = await svc.from("match_queue").insert({ ...row, vs_size: vsSize }).select("id").single();
  if (error && /vs_size/.test(error.message)) {
    if (teamSize !== vsSize) return { error: "Run SQL 24 (uneven team queues) in Supabase first." };
    ({ data: entry, error } = await svc.from("match_queue").insert(row).select("id").single());
  }
  if (error || !entry) return { error: sql23(error?.message ?? "Couldn't join the queue.") };
  const matched = await tryMatch(d, { id: entry.id, memberId: me, ranked, format, teamSize, vsSize, stake, pairing });
  revalidatePath(`/d/${dojo}`, "layout");
  const what = `${ranked ? "Ranked" : "Normal"} ${format === "team" ? `${teamSize} vs ${vsSize} team` : "1 vs 1"}${stake ? `, your share ${share} ${d.dojo.currency}` : ""}`;
  return { ok: matched ? `Matched! ${matched} It's on the upcoming list.` : `You're in the queue: ${what}, ${pairing === "random" ? "paired with anyone at random" : "paired by closest Elo"}. You'll be matched as soon as enough people fit.` };
}

async function tryMatch(d: D, q: { id: string; memberId: string; ranked: boolean; format: string; teamSize: number; vsSize: number; stake: number; pairing: "elo" | "random" }): Promise<string | null> {
  const st = standings(d);
  const rating = (id: string) => st.get(id)?.rating ?? d.rules.elo.defaultRating;
  const bal = balances(d);
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "?";
  // Never against yourself: your own other entries are left out.
  const fits = (x: QueueEntry, a: number, b: number) => x.memberId !== q.memberId && x.ranked === q.ranked && x.format === q.format && x.teamSize === a && x.vsSize === b && x.stake === q.stake && (bal.get(x.memberId) ?? 0) >= myShare(q.stake, a, b);
  const same = d.queue.filter((x) => fits(x, q.teamSize, q.vsSize));
  const mirror = q.teamSize === q.vsSize ? same : d.queue.filter((x) => fits(x, q.vsSize, q.teamSize));
  const svc = supabaseService();
  const entryOf = (id: string, l: QueueEntry[]) => l.find((x) => x.memberId === id)!;
  const busy = (a: string, b: string) => d.challenges.some((c) => !c.team && OPEN_CHALLENGE.includes(c.status) && [c.challenger, c.opponent].includes(a) && [c.challenger, c.opponent].includes(b));
  const meS = { id: q.memberId, rating: rating(q.memberId) };
  const seek = (l: QueueEntry[]) => l.map((x) => ({ id: x.memberId, rating: rating(x.memberId) }));
  if (q.format === "individual") {
    const free = seek(same.filter((x) => !busy(q.memberId, x.memberId)));
    const opp = q.pairing === "random" ? randomOpponent(meS, free) : closestOpponent(meS, free);
    if (!opp) return null;
    const { data: c, error } = await svc.from("challenges").insert({ dojo_id: d.dojo.id, challenger_id: q.memberId, opponent_id: opp.id, stake: q.stake, ranked: q.ranked, status: "accepted", responded_at: new Date().toISOString(), message: "Matched by the queue", created_by: d.me!.profileId }).select("id").single();
    if (error) return null;
    await svc.from("match_queue").update({ status: "matched", challenge_id: c.id }).in("id", [q.id, entryOf(opp.id, same).id]);
    await notifyMembers(d.dojo.id, [q.memberId, opp.id], "Match found", `${name(q.memberId)} vs ${name(opp.id)} (${q.ranked ? "Ranked" : "Normal"}). It's on the upcoming list.`, `/d/${d.dojo.slug}/challenges`);
    return `${name(q.memberId)} vs ${name(opp.id)}.`;
  }
  let t: { red: { id: string }[]; white: { id: string }[] } | null;
  if (q.teamSize !== q.vsSize) t = unevenTeams(meS, seek(same), seek(mirror), q.teamSize, q.vsSize, q.pairing);
  else if (q.pairing === "random") t = randomTeams(meS, seek(same), q.teamSize);
  else { const group = teamGroup(meS, seek(same), q.teamSize); t = group && balanceTeams(group); }
  if (!t) return null;
  const red = t.red.map((x) => x.id), white = t.white.map((x) => x.id);
  // Uneven sides fight kachinuki (winner stays on), so one fighter can take on a whole team.
  const team: TeamPlan = { format: red.length === white.length ? "positional" : "kachinuki", daihyosen: true, red: { name: "Aka", players: red }, white: { name: "Shiro", players: white } };
  const ids = [...red, ...white];
  const shares = (side: string[], other: number) => side.length >= other ? side.map(() => q.stake) : unevenShares(q.stake, side.length, other);
  const pool: Record<string, number> = {};
  shares(red, white.length).forEach((v, i) => (pool[red[i]] = v));
  shares(white, red.length).forEach((v, i) => (pool[white[i]] = v));
  const { data: c, error } = await svc.from("challenges").insert({
    dojo_id: d.dojo.id, challenger_id: red[0], opponent_id: white[0], stake: 0, ranked: q.ranked, team, status: "accepted", responded_at: new Date().toISOString(),
    pool, accepts: Object.fromEntries(ids.map((id) => [id, true])), message: "Matched by the queue", created_by: d.me!.profileId,
  }).select("id").single();
  if (error) return null;
  const entryIds = [q.id, ...red.slice(1).map((id) => entryOf(id, same).id), ...white.map((id) => entryOf(id, mirror).id)];
  await svc.from("match_queue").update({ status: "matched", challenge_id: c.id }).in("id", entryIds);
  await notifyMembers(d.dojo.id, ids, "Team match found", `${red.map(name).join(", ")} vs ${white.map(name).join(", ")}. It's on the upcoming list.`, `/d/${d.dojo.slug}/challenges`);
  return `${red.map(name).join(", ")} vs ${white.map(name).join(", ")}.`;
}

export async function leaveQueue(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) throw new Error("Sign in first.");
  await supabaseService().from("match_queue").update({ status: "left" }).eq("id", str(f, "id")).eq("member_id", d.me.memberId).eq("status", "waiting");
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Court admin: put any two players on the upcoming list so members can bet before it starts. */
export async function scheduleBout(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only court admins can schedule a bout." };
  const known = new Set(d.members.filter((m) => isListed(m)).map((m) => m.id));
  if (str(f, "kind") === "team") {
    let plan: TeamPlan;
    try { plan = JSON.parse(str(f, "team")); } catch { return { error: "Couldn't read the teams." }; }
    if (plan.format !== "positional" && plan.format !== "kachinuki") return { error: "Pick a team format." };
    const R = (plan.red?.players ?? []).filter(Boolean), W = (plan.white?.players ?? []).filter(Boolean);
    if (!R.length || !W.length || R.length !== plan.red.players.length || W.length !== plan.white.players.length) return { error: "Fill in every position on both teams." };
    if (R.length > 15 || W.length > 15) return { error: "At most 15 players per team." };
    if ([...R, ...W].some((id) => !known.has(id))) return { error: "Every player must be a member." };
    if (new Set(R).size !== R.length || new Set(W).size !== W.length) return { error: "A player can only appear once in a team." };
    if (R.some((id) => W.includes(id))) return { error: "A player can't be on both teams." };
    const team: TeamPlan = { format: plan.format, daihyosen: Boolean(plan.daihyosen), red: { name: String(plan.red.name || "Aka").slice(0, 60), players: R }, white: { name: String(plan.white.name || "Shiro").slice(0, 60), players: W } };
    const { error } = await supabaseService().from("challenges").insert({
      dojo_id: d.dojo.id, challenger_id: R[0], opponent_id: W[0], stake: 0, status: "accepted", responded_at: new Date().toISOString(), team, ranked: f.get("ranked") === "on",
      message: str(f, "message").slice(0, 280) || "Team match scheduled by a court admin", proposed_for: str(f, "proposed_for") || null, created_by: d.me!.profileId,
    });
    if (error) return { error: sql23(error.message) };
    revalidatePath(`/d/${dojo}`, "layout");
    return { ok: "Team match added. Betting is open." };
  }
  const red = str(f, "red"), white = str(f, "white");
  if (!known.has(red) || !known.has(white) || red === white) return { error: "Pick two different players." };
  if (d.challenges.some((c) => !c.team && ["accepted", "live"].includes(c.status) && [c.challenger, c.opponent].sort().join() === [red, white].sort().join()))
    return { error: "Those two already have a bout on the upcoming list." };
  const stake = Number(str(f, "stake") || 0);
  if (!Number.isInteger(stake) || stake < 0) return { error: "Stake must be a whole number." };
  const bal = balances(d);
  if (stake > 0 && (stake > (bal.get(red) ?? 0) || stake > (bal.get(white) ?? 0))) return { error: `Both players need ${stake} ${d.dojo.currency} for that stake.` };
  const { error } = await supabaseService().from("challenges").insert({
    dojo_id: d.dojo.id, challenger_id: red, opponent_id: white, stake, status: "accepted", responded_at: new Date().toISOString(), ranked: f.get("ranked") === "on",
    message: str(f, "message").slice(0, 280) || "Scheduled by a court admin", proposed_for: str(f, "proposed_for") || null, created_by: d.me!.profileId,
  });
  if (error) return { error: sql23(error.message) };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Bout scheduled. Betting is open." };
}

/** accept | decline (opponent), cancel (challenger, before the bout starts), void (officials). */
export async function respondChallenge(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), action = str(f, "action");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) throw new Error("Not signed in");
  const c = d.challenges.find((x) => x.id === id);
  if (!c) throw new Error("Challenge not found");
  const me = d.me.memberId;
  const official = isRecorder(d.me);
  let status: string;
  if ((action === "accept" || action === "decline") && c.team) {
    // Team challenge: each invited player answers; one decline calls it off.
    if (!me || !challengeFighters(c).includes(me) || c.accepts?.[me] || c.status !== "pending") throw new Error("You can't answer this team match.");
    if (action === "accept") {
      if ((c.pool?.[me] ?? 0) > (balances(d).get(me) ?? 0)) throw new Error(`You need ${c.pool?.[me]} ${d.dojo.currency} for your share.`);
      await acceptTeamSeat(d, c, me);
      revalidatePath(`/d/${dojo}`, "layout");
      return;
    }
    status = "declined";
  } else if (action === "accept" || action === "decline") {
    if (me !== c.opponent || c.status !== "pending") throw new Error("Only the challenged player can answer a pending challenge.");
    if (action === "accept" && c.stake > (balances(d).get(me) ?? 0)) throw new Error(`You need ${c.stake} ${d.dojo.currency} to accept this stake.`);
    status = action === "accept" ? "accepted" : "declined";
  } else if (action === "cancel") {
    if (!(me === c.challenger || official) || !["pending", "accepted"].includes(c.status)) throw new Error("This challenge can't be cancelled now.");
    status = "cancelled";
  } else if (action === "void") {
    if (!official || !OPEN_CHALLENGE.includes(c.status)) throw new Error("Only officials can void an open challenge.");
    status = "void";
  } else if (action === "reopen") {
    // A bout that was started but never committed goes back to upcoming (betting stays closed until then).
    if (!official || c.status !== "live") throw new Error("Only a started bout can be put back.");
    status = "accepted";
  } else throw new Error("Unknown action");
  const svc = supabaseService();
  const { error } = await svc.from("challenges").update({ status, ...(action === "accept" || action === "decline" ? { responded_at: new Date().toISOString() } : {}), ...(action === "reopen" ? { started_at: null } : {}) }).eq("id", id);
  if (error) throw new Error(error.message);
  if (status === "cancelled" || status === "void") { await settleChallengeBets(d.dojo.id, id, "void"); await returnModifiers(d.dojo.id, id, c.modifiers ?? [], d.me!.profileId); }
  const name = (mid: string) => d.members.find((m) => m.id === mid)?.name ?? "—";
  const { data: rows } = await svc.from("members").select("id, profile_id").in("id", [c.challenger, c.opponent]);
  const profileOf = (mid: string) => rows?.find((r) => r.id === mid)?.profile_id;
  if (status === "accepted" && action === "accept") await notify(d.dojo.id, profileOf(c.challenger), `${name(c.opponent)} accepted your challenge`, "It's on the upcoming bouts list. A court admin will start it.", `/d/${dojo}/challenges`);
  if (status === "declined") await notify(d.dojo.id, profileOf(c.challenger), `${name(c.opponent)} declined your challenge`, "", `/d/${dojo}/challenges`);
  if (status === "cancelled" || status === "void") await notify(d.dojo.id, profileOf(status === "void" || me !== c.opponent ? c.opponent : c.challenger), `Challenge ${status === "void" ? "voided" : "cancelled"}`, `${name(c.challenger)} vs ${name(c.opponent)}. Any bets and buffs/nerfs were returned.`, `/d/${dojo}/challenges`);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Court admin: start an accepted challenge in the recorder. Betting closes. */
export async function startChallenge(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) throw new Error("Only court admins can start a bout.");
  const c = d.challenges.find((x) => x.id === id);
  if (!c || !["accepted", "live"].includes(c.status)) throw new Error("This challenge isn't ready to start.");
  // Betting stays open until hajime (Sò, 2026-12-04): the recorder closes it when the clock first starts.
  redirect(`/d/${dojo}/shiai/live?challenge=${id}`);
}

/** The recorder pressed Hajime on a bout from the upcoming list: betting closes (status → live). */
export async function closeBetting(input: { dojo: string; challengeId: string }): Promise<{ error?: string }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only court admins can start a bout." };
  await supabaseService().from("challenges").update({ status: "live", started_at: new Date().toISOString() }).eq("id", input.challengeId).eq("status", "accepted");
  revalidatePath(`/d/${input.dojo}`, "layout");
  return {};
}

/**
 * A live record set up in the recorder (Sò, 2026-12-04): it goes on the upcoming list at once so members who
 * aren't fighting can bet until hajime. Returns the challenge id the recorder carries through to the commit.
 */
export async function openLiveRecord(input: { dojo: string; red: string; white: string; team?: TeamPlan | null; ranked: boolean; stake: number }): Promise<{ error?: string; id?: string }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me)) return { error: "Only designated personnel can log results." };
  const stake = Math.max(0, Math.floor(input.stake || 0));
  const { data, error } = await supabaseService().from("challenges").insert({
    dojo_id: d.dojo.id, challenger_id: input.red, opponent_id: input.white, stake: input.team ? 0 : stake, ranked: input.ranked, team: input.team ?? null,
    status: "accepted", responded_at: new Date().toISOString(), message: "Live record · betting open until hajime", proposed_for: new Date().toISOString().slice(0, 10), created_by: d.me!.profileId,
  }).select("id").single();
  // Before SQL 23 runs the record still works, just without the betting window.
  if (error) return sql23(error.message) === NEED_SQL23 ? {} : { error: error.message };
  revalidatePath(`/d/${input.dojo}`, "layout");
  return { id: data.id };
}

// ───────────── spectator betting ─────────────

export async function placeBet(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const p = d.rules.betting;
  if (!p.enabled) return { error: "Betting is switched off." };
  const me = d.me.memberId;
  const c = d.challenges.find((x) => x.id === str(f, "challenge"));
  if (!c || c.status !== "accepted") return { error: "Betting is closed for this bout." };
  if (challengeFighters(c).includes(me)) return { error: "Fighters can't bet on their own bout." };
  const side = str(f, "side");
  if (side !== "red" && side !== "white" && side !== "draw") return { error: "Pick a side." };
  const amount = Number(str(f, "amount"));
  if (!Number.isInteger(amount) || amount < p.minStake) return { error: `Bet at least ${p.minStake} ${d.dojo.currency}.` };
  const already = d.bets.filter((b) => b.challengeId === c.id && b.memberId === me).reduce((s, b) => s + b.amount, 0);
  if (already + amount > p.maxStake) return { error: `The limit is ${p.maxStake} ${d.dojo.currency} per bout (you have ${already} on it).` };
  if (amount > (balances(d).get(me) ?? 0)) return { error: `You don't have ${amount} ${d.dojo.currency}.` };
  const bank = d.members.find((m) => m.isBank);
  if (!bank) return { error: "The club bank account is missing." };
  const odds = betQuote(d, c)[side];
  const svc = supabaseService();
  const { data: bet, error } = await svc.from("bets").insert({ dojo_id: d.dojo.id, challenge_id: c.id, member_id: me, side, amount, odds }).select("id").single();
  if (error) return { error: error.message };
  const sides = challengeSides(c, (mid) => d.members.find((m) => m.id === mid)?.name ?? "—");
  const pick = side === "draw" ? "a draw" : sides[side];
  const { error: le } = await svc.from("ledger").insert({
    dojo_id: d.dojo.id, from_member: me, to_member: bank.id, amount, kind: "bet", created_by: d.me.profileId,
    memo: `Bet on ${pick} (${sides.red} vs ${sides.white})`,
  });
  if (le) { await svc.from("bets").delete().eq("id", bet.id); return { error: le.message }; }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `Bet placed: ${amount} ${d.dojo.currency} on ${pick}.` };
}

/** House odds for each side and a draw, from the plain Elo estimate (team matches included). */
function betQuote(d: NonNullable<Awaited<ReturnType<typeof loadDojo>>>, c: Challenge) {
  const t = standings(d);
  const s = betChances(challengeForecast(d, c, (id) => t.get(id)?.rating ?? d.rules.elo.defaultRating));
  return { red: quoteOdds(s.red, d.rules.betting), white: quoteOdds(s.white, d.rules.betting), draw: quoteOdds(s.draw, d.rules.betting) };
}

/** Pay out (or refund) every open bet on a challenge. Uses the service key. */
async function settleChallengeBets(dojoId: string, challengeId: string, outcome: Outcome | "void") {
  const svc = supabaseService();
  const { data: open } = await svc.from("bets").select("*").eq("challenge_id", challengeId).eq("status", "open");
  if (!open?.length) return;
  // Board wallets (SQL 19) are bank rows too; the Central Bank is the one without a board.
  const { data: banks } = await svc.from("members").select("*").eq("dojo_id", dojoId).eq("is_bank", true);
  const bank = (banks ?? []).find((b) => !b.wallet_board) ?? null;
  const { data: dj } = await svc.from("dojos").select("rules").eq("id", dojoId).single();
  const winTax = mergeRules(dj?.rules ?? null).betting.winTax;
  const results = settleBets(open.map((b) => ({ id: b.id, member: b.member_id, side: b.side, amount: b.amount, odds: Number(b.odds) })), outcome, winTax);
  const now = new Date().toISOString();
  for (const r of results) {
    // Mark first so a retry can't pay twice.
    const { data: marked } = await svc.from("bets").update({ status: r.status, payout: r.payout, settled_at: now }).eq("id", r.id).eq("status", "open").select("id");
    if (!marked?.length || r.payout <= 0) continue;
    await svc.from("ledger").insert({
      dojo_id: dojoId, from_member: bank?.id ?? null, to_member: r.member, amount: r.payout, kind: "bet",
      memo: r.status === "refunded" ? "Bet refunded" : `Bet won (after ${r.tax} tax on the winnings)`,
    });
  }
}


/* ── SHC transfers, tasks, bogu (Sò, 2026-12-04) ─────────────────────────── */

/** Send SHC to another member. The sender also pays a 3% fee to the house. */
export async function transferShc(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a member first." };
  const me = d.me.memberId;
  // A member, or a board wallet (Sò, 2026-12-04: members can chip in to a board's quest fund).
  const to = d.members.find((m) => m.id === str(f, "to") && isListed(m)) ?? d.boardWallets.find((w) => w.id === str(f, "to"));
  if (!to || to.id === me) return { error: "Pick who to send to." };
  const amount = Math.floor(Number(str(f, "amount").replace(/,/g, "")));
  if (!(amount > 0)) return { error: "Enter a whole amount above 0." };
  const rate = d.rules.shc.transferFee ?? DEFAULT_TRANSFER_FEE;
  const fee = transferFee(amount, rate);
  const have = balances(d).get(me) ?? 0;
  const cur = d.dojo.currency;
  if (amount + fee > have) return { error: `Sending ${fmtNum(amount)} costs ${fmtNum(amount + fee)} ${cur} with the ${Math.round(rate * 100)}% fee; you have ${fmtNum(have)}.` };
  const bank = d.members.find((m) => m.isBank);
  const meName = d.members.find((m) => m.id === me)?.name;
  const note = str(f, "note").slice(0, 120);
  const rows = [
    { dojo_id: d.dojo.id, from_member: me, to_member: to.id, amount, kind: "transfer", memo: note ? `Transfer · ${note}` : "Transfer", created_by: d.me.profileId },
    ...(fee > 0 ? [{ dojo_id: d.dojo.id, from_member: me, to_member: bank?.id ?? null, amount: fee, kind: "transfer", memo: `Transfer fee ${Math.round(rate * 100)}% (to ${to.name})`, created_by: d.me.profileId }] : []),
  ];
  const svc = supabaseService();
  const { error } = await svc.from("ledger").insert(rows);
  if (error) return { error: error.message };
  const { data: prof } = await svc.from("members").select("profile_id").eq("id", to.id).maybeSingle();
  if (prof?.profile_id) await notify(d.dojo.id, prof.profile_id, `${meName} sent you ${fmtNum(amount)} ${cur}`, note || "Transfer", `/d/${dojo}/wallet`);
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `Sent ${fmtNum(amount)} ${cur} to ${to.name} (fee ${fmtNum(fee)}).` };
}

type Dojo = NonNullable<Awaited<ReturnType<typeof loadDojo>>>;

/** Owner/admin: move SHC from the house into a board wallet, or back to the house. */
export async function fundBoardWallet(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!isAdmin(d.me)) return { error: "Only the owner and admins fund board wallets." };
  const w = boardWallet(d, str(f, "board"));
  if (!w) return { error: "Run SQL 19 (board wallets) in Supabase first." };
  const amount = Math.floor(Number(str(f, "amount").replace(/,/g, "")));
  if (!(amount > 0)) return { error: "Enter a whole amount above 0." };
  const back = str(f, "direction") === "back";
  if (back && amount > (balances(d).get(w.id) ?? 0)) return { error: `The ${w.name} only has ${fmtNum(balances(d).get(w.id) ?? 0)} ${d.dojo.currency}.` };
  const bank = d.members.find((m) => m.isBank);
  const note = str(f, "note").slice(0, 120);
  const { error } = await supabaseService().from("ledger").insert({
    dojo_id: d.dojo.id, from_member: back ? w.id : bank?.id ?? null, to_member: back ? bank?.id ?? null : w.id, amount,
    kind: back ? "adjustment" : "grant", memo: `${back ? "Returned to the house" : "Board fund"} · ${w.name}${note ? ` · ${note}` : ""}`, created_by: d.me.profileId,
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${back ? "Returned" : "Added"} ${fmtNum(amount)} ${d.dojo.currency} ${back ? "from" : "to"} the ${w.name}.` };
}

async function questCtx(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) throw new Error("Sign in as a member first.");
  return { dojo, d, me: d.me as NonNullable<Dojo["me"]> & { memberId: string } };
}
async function taskGuard(f: FormData) {
  const ctx = await questCtx(f);
  if (!isLevel3(ctx.me)) throw new Error("Board members (Level 3) and above manage quests.");
  return ctx;
}
const tryState = async (fn: () => Promise<string>): Promise<{ error?: string; ok?: string }> => {
  try { return { ok: await fn() }; } catch (e) { return { error: (e as Error).message }; }
};
/** Can this person manage (edit, take down) this quest? Level 3+, or the member who posted a personal quest. */
const canManageQuest = (d: Dojo, t: { postedAs: string; posterMember: string | null }, me: Parameters<typeof isLevel3>[0] & { memberId: string | null }) =>
  isLevel3(me) || (t.postedAs === "self" && t.posterMember === me.memberId);
const admins = (d: Dojo) => d.members.filter((m) => !m.isBank && (m.role === "owner" || m.role === "admin")).map((m) => m.id);
/**
 * Who approves a quest a board member proposed (Sò, 2026-12-04): for a board quest, that board's Head;
 * for a club quest, any board Head; owner and admins always can. Never the poster.
 */
/** The board wallet that pays a board quest (null for club and personal quests). */
const questWallet = (d: Dojo, postedAs: string) => (["emb", "boa", "bot"].includes(postedAs) ? boardWallet(d, postedAs) : null);

function questFields(f: FormData, d?: Dojo) {
  const title = str(f, "title"), reward = Math.floor(Number(str(f, "reward").replace(/,/g, "")));
  if (!title) throw new Error("Give the quest a title.");
  if (!(reward > 0)) throw new Error("Set a reward above 0.");
  const category = QUEST_TYPES.some((t) => t.key === str(f, "category")) ? str(f, "category") : "chore";
  const sub = str(f, "subtype");
  const subtype = questType(category).subtypes.some((s) => s.key === sub) ? sub : null;
  if (category === "creative" || str(f, "category") === "creative") throw new Error("Creative quests are posted by the owner or an admin in the Creative studio.");
  if (category === "bounty" && !subtype) throw new Error("Pick what the bounty is for: a win against the player, or an ippon on them.");
  // A bounty pays once, to the first fighter who meets it.
  const q: { title: string; description: string | null; reward: number; repeatable: boolean; category: string; subtype: string | null; unit_label?: string | null; max_units?: number | null; for_members?: string[]; event_on?: string | null } =
    { title: title.slice(0, 120), description: str(f, "description").slice(0, 1000) || null, reward, repeatable: category !== "bounty" && category !== "taikai" && f.get("repeatable") === "on", category, subtype };
  // A taikai quest is for the members the board picks (Sò, 2026-12-05), each paid once, with an optional tournament day.
  if (category === "taikai") {
    const ids = [...new Set(f.getAll("for").map(String))].filter((id) => !d || d.members.some((m) => m.id === id && isListed(m)));
    if (!ids.length) throw new Error("Pick the members this tournament quest is for.");
    const on = str(f, "event_on");
    if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new Error("Use a date for the tournament day.");
    q.for_members = ids;
    q.event_on = on || null;
  }
  // A donation quest pays per unit (Sò, 2026-12-04): reward is per unit, with an optional cap on units.
  if (category === "donation") {
    const max = Math.floor(Number(str(f, "max_units").replace(/,/g, "")));
    q.unit_label = str(f, "unit_label").slice(0, 40) || null;
    q.max_units = max > 0 ? max : null;
  }
  return q;
}
const NEED_SQL21 = "Run SQL 21 (donation units) in Supabase first.";
const NEED_SQL27 = "Run SQL 27 (taikai quests) in Supabase first.";
const sqlErr = (m: string) => (/for_members|event_on/.test(m) ? NEED_SQL27 : /unit/.test(m) ? NEED_SQL21 : m);

/** What a taikai quest's board wallet must cover: the reward for every member it's for. */
const questCost = (q: { reward: number; category: string; for_members?: string[]; forMembers?: string[] }) =>
  isTaikai(q) ? q.reward * Math.max(1, (q.for_members ?? q.forMembers ?? []).length) : q.reward;

/**
 * Hand a taikai quest to its members (Sò, 2026-12-05): each one who isn't on it yet (and hasn't been paid for it)
 * gets it as an active quest and a notification. Runs when the quest goes up and when members are added.
 */
async function giveTaikai(d: Dojo, dojo: string, t: { id: string; title: string; reward: number }, memberIds: string[], by: string) {
  const svc = supabaseService();
  const fresh = memberIds.filter((id) => !d.taskClaims.some((c) => c.taskId === t.id && c.memberId === id && ["active", "pending", "approved"].includes(c.status)));
  if (!fresh.length) return 0;
  const { error } = await svc.from("task_claims").insert(fresh.map((id) => ({ dojo_id: d.dojo.id, task_id: t.id, member_id: id, status: "active", assigned_by: by })));
  if (error) throw new Error(error.message);
  await notifyMembers(d.dojo.id, fresh, `Taikai quest: ${t.title}`, `+${fmtNum(t.reward)} ${d.dojo.currency} when it's confirmed.`, `/d/${dojo}/quests`);
  return fresh.length;
}

/**
 * Post a quest (Sò, 2026-12-04).
 *  - "self": any member; the reward is held from their wallet plus a 5% posting fee to the house. One completion. No approval.
 *  - "emb" / "boa" / "bot": Level 3+ for a board they sit on; paid from that board's wallet when each completion is confirmed.
 *  - "club": Level 3+; paid by the house.
 *  Board and club quests proposed by a board member wait for approval (that board's Head, any Head for a club quest,
 *  or owner/admin; never the poster). Owner and admins (Level 2+) post without approval.
 */
export async function createTask(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  return tryState(async () => {
    const { dojo, d, me } = await questCtx(f);
    const q = questFields(f, d);
    const as = (["self", "emb", "boa", "bot", "club"].includes(str(f, "as")) ? str(f, "as") : "self") as PostedAs;
    if (q.category === "taikai" && as === "self") throw new Error("Taikai quests are posted for a board or the club, not as a personal quest.");
    const admin = isAdmin(me);
    const svc = supabaseService();
    const row: Record<string, unknown> = { dojo_id: d.dojo.id, ...q, created_by: me.profileId, posted_as: as, poster_member: me.memberId };
    if (q.category === "bounty") {
      const target = d.members.find((m) => m.id === str(f, "target") && isListed(m));
      if (!target) throw new Error("Pick the player the bounty is on.");
      if (target.id === me.memberId) throw new Error("You can't put a bounty on yourself.");
      row.target_member = target.id;
    }
    let note = "";
    if (as === "self") {
      // A personal donation quest holds the reward for every unit it can pay (Sò, 2026-12-04).
      if (q.category === "donation" && !q.max_units) throw new Error("Set the most units you'll pay for: that much is held from your wallet.");
      const hold = q.reward * (q.max_units ?? 1);
      const fee = postingFee(hold, d.rules.shc.questFee ?? POSTING_FEE);
      const have = balances(d).get(me.memberId) ?? 0;
      if (hold + fee > have) throw new Error(`Posting this costs ${fmtNum(hold + fee)} ${d.dojo.currency} (${fmtNum(hold)} reward held + ${fmtNum(fee)} fee); you have ${fmtNum(have)}.`);
      Object.assign(row, { repeatable: false, escrow: hold, fee, approval: "approved" });
      const { data: task, error } = await svc.from("tasks").insert(row).select("id").single();
      if (error) throw new Error(error.message.includes("posted_as") ? "Run SQL 18 (quest posting) in Supabase first." : sqlErr(error.message));
      const bank = d.members.find((m) => m.isBank);
      const { error: le } = await svc.from("ledger").insert([
        { dojo_id: d.dojo.id, from_member: me.memberId, to_member: bank?.id ?? null, amount: hold, kind: "transfer", memo: `Quest reward held · ${q.title}`, created_by: me.profileId },
        { dojo_id: d.dojo.id, from_member: me.memberId, to_member: bank?.id ?? null, amount: fee, kind: "purchase", memo: `Quest posting fee · ${q.title}`, created_by: me.profileId },
      ]);
      if (le) { await svc.from("tasks").delete().eq("id", task.id); throw new Error(le.message); }
      note = ` ${fmtNum(hold)} ${d.dojo.currency} is held for the reward and the fee was ${fmtNum(fee)}.`;
    } else {
      if (!isLevel3(me)) throw new Error("Only board members (Level 3) and above post board or club quests.");
      if (as !== "club") {
        const seat = d.boards.find((b) => b.memberId === me.memberId && b.board === as);
        if (!seat && !admin) throw new Error(`You don't sit on ${POSTED_AS_LABEL[as]}.`);
        const w = questWallet(d, as);
        if (!w) throw new Error("Run SQL 19 (board wallets) in Supabase first.");
        const have = balances(d).get(w.id) ?? 0;
        const cost = questCost(q);
        if (cost > have) throw new Error(`The ${w.name} has ${fmtNum(have)} ${d.dojo.currency}, not enough for ${cost === q.reward ? `a ${fmtNum(q.reward)} reward` : `${fmtNum(cost)} (${fmtNum(q.reward)} for each of ${q.for_members!.length} members)`}. Ask an admin to fund it, or send ${d.dojo.currency} to it from your wallet.`);
      }
      row.approval = admin ? "approved" : "pending";
      if (!admin) note = as === "club" ? " It goes on the board once a board Head, the owner or an admin approves." : ` It goes on the board once the Head of ${POSTED_AS_LABEL[as]} (or the owner or an admin) approves.`;
      const { data: task, error } = await svc.from("tasks").insert(row).select("id").single();
      if (error) throw new Error(error.message.includes("posted_as") ? "Run SQL 18 (quest posting) in Supabase first." : sqlErr(error.message));
      if (row.approval === "approved" && q.for_members) {
        const n = await giveTaikai(d, dojo, { id: task.id, ...q }, q.for_members, me.profileId);
        note = ` Given to ${n} member${n === 1 ? "" : "s"}.`;
      }
      if (row.approval === "pending") await notifyMembers(d.dojo.id, questApprovers(d, as, me.memberId), `Quest to approve (${POSTED_AS_LABEL[as]})`, `${d.members.find((m) => m.id === me.memberId)?.name}: ${q.title} (+${fmtNum(q.reward)})`, refLink(`/d/${dojo}/quests#approve-${task.id}`, "quest_post", task.id));
    }
    revalidatePath(`/d/${dojo}`, "layout");
    return `Posted “${q.title}”.${note}`;
  });
}

/** Approve or reject a proposed board or club quest (see questApprovers). */
async function decideQuestPost(f: FormData, ok: boolean) {
  const { dojo, d, me } = await questCtx(f);
  const t = d.tasks.find((x) => x.id === str(f, "id") && x.approval === "pending");
  if (!t) throw new Error("That quest was already handled.");
  if (t.posterMember === me.memberId) throw new Error("Someone else approves a quest you proposed.");
  if (!questApprovers(d, t.postedAs, t.posterMember).includes(me.memberId)) throw new Error(t.postedAs === "club" ? "A board Head, the owner or an admin approves club quests." : `Only the Head of ${POSTED_AS_LABEL[t.postedAs as PostedAs] ?? "the board"} (or the owner or an admin) approves this.`);
  const w = questWallet(d, t.postedAs);
  if (ok && w && (balances(d).get(w.id) ?? 0) < questCost(t)) throw new Error(`The ${w.name} can't cover the ${fmtNum(questCost(t))} ${isTaikai(t) ? "in rewards" : "reward"} right now. Fund it first.`);
  const svc = supabaseService();
  await svc.from("tasks").update({ approval: ok ? "approved" : "rejected", active: ok, approved_by: me.profileId }).eq("id", t.id);
  if (ok && isTaikai(t)) await giveTaikai(d, dojo, t, t.forMembers, me.profileId);
  if (t.posterMember) {
    const { data: prof } = await svc.from("members").select("profile_id").eq("id", t.posterMember).maybeSingle();
    await notify(d.dojo.id, prof?.profile_id, ok ? "Quest approved" : "Quest not approved", t.title, `/d/${dojo}/quests`);
  }
  await markRefRead(d, t.id);
  revalidatePath(`/d/${dojo}`, "layout");
}
export async function approveQuestPost(f: FormData) { await decideQuestPost(f, true); }
export async function rejectQuestPost(f: FormData) { await decideQuestPost(f, false); }

/** Change a quest's info. A personal quest's reward is fixed once posted (it's held from the wallet). */
export async function updateTask(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  return tryState(async () => {
    const { dojo, d, me } = await questCtx(f);
    const t = d.tasks.find((x) => x.id === str(f, "id"));
    if (!t) throw new Error("Quest not found.");
    if (!canManageQuest(d, t, me)) throw new Error("You can't edit this quest.");
    const q = questFields(f, d);
    if (t.postedAs === "self") {
      // What's held is fixed: the reward, and for a donation quest the per-unit pay and the unit cap.
      if (perUnit(t) !== perUnit(q)) throw new Error("A personal quest can't switch to or from Donation: withdraw it and post a new one.");
      q.reward = t.reward; q.repeatable = false;
      if (perUnit(t)) q.max_units = t.maxUnits;
    }
    if ((t.category === "bounty") !== (q.category === "bounty")) throw new Error("A bounty stays a bounty: post a new quest instead.");
    if (isTaikai(t) !== isTaikai(q)) throw new Error("A taikai quest stays a taikai quest: post a new quest instead.");
    if (!perUnit(q) && t.unitLabel) Object.assign(q, { unit_label: null, max_units: null });
    const { error } = await svc().from("tasks").update(q).eq("id", t.id);
    if (error) throw new Error(sqlErr(error.message));
    let note = "";
    if (q.for_members) {
      // Members taken off the list drop the quest (free) unless they already reported it; new ones get it.
      const dropped = d.taskClaims.filter((c) => c.taskId === t.id && c.status === "active" && !q.for_members!.includes(c.memberId)).map((c) => c.id);
      if (dropped.length) await svc().from("task_claims").update({ status: "abandoned", decided_at: new Date().toISOString(), penalty: 0 }).in("id", dropped);
      const added = t.active && t.approval === "approved" ? await giveTaikai(d, dojo, t, q.for_members, me.profileId) : 0;
      if (added || dropped.length) note = ` ${[added ? `Given to ${added} more` : "", dropped.length ? `taken from ${dropped.length}` : ""].filter(Boolean).join(", ")}.`;
    }
    revalidatePath(`/d/${dojo}`, "layout");
    return `Saved.${note}`;
  });
}
const svc = () => supabaseService();

/** Give back what's held for a personal quest that won't be completed (the fee is kept). */
async function refundEscrow(d: Dojo, t: { id: string; title: string; escrow: number; posterMember: string | null }, by: string, memo = `Quest withdrawn · ${t.title}`) {
  if (!t.escrow || !t.posterMember) return;
  const bank = d.members.find((m) => m.isBank);
  await svc().from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: t.posterMember, amount: t.escrow, kind: "refund", memo, created_by: by });
  await svc().from("tasks").update({ escrow: 0 }).eq("id", t.id);
}

/** Take a quest off the board (or put it back). Taking down a personal quest nobody is on refunds what was held. */
export async function toggleTask(f: FormData) {
  const { dojo, d, me } = await questCtx(f);
  const t = d.tasks.find((x) => x.id === str(f, "id"));
  if (!t) throw new Error("Quest not found.");
  if (!canManageQuest(d, t, me)) throw new Error("You can't change this quest.");
  if (t.postedAs === "self") {
    if (!t.active) throw new Error("A withdrawn personal quest can't go back up; post a new one.");
    if (d.taskClaims.some((c) => c.taskId === t.id && holdsSlot(c.status))) throw new Error("Someone is on this quest. Wait until they finish or abandon it.");
    await refundEscrow(d, t, me.profileId);
  }
  await svc().from("tasks").update({ active: !t.active }).eq("id", t.id);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Delete a quest nobody has picked yet (refunds a personal quest's held reward). */
export async function deleteTask(f: FormData) {
  const { dojo, d, me } = await questCtx(f);
  const t = d.tasks.find((x) => x.id === str(f, "id"));
  if (!t) throw new Error("Quest not found.");
  if (!canManageQuest(d, t, me)) throw new Error("You can't delete this quest.");
  if (d.taskClaims.some((c) => c.taskId === t.id)) throw new Error("Members have picked this quest, so it can only be removed from the board.");
  await refundEscrow(d, t, me.profileId);
  await svc().from("tasks").delete().eq("id", t.id);
  revalidatePath(`/d/${dojo}`, "layout");
}

const questDone = (d: Dojo, taskId: string, memberId: string) =>
  d.taskClaims.some((c) => c.taskId === taskId && c.memberId === memberId && ["active", "pending", "approved"].includes(c.status));
/** Taikai quests don't take one of the 3 slots (Sò, 2026-12-05). */
const slotsUsed = (d: Dojo, memberId: string) => d.taskClaims.filter((c) => c.memberId === memberId && holdsSlot(c.status) && !isTaikai(d.tasks.find((t) => t.id === c.taskId) ?? { category: "" })).length;

/** Can this member take this quest? Returns a reason when not. */
function pickProblem(d: Dojo, t: { id: string; active: boolean; repeatable: boolean; approval: string; postedAs: string; posterMember: string | null; category: string; forMembers: string[] }, memberId: string, who: string, assigning = false): string | null {
  if (!t.active || t.approval !== "approved") return "That quest is off the board.";
  if (isTaikai(t) && !assigning && !t.forMembers.includes(memberId)) return "This taikai quest is only for the members picked for the tournament.";
  if (t.category === "creative") return "Creative quests take artwork in the Creative studio.";
  if (t.category === "bounty") return "A bounty isn't picked: a recorded bout that meets it claims it for you, and the bounty giver confirms.";
  if (t.postedAs === "self" && t.posterMember === memberId) return "You can't take your own quest.";
  if (t.postedAs === "self" && d.taskClaims.some((c) => c.taskId === t.id && holdsSlot(c.status))) return "Someone is already on this quest.";
  if (d.taskClaims.some((c) => c.taskId === t.id && c.memberId === memberId && holdsSlot(c.status))) return `${who} already on this quest.`;
  if (!t.repeatable && questDone(d, t.id, memberId)) return `${who} already done this quest.`;
  if (!isTaikai(t) && slotsUsed(d, memberId) >= MAX_ACTIVE_QUESTS) return `${who} already on ${MAX_ACTIVE_QUESTS} quests. Finish or abandon one first.`;
  return null;
}

/** A member picks a quest (max 3 at once). */
export async function pickQuest(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a member first." };
  const t = d.tasks.find((x) => x.id === str(f, "task"));
  if (!t) return { error: "Quest not found." };
  const p = pickProblem(d, t, d.me.memberId, "You're");
  if (p) return { error: p.replace("You're already done", "You've already done") };
  const { error } = await supabaseService().from("task_claims").insert({ dojo_id: d.dojo.id, task_id: t.id, member_id: d.me.memberId, status: "active" });
  if (error) return { error: error.message.includes("status") ? "Run SQL 16 (quests) in Supabase first." : error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `Quest taken: ${t.title}. Report it when it's done.` };
}

/** Level 3+: give a quest to a member. */
export async function assignQuest(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  return tryState(async () => {
    const { dojo, d, me } = await taskGuard(f);
    const t = d.tasks.find((x) => x.id === str(f, "task"));
    const m = d.members.find((x) => x.id === str(f, "member") && isListed(x));
    if (!t || !m) throw new Error("Pick a quest and a member.");
    const p = pickProblem(d, t, m.id, `${m.name} is`, true);
    if (p) throw new Error(p.replace(" is already done", " has already done"));
    const svc = supabaseService();
    // Giving a taikai quest to someone adds them to the members it's for.
    if (isTaikai(t) && !t.forMembers.includes(m.id)) {
      const w = questWallet(d, t.postedAs);
      if (w && (balances(d).get(w.id) ?? 0) < t.reward * (t.forMembers.length + 1)) throw new Error(`The ${w.name} can't cover another ${fmtNum(t.reward)} reward. Fund it first.`);
      const { error: fe } = await svc.from("tasks").update({ for_members: [...t.forMembers, m.id] }).eq("id", t.id);
      if (fe) throw new Error(sqlErr(fe.message));
    }
    const { error } = await svc.from("task_claims").insert({ dojo_id: d.dojo.id, task_id: t.id, member_id: m.id, status: "active", assigned_by: me.profileId });
    if (error) throw new Error(error.message);
    const { data: prof } = await svc.from("members").select("profile_id").eq("id", m.id).maybeSingle();
    await notify(d.dojo.id, prof?.profile_id, `New quest: ${t.title}`, `+${fmtNum(t.reward)} ${d.dojo.currency} when it's confirmed.`, `/d/${dojo}/quests`);
    revalidatePath(`/d/${dojo}`, "layout");
    return `${t.title} given to ${m.name}.`;
  });
}

async function myClaim(f: FormData, status: string) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) throw new Error("Sign in as a member first.");
  const c = d.taskClaims.find((x) => x.id === str(f, "id") && x.memberId === d.me!.memberId && x.status === status);
  if (!c) throw new Error("That quest has changed. Refresh the page.");
  const t = d.tasks.find((x) => x.id === c.taskId)!;
  return { dojo, d, me: d.me, c, t };
}

/** The member reports a quest done; Level 3+ confirm it. */
export async function finishQuest(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  return tryState(async () => {
    const { dojo, d, me, c, t } = await myClaim(f, "active");
    if (isChore(t) && !choreWeekOver(c.createdAt)) throw new Error(`This chore's week runs to ${choreWeekLabel(c.createdAt)}. Report it after that.`);
    if (isTaikai(t) && !taikaiOpen(t, clubToday())) throw new Error(`Report this after the tournament on ${t.eventOn}.`);
    const upd: Record<string, unknown> = { status: "pending", note: str(f, "note").slice(0, 300) || null, done_at: new Date().toISOString() };
    if (perUnit(t)) {
      // How many units were donated (Sò, 2026-12-04): one report covers them all.
      const n = Math.floor(Number(str(f, "units")));
      if (!(n > 0)) throw new Error(`How many ${unitName(t)}s did you donate?`);
      if (t.maxUnits && n > t.maxUnits) throw new Error(`This quest pays for up to ${t.maxUnits}.`);
      upd.units = n;
    }
    const { error } = await supabaseService().from("task_claims").update(upd).eq("id", c.id);
    if (error) throw new Error(sqlErr(error.message));
    const board = d.members.filter((m) => !m.isBank && isLevel3({ role: m.role }) && m.id !== me.memberId).map((m) => m.id);
    await notifyMembers(d.dojo.id, board, "Quest to confirm", `${d.members.find((m) => m.id === me.memberId)?.name}: ${t.title}`, refLink(`/d/${dojo}/quests`, "quest_claim", c.id));
    revalidatePath(`/d/${dojo}`, "layout");
    return "Reported. A board member confirms it and the reward lands in your wallet.";
  });
}

/** The member drops a quest. Free 3 times a semester, then 10% of the reward. */
export async function abandonQuest(f: FormData) {
  const { dojo, d, me, c, t } = await myClaim(f, "active");
  // Dropping a taikai quest (can't make the tournament) is free (Sò, 2026-12-05).
  const penalty = t && isTaikai(t) ? 0 : abandonPenalty(t?.reward ?? 0, abandonsThisSemester(d, me.memberId!));
  const svc = supabaseService();
  const { data: upd } = await svc.from("task_claims").update({ status: "abandoned", decided_at: new Date().toISOString(), penalty }).eq("id", c.id).eq("status", "active").select("id");
  if (!upd?.length) throw new Error("That quest has changed. Refresh the page.");
  if (penalty > 0) {
    const bank = d.members.find((m) => m.isBank);
    await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: me.memberId, to_member: bank?.id ?? null, amount: penalty, kind: "adjustment", memo: `Quest abandoned · ${t.title}`, created_by: me.profileId });
  }
  revalidatePath(`/d/${dojo}`, "layout");
}

/**
 * Claim every open bounty this bout meets (Sò, 2026-12-04). The first fighter to meet a bounty gets a claim
 * reported as done, and the bounty comes off the board; the bounty giver confirms it (and pays) like any quest.
 * If the giver rejects the claim, the bounty goes back up. Never fails the bout that triggered it.
 */
async function settleBounties(dojo: string, matchId: string) {
  try {
    const d = await loadDojo(dojo);
    if (!d) return;
    const svc = supabaseService();
    const { data: m } = await svc.from("matches").select("red_id, white_id, red_marks, white_marks, outcome, played_on").eq("id", matchId).maybeSingle();
    if (!m) return;
    const redIppons = countIppons(m.red_marks ?? []), whiteIppons = countIppons(m.white_marks ?? []);
    const bout = { red: m.red_id, white: m.white_id, redIppons, whiteIppons, outcome: (m.outcome as Outcome | null) ?? decideOutcome(redIppons, whiteIppons) };
    const name = (id: string) => d.members.find((x) => x.id === id)?.name ?? "?";
    for (const t of d.tasks.filter((x) => x.category === "bounty" && x.active && x.approval === "approved" && x.target)) {
      const winner = bountyCollector({ target: t.target!, on: t.subtype ?? "win", poster: t.posterMember }, bout);
      if (!winner) continue;
      // Take it off the board first so a second bout can't claim it twice.
      const { data: took } = await svc.from("tasks").update({ active: false }).eq("id", t.id).eq("active", true).select("id");
      if (!took?.length) continue;
      const now = new Date().toISOString();
      const { data: bc } = await svc.from("task_claims").insert({ dojo_id: d.dojo.id, task_id: t.id, member_id: winner, status: "pending", note: `${t.subtype === "ippon" ? "Scored an ippon on" : "Beat"} ${name(t.target!)} in a recorded bout (${m.played_on})`, done_at: now }).select("id").single();
      const giver = t.postedAs === "self" ? (t.posterMember ? [t.posterMember] : []) : t.postedAs === "club" ? admins(d) : [...new Set([...d.boards.filter((x) => x.board === t.postedAs).map((x) => x.memberId), ...admins(d)])];
      await notifyMembers(d.dojo.id, giver.filter((id) => id !== winner), "Bounty to confirm", `${name(winner)}: ${t.title} (+${fmtNum(t.reward)})`, bc ? refLink(`/d/${dojo}/quests`, "quest_claim", bc.id) : `/d/${dojo}/quests`);
    }
  } catch (e) {
    console.error("settleBounties", e);
  }
}

/** Pay a quest: a board quest from that board's wallet, anything else from the house. */
async function payTask(d: Dojo, t: { title: string; postedAs: string }, amount: number, memberId: string, by: string | null, dojo: string, memo = t.title) {
  const svc = supabaseService();
  const bank = d.members.find((m) => m.isBank);
  const w = questWallet(d, t.postedAs);
  const { error } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: w?.id ?? bank?.id ?? null, to_member: memberId, amount, kind: "grant", memo: `Quest · ${memo}`, created_by: by });
  if (error) throw new Error(error.message);
  const { data: prof } = await svc.from("members").select("profile_id").eq("id", memberId).maybeSingle();
  await notify(d.dojo.id, prof?.profile_id, `Quest confirmed: +${fmtNum(amount)} ${d.dojo.currency}`, memo, `/d/${dojo}/wallet`);
}

async function decideTask(f: FormData, approve: boolean) {
  const { dojo, d, me } = await questCtx(f);
  const c = d.taskClaims.find((x) => x.id === str(f, "id") && (x.status === "pending" || x.status === "active"));
  if (!c) throw new Error("That quest was already handled.");
  if (c.memberId === me.memberId) throw new Error("Someone else confirms your own quests.");
  const t = d.tasks.find((x) => x.id === c.taskId);
  if (!t) throw new Error("Quest not found.");
  if (!confirmsQuest(d, t, me)) throw new Error(t.postedAs === "self" ? "The member who posted this quest confirms it." : t.postedAs === "club" ? "The owner or an admin confirms club quests." : `Members of ${POSTED_AS_LABEL[t.postedAs as PostedAs] ?? "the board"}, the owner or an admin confirm this quest.`);
  if (approve && isChore(t) && !choreWeekOver(c.createdAt)) throw new Error(`This chore's week runs to ${choreWeekLabel(c.createdAt)}; confirm it after that.`);
  // A donation quest pays per unit: the confirmer sets how many count (Sò, 2026-12-04), within the quest's cap.
  let units: number | null = null;
  if (approve && perUnit(t)) {
    units = Math.floor(Number(str(f, "units") || c.units || 1));
    if (!(units > 0)) throw new Error("Set how many units to pay for (at least 1).");
    if (t.maxUnits && units > t.maxUnits) throw new Error(`This quest pays for up to ${t.maxUnits}.`);
  }
  const amount = units ? t.reward * units : t.reward;
  const w = approve ? questWallet(d, t.postedAs) : null;
  if (w && (balances(d).get(w.id) ?? 0) < amount) throw new Error(`The ${w.name} has only ${fmtNum(balances(d).get(w.id) ?? 0)} ${d.dojo.currency}; fund it before confirming this ${fmtNum(amount)} quest.`);
  const svc = supabaseService();
  const { data: upd, error: ue } = await svc.from("task_claims").update({ status: approve ? "approved" : "rejected", decided_by: me.profileId, decided_at: new Date().toISOString(), ...(units ? { paid_units: units } : {}) }).eq("id", c.id).eq("status", c.status).select("id");
  if (ue) throw new Error(sqlErr(ue.message));
  if (!upd?.length) throw new Error("That quest was already handled.");
  if (approve) {
    await payTask(d, t, amount, c.memberId, me.profileId, dojo, units ? `${t.title} (${units} × ${unitName(t)})` : t.title);
    // A personal quest pays out once: the held reward is used, so it comes off the board.
    if (t.postedAs === "self" || t.category === "bounty") {
      // Whatever a personal donation quest held beyond the confirmed units goes back to the poster.
      if (t.postedAs === "self" && t.escrow > amount) await refundEscrow(d, { ...t, escrow: t.escrow - amount }, me.profileId, `Quest unused hold · ${t.title}`);
      await svc.from("tasks").update({ active: false, escrow: 0 }).eq("id", t.id);
    }
  }
  else {
    // A rejected bounty claim puts the bounty back on the board.
    if (t.category === "bounty") await svc.from("tasks").update({ active: true }).eq("id", t.id);
    const { data: prof } = await svc.from("members").select("profile_id").eq("id", c.memberId).maybeSingle();
    await notify(d.dojo.id, prof?.profile_id, "Quest not confirmed", t.title, `/d/${dojo}/quests`);
  }
  await markRefRead(d, c.id);
  revalidatePath(`/d/${dojo}`, "layout");
}
export async function approveTaskClaim(f: FormData) { await decideTask(f, true); }
export async function rejectTaskClaim(f: FormData) { await decideTask(f, false); }

/** Who may change bogu status: owner, admin, and the Board of Training. */
const canSetBogu = (w: Parameters<typeof can>[0]) => !!w && (isAdmin(w) || can(w, "grade"));

/** Turn a member's bogu status on or off, and set when they first got it. */
export async function setBogu(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me || !canSetBogu(d.me)) return { error: "Only the owner, admins and the Board of Training change bogu status." };
  const m = d.members.find((x) => x.id === str(f, "member") && !x.isBank);
  if (!m) return { error: "Member not found." };
  const on = f.get("bogu") === "on";
  const since = str(f, "since");
  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return { error: "Use a date for “bogu since”." };
  // Shiaisha and non-shiaisha levels follow bogu status; board, admin and owner keep their level.
  const role = m.role === "shiaisha" && !on ? "non_shiaisha" : m.role === "non_shiaisha" && on ? "shiaisha" : m.role;
  const patch: Record<string, unknown> = { bogu: on, role };
  patch.bogu_since = since || (on ? m.boguSince ?? clubToday() : m.boguSince ?? null);
  const { error } = await supabaseService().from("members").update(patch).eq("id", m.id);
  if (error) return { error: error.message.includes("bogu_since") ? "Run SQL 15 (tasks and bogu) in Supabase first." : error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `${m.name}: ${on ? "bogu" : "no bogu"}${patch.bogu_since ? ` since ${patch.bogu_since}` : ""}.` };
}

/** Rent bogu for the current semester (100 SHC the first semester after getting bogu, 300 the second). */
export async function rentBogu(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a member first." };
  const me = d.members.find((m) => m.id === d.me!.memberId)!;
  const q = boguRentQuote({ bogu: !!me.bogu, boguSince: me.boguSince ?? null, today: clubToday(), semesters: d.rules.semesters ?? [], fees: d.rules.shc.boguRent, rented: rentedPeriods(d, me.id) });
  if (!q.ok) return { error: q.reason };
  const have = balances(d).get(me.id) ?? 0;
  if (q.fee > have) return { error: `Rental is ${fmtNum(q.fee)} ${d.dojo.currency}; you have ${fmtNum(have)}.` };
  const svc = supabaseService();
  const { error: ready } = await svc.from("inventory_moves").select("id").limit(1);
  if (ready) return { error: "The market is being upgraded. Try again soon." };
  // The club has few sets (Sò, 2026-12-04): a rental is a request the EMB confirms. The fee is held now and
  // refunded if the EMB can't give a set.
  const bank = d.members.find((m) => m.isBank);
  const name = `Bogu rental · ${q.periodName}`;
  const { data: order, error: oe } = await svc.from("orders").insert({ dojo_id: d.dojo.id, member_id: me.id, lines: [{ name, qty: 1, price: q.fee, category: "bogu_rent" }], total: q.fee, note: `bogu_rent:${q.period}`, status: "pending" }).select("id").single();
  if (oe) return { error: oe.message };
  if (q.fee > 0) {
    const { error } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: me.id, to_member: bank?.id ?? null, amount: q.fee, kind: "purchase", order_id: order.id, memo: `${name} (held until the EMB confirms)`, created_by: d.me.profileId });
    if (error) { await svc.from("orders").delete().eq("id", order.id); return { error: error.message }; }
  }
  await notifyMembers(d.dojo.id, orderDeciders(d, { note: `bogu_rent:${q.period}` }).filter((id) => id !== me.id), `Bogu rental to confirm: ${me.name}`, `${q.periodName}, ${fmtNum(q.fee)} ${d.dojo.currency} held. Confirm if a club set is free.`, refLink(`/d/${dojo}/admin#orders`, "order", order.id));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `Bogu rental requested for ${q.periodName}. ${fmtNum(q.fee)} ${d.dojo.currency} is held; the EMB confirms when a set is free, or you get it back.` };
}


/** A member uploads their plate photo (image, 3 MB max) to the public avatars bucket. */
export async function uploadAvatar(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a member first." };
  const svc = supabaseService();
  if (f.get("remove") === "1") {
    await svc.from("members").update({ avatar_path: null }).eq("id", d.me.memberId);
    revalidatePath(`/d/${dojo}`, "layout");
    return { ok: "Photo removed." };
  }
  const file = f.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Pick a photo." };
  if (file.size > 3 * 1024 * 1024) return { error: "Photo must be 3 MB or smaller." };
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return { error: "Use a JPG, PNG, WebP or GIF." };
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${d.dojo.id}/${d.me.memberId}-${Date.now()}.${ext}`;
  const { error } = await svc.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { error: error.message.includes("not found") ? "Run SQL 17 (guild plates) in Supabase first." : error.message };
  const { error: me } = await svc.from("members").update({ avatar_path: path }).eq("id", d.me.memberId);
  if (me) return { error: me.message.includes("avatar_path") ? "Run SQL 17 (guild plates) in Supabase first." : me.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Photo saved." };
}

// ───────────── achievement decrees and first-time unlock rewards (Sò, 2026-12-04) ─────────────

export type Decree = { id: string; name: string; group: string; medal: 1 | 2 | 3; reward: number; feat: string; member: string; currency: string; message: string };

/**
 * Records the signed-in member's newly earned medals (SQL 25), pays each first-time unlock reward from the
 * Central Bank, and returns the decrees not yet shown. The unique row per member, achievement and medal means a
 * reward is paid once even if two tabs check at the same time. Returns nothing until SQL 25 is run.
 */
export async function claimAchievements(dojo: string): Promise<Decree[]> {
  try {
    const d = await loadDojo(dojo);
    if (!d || d.mode !== "live" || !d.me?.memberId) return [];
    const memberId = d.me.memberId;
    const st = standings(d).get(memberId);
    const member = d.members.find((m) => m.id === memberId);
    if (!st || !member || !isListed(member)) return [];
    const svc = supabaseService();
    const { data: had, error } = await svc.from("achievement_unlocks").select("achievement, medal").eq("member_id", memberId);
    if (error) return [];
    const earned = achievementsFor(d, st);
    const rows = newUnlocks(earned, new Set((had ?? []).map((r) => `${r.achievement}:${r.medal}`)), !had?.length);
    if (rows.length) {
      const { data: added } = await svc.from("achievement_unlocks")
        .upsert(rows.map((r) => ({ dojo_id: d.dojo.id, member_id: memberId, ...r, seen_at: r.baseline ? new Date().toISOString() : null })), { onConflict: "member_id,achievement,medal", ignoreDuplicates: true })
        .select("achievement, medal, reward");
      const bank = d.members.find((m) => m.isBank);
      const pay = (added ?? []).filter((r) => r.reward > 0);
      if (pay.length) await svc.from("ledger").insert(pay.map((r) => ({
        dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: memberId, amount: r.reward, kind: "grant", created_by: d.me!.profileId,
        memo: `Achievement unlocked · ${earned.find((a) => a.def.key === r.achievement)?.def.name ?? r.achievement} (${MEDALS[r.medal - 1]})`,
      })));
      if (pay.length) revalidatePath(`/d/${dojo}`, "layout");
    }
    const { data: unseen } = await svc.from("achievement_unlocks").select("id, achievement, medal, reward").eq("member_id", memberId).is("seen_at", null).eq("baseline", false).order("created_at").limit(10);
    return (unseen ?? []).flatMap((r) => {
      const a = earned.find((x) => x.def.key === r.achievement);
      if (!a) return [];
      const lvl = a.def.levels[r.medal - 1];
      const feat = needText(a.metric, lvl, d.rules.tiers), medal = r.medal as 1 | 2 | 3;
      const message = decreeMessage(a.def, medal, { member: member.name, name: a.def.name, medal: ["Bronze", "Silver", "Gold"][medal - 1], feat, group: a.def.group, reward: fmtNum(r.reward), currency: d.dojo.currency }, d.rules.decreeMessage);
      return [{ id: r.id, name: a.def.name, group: a.def.group, medal, reward: r.reward, feat, member: member.name, currency: d.dojo.currency, message }];
    });
  } catch (e) {
    console.error("claimAchievements", e);
    return [];
  }
}

/** The member closed a decree: don't show it again. */
export async function dismissDecree(dojo: string, id: string): Promise<void> {
  const d = await loadDojo(dojo);
  if (!d?.me?.memberId || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await supabaseService().from("achievement_unlocks").update({ seen_at: new Date().toISOString() }).eq("id", id).eq("member_id", d.me.memberId);
}
