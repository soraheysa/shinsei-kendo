"use server";
/**
 * Special training (Sò, 2026-12-08; SQL 28). Permissions are checked here, then rows are written with the
 * service key (the tables are read-only to members under RLS).
 */
import { revalidatePath } from "next/cache";
import { notify } from "@/lib/push";
import { balances, can, loadDojo, type DojoData } from "@/lib/data";
import { clubToday } from "@/lib/engine/semester";
import { checkInWindow, fineFor, outcomeOf, planningDays, reviewOpen, sessionProblem, streakBefore, SLOT_HOURS, at, timeLabel } from "@/lib/engine/training";
import { earlierOutcomes, loadTraining } from "@/lib/trainingData";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const page = (dojo: string) => `/d/${dojo}/training`;
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** BoT and above (owner, admin, BoT seat): the same people who grade. */
const isBotPlus = (d: DojoData) => can(d.me, "grade");

async function bogu(dojo: string): Promise<{ d: DojoData; memberId: string } | { error: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live") return { error: "Sign in first." };
  if (!d.me?.memberId) return { error: "Only club members can do this." };
  if (!d.me.bogu) return { error: "Special training is for bogu members." };
  return { d, memberId: d.me.memberId };
}

async function notifyMembers(dojoId: string, memberIds: string[], title: string, body: string, link: string) {
  if (!memberIds.length) return;
  const svc = supabaseService();
  const { data } = await svc.from("members").select("profile_id").in("id", memberIds).not("profile_id", "is", null);
  const rows = (data ?? []).map((m) => ({ dojo_id: dojoId, profile_id: m.profile_id, title, body, link }));
  if (rows.length) await notify(svc, rows);
}

/** Replace my availability votes for the planning window with the ticked cells. */
export async function saveVotes(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const who = await bogu(dojo);
  if ("error" in who) return who;
  const { d, memberId } = who;
  const t = await loadTraining(d, clubToday());
  const days = planningDays(clubToday(), t.rules.planWeeks);
  const cells = f.getAll("cell").map(String).map((c) => c.split("|")).filter(([day, h]) => days.includes(day) && SLOT_HOURS.includes(Number(h)));
  const svc = supabaseService();
  const { error: delErr } = await svc.from("training_votes").delete().eq("member_id", memberId).in("slot_on", days);
  if (delErr) return { error: delErr.message };
  if (cells.length) {
    const { error } = await svc.from("training_votes").insert(cells.map(([day, h]) => ({ dojo_id: d.dojo.id, member_id: memberId, slot_on: day, hour: Number(h) })));
    if (error) return { error: error.message };
  }
  revalidatePath(page(dojo));
  return { ok: cells.length ? `Saved ${cells.length} hour(s) you can train.` : "Cleared your availability." };
}

/** BoT and above confirm a time slot. Every bogu member is told. */
export async function scheduleSession(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me || d.mode !== "live" || !isBotPlus(d)) return { error: "Only BoT and above can confirm a special training slot." };
  const heldOn = str(f, "held_on"), startsAt = str(f, "starts_at"), endsAt = str(f, "ends_at");
  const problem = sessionProblem(heldOn, startsAt, endsAt, clubToday());
  if (problem) return { error: problem };
  if (at(heldOn, startsAt) < Date.now()) return { error: "That time has already started." };
  const title = str(f, "title").slice(0, 80) || "Special training";
  const svc = supabaseService();
  const { data, error } = await svc.from("training_sessions").insert({
    dojo_id: d.dojo.id, title, held_on: heldOn, starts_at: startsAt, ends_at: endsAt,
    place: str(f, "place").slice(0, 120) || null, note: str(f, "note").slice(0, 500) || null, created_by: d.me.profileId,
  }).select("id").single();
  if (error) return { error: error.message };
  const boguIds = d.members.filter((m) => m.bogu && m.active !== false && !m.isBank).map((m) => m.id);
  await notifyMembers(d.dojo.id, boguIds, `${title}: ${dayLabel(heldOn)}, ${timeLabel(startsAt)} to ${timeLabel(endsAt)}`,
    "Confirm if you will attend. Confirmed members who are absent or more than 30 minutes late are fined after the board's review.", `${page(dojo)}#s-${data.id}`);
  revalidatePath(page(dojo));
  return { ok: `Confirmed ${title} on ${dayLabel(heldOn)}. Bogu members were notified.` };
}

/** BoT and above cancel a session that hasn't been reviewed. */
export async function cancelSession(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "session");
  const d = await loadDojo(dojo);
  if (!d?.me || !isBotPlus(d)) throw new Error("Only BoT and above can cancel special training.");
  const svc = supabaseService();
  const { data: s } = await svc.from("training_sessions").select("*").eq("id", id).eq("dojo_id", d.dojo.id).maybeSingle();
  if (!s || s.status !== "scheduled") return;
  await svc.from("training_sessions").update({ status: "cancelled" }).eq("id", id);
  const { data: going } = await svc.from("training_attendance").select("member_id").eq("session_id", id).not("confirmed_at", "is", null);
  await notifyMembers(d.dojo.id, (going ?? []).map((g) => g.member_id), `${s.title} on ${dayLabel(s.held_on)} is cancelled`, "No attendance or fines for this session.", page(dojo));
  revalidatePath(page(dojo));
}

/** A bogu member confirms (or withdraws) attendance, until the session starts. */
export async function setAttending(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "session"), going = str(f, "going") === "1";
  const who = await bogu(dojo);
  if ("error" in who) throw new Error(who.error);
  const { d, memberId } = who;
  const svc = supabaseService();
  const { data: s } = await svc.from("training_sessions").select("*").eq("id", id).eq("dojo_id", d.dojo.id).maybeSingle();
  if (!s || s.status !== "scheduled") throw new Error("This session isn't open.");
  if (Date.now() >= at(s.held_on, String(s.starts_at))) throw new Error("The session has started; attendance can't change now.");
  const { data: row } = await svc.from("training_attendance").select("id, checked_in_at").eq("session_id", id).eq("member_id", memberId).maybeSingle();
  if (row) await svc.from("training_attendance").update({ confirmed_at: going ? new Date().toISOString() : null }).eq("id", row.id);
  else if (going) await svc.from("training_attendance").insert({ dojo_id: d.dojo.id, session_id: id, member_id: memberId, confirmed_at: new Date().toISOString() });
  revalidatePath(page(dojo));
}

/** A bogu member checks in at the session (opens an hour before the start, closes at the end). */
export async function checkIn(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "session");
  const who = await bogu(dojo);
  if ("error" in who) return who;
  const { d, memberId } = who;
  const t = await loadTraining(d, clubToday());
  const s = t.sessions.find((x) => x.id === id);
  if (!s || s.status !== "scheduled") return { error: "This session isn't open." };
  const win = checkInWindow(s, new Date(), t.rules);
  if (win === "early") return { error: `Check-in opens ${t.rules.checkInOpensMin} minutes before the start.` };
  if (win === "closed") return { error: "Check-in has closed for this session." };
  const now = new Date().toISOString();
  const mine = t.attendance.find((a) => a.sessionId === id && a.memberId === memberId);
  if (mine?.checkedInAt) return { ok: "You're already checked in." };
  const svc = supabaseService();
  const { error } = mine
    ? await svc.from("training_attendance").update({ checked_in_at: now }).eq("id", mine.id)
    : await svc.from("training_attendance").insert({ dojo_id: d.dojo.id, session_id: id, member_id: memberId, checked_in_at: now });
  if (error) return { error: error.message };
  revalidatePath(page(dojo));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: outcomeOf(s, now, t.rules) === "late" ? `Checked in, but more than ${t.rules.lateAfterMin} minutes after the start, so it counts as late.` : "Checked in. See you on the floor!" };
}

/**
 * BoT and above review a finished session: excuse anyone they choose, then approve. Confirmed members who were
 * absent or late are fined (to the Central Bank), multiplied by the streak factor for each consecutive miss.
 */
export async function reviewSession(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "session");
  const d = await loadDojo(dojo);
  if (!d?.me || d.mode !== "live" || !isBotPlus(d)) return { error: "Only BoT and above can review special training." };
  const t = await loadTraining(d, clubToday());
  const s = t.sessions.find((x) => x.id === id);
  if (!s) return { error: "Session not found." };
  if (s.status !== "scheduled") return { error: "This session was already reviewed or cancelled." };
  if (!reviewOpen(s, new Date())) return { error: "Review opens after the session's day ends." };
  const excused = new Set(f.getAll("excuse").map(String));
  const rows = t.attendance.filter((a) => a.sessionId === id && (a.confirmedAt || a.checkedInAt));
  const bank = d.members.find((m) => m.isBank);
  const bal = balances(d);
  const svc = supabaseService();
  // Claim the session first so a double submit can't fine twice.
  const { data: claimed } = await svc.from("training_sessions").update({ status: "reviewed", reviewed_by: d.me.profileId, reviewed_at: new Date().toISOString() })
    .eq("id", id).eq("status", "scheduled").select("id");
  if (!claimed?.length) return { error: "This session was already reviewed." };
  let fined = 0, total = 0;
  const ledger: Record<string, unknown>[] = [];
  const told: { memberId: string; text: string }[] = [];
  for (const a of rows) {
    const raw = outcomeOf(s, a.checkedInAt, t.rules);
    const outcome = a.confirmedAt && excused.has(a.memberId) ? "excused" : raw;
    const prior = a.confirmedAt ? streakBefore(earlierOutcomes(t, a.memberId, s)) : 0;
    const due = a.confirmedAt ? fineFor(outcome, prior, t.rules) : 0;
    // Never take a balance below zero.
    const fine = Math.min(due, Math.max(0, bal.get(a.memberId) ?? 0));
    const streak = a.confirmedAt && (outcome === "late" || outcome === "absent") ? prior + 1 : 0;
    await svc.from("training_attendance").update({ outcome, streak, fine }).eq("id", a.id);
    if (fine > 0) {
      fined++; total += fine;
      bal.set(a.memberId, (bal.get(a.memberId) ?? 0) - fine);
      ledger.push({ dojo_id: d.dojo.id, from_member: a.memberId, to_member: bank?.id ?? null, amount: fine, kind: "adjustment",
        memo: `Special training ${outcome === "absent" ? "absence" : "late"} · ${dayLabel(s.heldOn)}${streak > 1 ? ` (${streak} in a row)` : ""}`, created_by: d.me.profileId });
      told.push({ memberId: a.memberId, text: `${fine} ${d.dojo.currency} for ${outcome === "absent" ? "missing" : "arriving late to"} ${s.title} on ${dayLabel(s.heldOn)}${streak > 1 ? ` (${streak} misses in a row)` : ""}.` });
    }
  }
  if (ledger.length) {
    const { error } = await svc.from("ledger").insert(ledger);
    if (error) return { error: error.message };
  }
  for (const x of told) await notifyMembers(d.dojo.id, [x.memberId], "Special training fine", x.text, page(dojo));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: fined ? `Review approved. ${fined} member(s) fined ${total} ${d.dojo.currency} in total.` : "Review approved. No fines." };
}
