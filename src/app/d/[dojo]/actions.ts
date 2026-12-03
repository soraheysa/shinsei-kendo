"use server";
/**
 * All writes go through these server actions. Row Level Security in Postgres
 * is the real guard; these add business validation and SHC settlement.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { balances, isAdmin, isCoach, isEmb, isRecorder, lastActive, loadDojo } from "@/lib/data";
import { marksFromState, reduceLive, timeUpResult, type LiveEvent } from "@/lib/engine/live";
import { MODIFIERS, type AppliedModifier } from "@/lib/engine/modifiers";
import { DAIHYOSEN, teamBoutRules, teamStatus, type TeamBoutResult, type TeamFormat, type TeamPlan } from "@/lib/engine/team";
import { countIppons, decideOutcome } from "@/lib/engine/ippon";
import type { Outcome } from "@/lib/engine/types";
import { buyBackLevel, decayOwed } from "@/lib/engine/shc";
import { slugify } from "@/lib/engine/legacyImport";
import { OPEN_STATUSES, feeFor, isMemberType, isRmitEmail, makeReferralCode, nextMembershipNo, normaliseCode, referralCredits, statusAfterApply } from "@/lib/engine/registration";
import { replay } from "@/lib/engine/replay";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}

export async function recordMatch(_: unknown, f: FormData): Promise<{ error?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me?.role)) return { error: "Only designated personnel can log results." };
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
  const sb = await supabaseServer();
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
  revalidatePath(`/d/${dojo}/shiai`);
  redirect(`/d/${dojo}/shiai`);
}

/** Commit a bout from the live recorder. The server re-derives the score from
 *  the event log rather than trusting the client's view. */
export async function commitLiveMatch(input: {
  dojo: string; red: string; white: string; bet: number; regulationSec: number; playedOn: string;
  events: LiveEvent[]; endedAt: number;
  modifiers?: AppliedModifier[]; teamMatchId?: string | null; teamPosition?: string | null;
}): Promise<{ error?: string; outcome?: Outcome; ippons?: Record<"red" | "white", number> }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me?.role)) return { error: "Only designated personnel can log results." };
  if (!input.red || !input.white || input.red === input.white) return { error: "Pick two different players." };
  const known = new Set(d.members.map((m) => m.id));
  if (!known.has(input.red) || !known.has(input.white)) return { error: "Both players must be members of this dojo." };
  const modifiers = cleanModifiers(input.modifiers);
  if (modifiers === null) return { error: "Unknown buff or nerf." };
  const bet = Math.max(0, Math.floor(Number(input.bet) || 0));
  const bal = balances(d);
  if (bet > 0 && (bet > (bal.get(input.red) ?? 0) || bet > (bal.get(input.white) ?? 0)))
    return { error: `Both players need at least ${bet} ${d.dojo.currency} to stake it.` };
  const sb = await supabaseServer();
  let teamMatchId: string | null = null;
  if (input.teamMatchId) {
    const { data: tm } = await sb.from("team_matches").select("id, status, dojo_id").eq("id", input.teamMatchId).maybeSingle();
    if (!tm || tm.dojo_id !== d.dojo.id || tm.status !== "in_progress") return { error: "That team match is not open." };
    teamMatchId = tm.id;
  }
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
    modifiers, outcome, team_match_id: teamMatchId, team_position: teamMatchId ? (input.teamPosition ?? null) : null,
    events: input.events, status: "confirmed", recorded_by: d.me!.profileId, confirmed_by: d.me!.profileId, confirmed_at: new Date().toISOString(),
  }).select("id").single();
  if (error) return { error: error.message };
  await settleShc(input.dojo, inserted.id);
  revalidatePath(`/d/${input.dojo}`, "layout");
  const ippons = { red: st.ippons.filter((i) => i.side === "red").length, white: st.ippons.filter((i) => i.side === "white").length };
  return { outcome, ippons };
}

/** Keep only known modifiers, one of each per side. null = something unknown. */
function cleanModifiers(list: AppliedModifier[] | undefined): AppliedModifier[] | null {
  if (!list) return [];
  if (!Array.isArray(list) || list.length > 20) return null;
  const seen = new Set<string>();
  const out: AppliedModifier[] = [];
  for (const m of list) {
    if (!m || !MODIFIERS.some((x) => x.key === m.key) || (m.by !== "red" && m.by !== "white")) return null;
    const k = `${m.by}:${m.key}`;
    if (!seen.has(k)) { seen.add(k); out.push({ key: m.key, by: m.by }); }
  }
  return out;
}

/** Open a team match (X vs Y). Its bouts are committed one by one with its id. */
export async function createTeamMatch(input: {
  dojo: string; format: TeamFormat; redName: string; whiteName: string; red: string[]; white: string[];
  daihyosen: boolean; regulationSec: number; playedOn: string;
}): Promise<{ error?: string; id?: string }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me?.role)) return { error: "Only designated personnel can log results." };
  if (input.format !== "positional" && input.format !== "kachinuki") return { error: "Pick a team format." };
  const known = new Set(d.members.filter((m) => !m.isBank).map((m) => m.id));
  const red = (input.red ?? []).filter(Boolean), white = (input.white ?? []).filter(Boolean);
  if (!red.length || !white.length) return { error: "Each team needs at least one player." };
  if (red.length > 15 || white.length > 15) return { error: "At most 15 players per team." };
  if ([...red, ...white].some((id) => !known.has(id))) return { error: "Every player must be a member of this dojo." };
  if (new Set(red).size !== red.length || new Set(white).size !== white.length) return { error: "A player can only appear once in a team." };
  if (red.some((id) => white.includes(id))) return { error: "A player can't be on both teams." };
  const sb = await supabaseServer();
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { data, error } = await sb.from("team_matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null, played_on: input.playedOn, format: input.format,
    red_name: input.redName.trim().slice(0, 60) || "Aka", white_name: input.whiteName.trim().slice(0, 60) || "Shiro",
    red_lineup: red, white_lineup: white, daihyosen: Boolean(input.daihyosen), regulation_sec: input.regulationSec,
    recorded_by: d.me!.profileId,
  }).select("id").single();
  if (error) return { error: error.message };
  return { id: data.id };
}

/** Close a team match. The server recomputes the team result from the saved bouts. */
export async function finishTeamMatch(input: { dojo: string; id: string; abandon?: boolean }): Promise<{ error?: string; winner?: Outcome | null }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me?.role)) return { error: "Only designated personnel can log results." };
  const sb = await supabaseServer();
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
        modifiers: m.modifiers ?? [], outcome: m.outcome ?? null, regulationSec: m.regulation_sec ?? null,
      }];
  const table = replay(players, matches, d.rules);
  const line = table.get(m.red_id)?.history.find((h) => h.matchId === matchId);
  const delta = line?.shcDelta ?? 0;
  if (delta !== 0) {
    const [from, to] = delta > 0 ? [m.white_id, m.red_id] : [m.red_id, m.white_id];
    await svc.from("ledger").insert({ dojo_id: m.dojo_id, from_member: from, to_member: to, amount: Math.abs(delta), kind: "match", match_id: matchId, memo: "Shiai stake settlement" });
  }
  await svc.from("matches").update({ shc_settled: true }).eq("id", matchId);
}

export async function voidMatch(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const sb = await supabaseServer();
  const { error } = await sb.from("matches").update({ status: "void" }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}/shiai`);
}

export async function placeOrder(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const cart = JSON.parse(str(f, "cart") || "{}") as Record<string, number>;
  const lines = Object.entries(cart)
    .filter(([, q]) => q > 0)
    .map(([itemId, qty]) => {
      const it = d.shop.find((s) => s.id === itemId);
      return it && it.price != null ? { item_id: it.id, name: it.name, qty, price: it.price } : null;
    });
  if (!lines.length || lines.some((l) => !l)) return { error: "Your cart is empty or has an item without a price." };
  const total = lines.reduce((s, l) => s + l!.qty * l!.price, 0);
  const have = balances(d).get(d.me.memberId) ?? 0;
  if (total > have) return { error: `That costs ${total} ${d.dojo.currency}; you have ${have}.` };
  const sb = await supabaseServer();
  const { error } = await sb.from("orders").insert({
    dojo_id: d.dojo.id, member_id: d.me.memberId, target_member_id: str(f, "target") || null,
    lines, total, note: str(f, "note") || null, status: "pending",
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}/shop`);
  return { ok: true };
}

export async function decideOrder(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me) throw new Error("Not signed in");
  const sb = await supabaseServer();
  const order = d.orders.find((o) => o.id === id);
  if (!order || order.status !== "pending") throw new Error("Order is not pending");
  if (decision === "approve") {
    const bank = d.members.find((m) => m.isBank);
    const have = balances(d).get(order.memberId) ?? 0;
    if (order.total > have) throw new Error("Member no longer has enough credit");
    if (order.total > 0) {
      const { error } = await sb.from("ledger").insert({ dojo_id: d.dojo.id, from_member: order.memberId, to_member: bank?.id ?? null, amount: order.total, kind: "purchase", order_id: order.id, memo: order.lines.map((l) => `${l.qty}× ${l.name}`).join(", "), created_by: d.me.profileId });
      if (error) throw new Error(error.message);
    }
  }
  await sb.from("orders").update({ status: decision === "approve" ? "approved" : "rejected", decided_by: d.me.profileId, decided_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function grantShc(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me) throw new Error("Not signed in");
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
  if (!d?.me || !isCoach(d.me.role)) throw new Error("Coaches only");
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
  if (!d?.me || !(isCoach(d.me.role) || d.me.memberId === member)) throw new Error("Not allowed");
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
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
  const amount = Number(str(f, "amount")) || d.rules.shc.semesterIncome;
  const label = str(f, "label") || "Semester income";
  const bank = d.members.find((m) => m.isBank);
  const rows = d.members.filter((m) => !m.isBank).map((m) => ({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: m.id, amount, kind: "income", memo: label, created_by: d.me!.profileId }));
  const sb = await supabaseServer();
  const { error } = await sb.from("ledger").insert(rows);
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

/** Post inactivity decay owed by every member (returns to the Central Bank). */
export async function runDecay(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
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
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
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
async function notifyEmb(dojoId: string, title: string, body: string, link: string) {
  const svc = supabaseService();
  const { data: board } = await svc.from("members").select("profile_id").eq("dojo_id", dojoId).in("role", ["owner", "admin", "emb"]).not("profile_id", "is", null);
  const rows = (board ?? []).map((b) => ({ dojo_id: dojoId, profile_id: b.profile_id, title, body, link }));
  if (rows.length) await svc.from("notifications").insert(rows);
}

async function notify(dojoId: string, profileId: string | null | undefined, title: string, body: string, link: string) {
  if (!profileId) return;
  await supabaseService().from("notifications").insert({ dojo_id: dojoId, profile_id: profileId, title, body, link });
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
  const fee = feeFor(reg, memberType);
  const status = statusAfterApply(fee, null);
  const { error } = await svc.from("registrations").insert({
    dojo_id: d.dojo.id, profile_id: d.me.profileId, member_type: memberType, email: d.me.email,
    rmit_email: rmitEmail, display_name: displayName, full_name: fullName,
    referral_code_used: code || null, referred_by: referredBy, fee_due: fee, consent: true, status,
  });
  if (error) return { error: error.message.includes("registrations_one_open") ? "You already have a registration in progress." : error.message };
  if (status === "payment_submitted")
    await notifyEmb(d.dojo.id, "New registration to confirm", `${displayName} (${reg.memberTypes.find((t) => t.key === memberType)?.label}).`, `/d/${dojo}/admin#applications`);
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
  await notifyEmb(d.dojo.id, "Membership fee to confirm", `${mine.displayName} paid, ref ${ref}.`, `/d/${dojo}/admin#applications`);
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
export async function decideRegistration(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me || !isEmb(d.me.role)) throw new Error("EMB team only");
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
      dojo_id: d.dojo.id, profile_id: r.profileId, invite_email: r.email, slug, display_name: display, role: "member",
      registration_id: r.id,
      member_type: r.memberType, membership_no: membershipNo, referral_code: referralCode, referred_by: r.referredBy,
    }).select("id").single();
    if (error) throw new Error(error.message);
    const { data: season } = await svc.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
    if (season) await svc.from("season_entries").insert({ season_id: season.id, member_id: member.id, start_rating: null });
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
    await notify(d.dojo.id, r.profileId, "Welcome to the dojo!", `You're member #${membershipNo}. Your invitation code is ${referralCode}. Finish your profile when you have a minute.`, `/d/${dojo}/me`);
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
    await notify(d.dojo.id, r.profileId, "Your application was not approved", note ?? "Talk to a board member for details.", link);
  }
  revalidatePath(`/d/${dojo}`, "layout");
}

/** A member edits their own profile: public fields on members, private ones in member_details. */
export async function updateMyProfile(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Only registered members can edit a profile." };
  const memberId = d.me.memberId;
  const t = (k: string) => str(f, k) || null;
  const n = (k: string) => (str(f, k) === "" ? null : Number(str(f, k)));
  const displayName = str(f, "display_name");
  if (!displayName) return { error: "Display name can't be empty." };
  const dan = n("dan");
  if (dan != null && (!Number.isInteger(dan) || dan < 0 || dan > 8)) return { error: "Grade must be 0–8 dan." };
  // members is board-managed under RLS; the service key writes only these columns of the caller's own row.
  const { error: me } = await supabaseService().from("members").update({
    display_name: displayName, dan, style: t("style"), kendo_since: str(f, "kendo_since") ? `${str(f, "kendo_since")}-01` : null,
  }).eq("id", memberId).eq("dojo_id", d.dojo.id);
  if (me) return { error: me.message };
  const sb = await supabaseServer();
  const { error: de } = await sb.from("member_details").upsert({
    member_id: memberId, dojo_id: d.dojo.id, full_name: t("full_name"), phone: t("phone"), date_of_birth: t("date_of_birth"),
    student_id: t("student_id"), previous_dojo: t("previous_dojo"), emergency_name: t("emergency_name"),
    emergency_phone: t("emergency_phone"), medical_notes: t("medical_notes"), updated_at: new Date().toISOString(),
  });
  if (de) return { error: de.message };
  const metrics: Record<string, number> = {};
  for (const k of ["height_cm", "weight_kg"]) { const v = n(k); if (v != null && v > 0) metrics[k] = v; }
  const latest = [...d.bodyMetrics].filter((b) => b.memberId === memberId).pop()?.metrics ?? {};
  if (Object.entries(metrics).some(([k, v]) => latest[k] !== v)) {
    const { error: be } = await sb.from("body_metrics").insert({ dojo_id: d.dojo.id, member_id: memberId, metrics, created_by: d.me.profileId });
    if (be) return { error: be.message };
  }
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: true };
}

export async function markNotificationsRead(f: FormData) {
  const dojo = str(f, "dojo");
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return;
  await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("profile_id", auth.user.id).is("read_at", null);
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function setMemberRole(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
  const role = str(f, "role");
  if (role === "owner" && d.me.role !== "owner") throw new Error("Only the owner can make owners");
  const sb = await supabaseServer();
  const { error } = await sb.from("members").update({ role }).eq("id", str(f, "member"));
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function addMember(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
  const name = str(f, "name");
  let slug = slugify(name) || "member";
  if (d.members.some((m) => m.slug === slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const sb = await supabaseServer();
  const { error } = await sb.from("members").insert({ dojo_id: d.dojo.id, slug, display_name: name, invite_email: str(f, "email") || null, role: "member" });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}
