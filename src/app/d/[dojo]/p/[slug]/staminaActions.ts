"use server";
/**
 * Stamina log (Sò, 2026-12-19; SQL 0035). The member, a recorder (stands in for "team manager") or BoT and above
 * logs one session's result; a BoT member who was at that training confirms it (owner/admin always may).
 * An entry logged by someone who could confirm it is confirmed straight away. Writes use the service key after
 * these checks; RLS only lets the member and BoT and above read.
 */
import { revalidatePath } from "next/cache";
import { notify } from "@/lib/push";
import { can, isAdmin, isRecorder, loadDojo, type DojoData } from "@/lib/data";
import { DEFAULT_STAMINA_TESTS, canConfirm, describe, parseMmss, validateEntry } from "@/lib/engine/stamina";
import { trainingDays } from "@/lib/staminaData";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = str(f, k); if (!v) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const missing = (msg: string) => /relation|does not exist|schema cache/i.test(msg);
const NEED_SQL = "The stamina log needs SQL 36 (stamina_logs) to be run first.";

function confirmerFor(d: DojoData, entryMemberId: string, sessionOn: string) {
  return canConfirm({
    confirmerMemberId: d.me?.memberId ?? null, isBotPlus: can(d.me, "grade"), isOwnerOrAdmin: isAdmin(d.me),
    entryMemberId, sessionOn, practiceDays: trainingDays(d),
  });
}

export async function logStamina(_: S, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  const member = d.members.find((m) => m.id === str(f, "member") && !m.isBank);
  if (!member) return { error: "Member not found." };
  const self = d.me.memberId === member.id;
  if (!self && !isRecorder(d.me) && !can(d.me, "grade")) return { error: "Only the member, recorders and BoT log stamina results." };
  const tests = d.rules.coaching.stamina ?? DEFAULT_STAMINA_TESTS;
  const test = tests.find((t) => t.key === str(f, "test") && !t.off);
  if (!test) return { error: "Pick a test." };
  const sessionOn = str(f, "sessionOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionOn)) return { error: "Pick the session date." };
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  if (sessionOn > today) return { error: "The session date can't be in the future." };
  const entry = {
    reps: num(f, "reps"),
    seconds: test.kind === "run" || test.kind === "burst" ? parseMmss(str(f, "seconds")) : num(f, "seconds"),
    distanceKm: num(f, "distanceKm"),
  };
  const bad = validateEntry(test, entry);
  if (bad) return { error: bad };
  const confirmed = confirmerFor(d, member.id, sessionOn);
  const svc = supabaseService();
  const { error } = await svc.from("stamina_logs").insert({
    dojo_id: d.dojo.id, member_id: member.id, test_key: test.key, session_on: sessionOn,
    reps: test.kind === "run" ? null : entry.reps, seconds: test.kind === "reps" ? null : entry.seconds,
    distance_km: test.kind === "run" ? entry.distanceKm : null, note: str(f, "note").slice(0, 300) || null,
    status: confirmed ? "confirmed" : "pending", logged_by: d.me.profileId,
    confirmed_by: confirmed ? d.me.profileId : null, confirmed_at: confirmed ? new Date().toISOString() : null,
  });
  if (error) return { error: missing(error.message) ? NEED_SQL : error.message };
  const line = `${member.name}: ${test.label}, ${describe(test, entry)} (${sessionOn})`;
  const link = `/d/${dojo}/p/${member.slug}#stamina`;
  if (!confirmed) {
    // Tell the BoT members who were at that training; nobody checked in = tell owner/admin.
    const present = new Set(trainingDays(d).filter((p) => p.on === sessionOn).map((p) => p.memberId));
    const bot = d.members.filter((m) => m.id !== member.id && m.profileId && can({ role: m.role, boards: d.boards.filter((b) => b.memberId === m.id).map((b) => b.board) }, "grade"));
    let to = bot.filter((m) => present.has(m.id));
    if (!to.length) to = bot.filter((m) => m.role === "owner" || m.role === "admin");
    await notify(svc, to.map((m) => ({ dojo_id: d.dojo.id, profile_id: m.profileId, title: "Stamina result to confirm", body: line, link })));
  } else if (!self && member.profileId) {
    await notify(svc, { dojo_id: d.dojo.id, profile_id: member.profileId, title: "Stamina result logged", body: line, link });
  }
  revalidatePath(`/d/${dojo}/p/${member.slug}`);
  return { ok: confirmed ? "Logged and confirmed." : "Logged. A BoT member who was at that training will confirm it." };
}

/** Confirm or reject a pending entry; the logger can also delete their own pending entry. */
export async function decideStamina(_: S, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  const svc = supabaseService();
  const { data: row, error } = await svc.from("stamina_logs").select("*").eq("id", str(f, "id")).eq("dojo_id", d.dojo.id).maybeSingle();
  if (error) return { error: missing(error.message) ? NEED_SQL : error.message };
  if (!row) return { error: "Entry not found." };
  const member = d.members.find((m) => m.id === row.member_id);
  const decision = str(f, "decision");
  if (decision === "delete") {
    if (row.status !== "pending" || (row.logged_by !== d.me.profileId && !isAdmin(d.me))) return { error: "Only the person who logged a pending entry can delete it." };
    const { error: de } = await svc.from("stamina_logs").delete().eq("id", row.id);
    if (de) return { error: de.message };
  } else {
    if (decision !== "confirm" && decision !== "reject") return { error: "Unknown action." };
    if (row.status !== "pending") return { error: "Already decided." };
    if (!confirmerFor(d, row.member_id, row.session_on)) return { error: "Only a BoT member who checked in at that training can confirm it." };
    const { error: ue } = await svc.from("stamina_logs").update({
      status: decision === "confirm" ? "confirmed" : "rejected", confirmed_by: d.me.profileId, confirmed_at: new Date().toISOString(),
    }).eq("id", row.id).eq("status", "pending");
    if (ue) return { error: ue.message };
    if (member?.profileId && member.id !== d.me.memberId) {
      const test = (d.rules.coaching.stamina ?? DEFAULT_STAMINA_TESTS).find((t) => t.key === row.test_key);
      await notify(svc, {
        dojo_id: d.dojo.id, profile_id: member.profileId,
        title: `Stamina result ${decision === "confirm" ? "confirmed" : "rejected"}`,
        body: `${test?.label ?? row.test_key} on ${row.session_on}`, link: `/d/${dojo}/p/${member.slug}#stamina`,
      });
    }
  }
  if (member) revalidatePath(`/d/${dojo}/p/${member.slug}`);
  return { ok: "Done." };
}
