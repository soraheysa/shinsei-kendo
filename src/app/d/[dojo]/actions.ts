"use server";
/**
 * All writes go through these server actions. Row Level Security in Postgres
 * is the real guard; these add business validation and SHC settlement.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { balances, isAdmin, isCoach, isRecorder, lastActive, loadDojo } from "@/lib/data";
import { marksFromState, reduceLive, type LiveEvent } from "@/lib/engine/live";
import { buyBackLevel, decayOwed } from "@/lib/engine/shc";
import { slugify } from "@/lib/engine/legacyImport";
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
export async function commitLiveMatch(input: { dojo: string; red: string; white: string; bet: number; regulationSec: number; playedOn: string; events: LiveEvent[]; endedAt: number }): Promise<{ error?: string }> {
  const d = await loadDojo(input.dojo);
  if (!d || d.mode !== "live" || !isRecorder(d.me?.role)) return { error: "Only designated personnel can log results." };
  if (!input.red || !input.white || input.red === input.white) return { error: "Pick two different players." };
  const bet = Math.max(0, Math.floor(Number(input.bet) || 0));
  const bal = balances(d);
  if (bet > 0 && (bet > (bal.get(input.red) ?? 0) || bet > (bal.get(input.white) ?? 0)))
    return { error: `Both players need at least ${bet} ${d.dojo.currency} to stake it.` };
  const st = reduceLive(input.events, input.endedAt);
  const marks = marksFromState(st);
  const sb = await supabaseServer();
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { data: inserted, error } = await sb.from("matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null, played_on: input.playedOn, seq: Date.now() % 2_000_000_000,
    red_id: input.red, white_id: input.white,
    red_marks: marks.red, white_marks: marks.white,
    red_hansoku: st.hansoku.filter((h) => h.side === "red").length,
    white_hansoku: st.hansoku.filter((h) => h.side === "white").length,
    duration_sec: Math.round(st.elapsedMs / 1000), encho: st.encho, regulation_sec: input.regulationSec, bet,
    events: input.events, status: "confirmed", recorded_by: d.me!.profileId, confirmed_by: d.me!.profileId, confirmed_at: new Date().toISOString(),
  }).select("id").single();
  if (error) return { error: error.message };
  await settleShc(input.dojo, inserted.id);
  revalidatePath(`/d/${input.dojo}`, "layout");
  return {};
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
    : [...d.matches, { id: m.id, playedOn: m.played_on, seq: m.seq, red: m.red_id, white: m.white_id, redMarks: m.red_marks, whiteMarks: m.white_marks, durationSec: m.duration_sec, encho: m.encho, bet: m.bet }];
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

export async function applyToJoin(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Please sign in first." };
  if (d.me.memberId) return { error: "You are already a member." };
  if (f.get("consent_data") !== "on" || f.get("consent_safety") !== "on") return { error: "Please tick both consent boxes." };
  const n = (k: string) => (str(f, k) === "" ? null : Number(str(f, k)));
  const t = (k: string) => str(f, k) || null;
  // Verification: the email is already proven by the sign-in link / Google.
  const email = (d.me.email ?? "").toLowerCase();
  const reg = d.rules.registration;
  const studentEmail = reg.studentDomains.some((dom) => email.endsWith("@" + dom.toLowerCase()));
  if (reg.requireStudentEmail && !studentEmail) return { error: `Please sign in with your student email (${reg.studentDomains.map((x) => "@" + x).join(", ")}).` };
  let inviteCodeOk: boolean | null = null;
  const code = str(f, "invite_code").toUpperCase();
  if (code || reg.requireInviteCode) {
    inviteCodeOk = false;
    if (code) {
      // Codes are admin-only data, so the check runs with the service key.
      const svc = supabaseService();
      const today = new Date().toISOString().slice(0, 10);
      const { data: hit } = await svc.from("invite_codes").select("id, expires_on").eq("dojo_id", d.dojo.id).eq("active", true).eq("code", code).maybeSingle();
      inviteCodeOk = Boolean(hit && (!hit.expires_on || hit.expires_on >= today));
    }
    if (reg.requireInviteCode && !inviteCodeOk) return { error: "That invite code is not valid. Ask a board member for this semester's code." };
  }
  const sb = await supabaseServer();
  const { error } = await sb.from("registrations").insert({
    dojo_id: d.dojo.id, profile_id: d.me.profileId,
    full_name: str(f, "full_name"), preferred_name: t("preferred_name"), email: d.me.email ?? str(f, "email"),
    phone: t("phone"), date_of_birth: t("date_of_birth"), student_id: t("student_id"),
    kendo_since: str(f, "kendo_since") ? `${str(f, "kendo_since")}-01` : null, dan: n("dan"), previous_dojo: t("previous_dojo"), style: t("style"),
    height_cm: n("height_cm"), weight_kg: n("weight_kg"),
    emergency_name: t("emergency_name"), emergency_phone: t("emergency_phone"), medical_notes: t("medical_notes"), how_heard: t("how_heard"),
    consent_data: true, consent_safety: true, status: "pending",
    student_email: studentEmail, invite_code_ok: inviteCodeOk,
  });
  if (error) return { error: error.message.includes("registrations_one_open") ? "Your application is already waiting for review." : error.message };
  revalidatePath(`/d/${dojo}/join`);
  return { ok: true };
}

export async function decideRegistration(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
  const r = d.registrations.find((x) => x.id === id);
  if (!r || r.status !== "pending") throw new Error("Application is not pending");
  const sb = await supabaseServer();
  if (decision === "approve") {
    const display = r.preferredName || r.fullName;
    let slug = slugify(display) || "member";
    if (d.members.some((m) => m.slug === slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: member, error } = await sb.from("members").insert({
      dojo_id: d.dojo.id, profile_id: r.profileId, invite_email: r.email, slug, display_name: display, role: "member",
      dan: r.dan, kendo_since: r.kendoSince, style: r.style, registration_id: r.id,
    }).select("id").single();
    if (error) throw new Error(error.message);
    const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
    if (season) await sb.from("season_entries").insert({ season_id: season.id, member_id: member.id, start_rating: null });
    const metrics: Record<string, number> = {};
    if (r.heightCm != null) metrics.height_cm = Number(r.heightCm);
    if (r.weightKg != null) metrics.weight_kg = Number(r.weightKg);
    if (Object.keys(metrics).length) await sb.from("body_metrics").insert({ dojo_id: d.dojo.id, member_id: member.id, metrics, created_by: d.me.profileId });
    const welcome = Number(str(f, "welcome") || 0);
    if (welcome > 0) {
      const bank = d.members.find((m) => m.isBank);
      await sb.from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: member.id, amount: welcome, kind: "income", memo: "Welcome credit", created_by: d.me.profileId });
    }
    await sb.from("registrations").update({ status: "approved", member_id: member.id, decided_by: d.me.profileId, decided_at: new Date().toISOString(), admin_note: str(f, "note") || null }).eq("id", id);
  } else {
    await sb.from("registrations").update({ status: "rejected", decided_by: d.me.profileId, decided_at: new Date().toISOString(), admin_note: str(f, "note") || null }).eq("id", id);
  }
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

export async function saveInviteCode(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || !isAdmin(d.me.role)) throw new Error("Admins only");
  const sb = await supabaseServer();
  const { error } = await sb.from("invite_codes").insert({ dojo_id: d.dojo.id, code: str(f, "code").toUpperCase(), label: str(f, "label") || null, expires_on: str(f, "expires") || null });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}/admin`);
}
