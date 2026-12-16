"use server";
/**
 * Regular practice check-in and schedule (Sò 2026-12-16; SQL 34).
 * Any club member checks in once per practice day while the window is open.
 * EMB and BoT (and owner/admin) edit the schedule and the off days, saved in dojos.rules.practice.
 */
import { revalidatePath } from "next/cache";
import { loadDojo, type DojoData } from "@/lib/data";
import { practiceRules, practiceWindow, type PracticeRules } from "@/lib/engine/practice";
import { canManagePractice, practiceRulesOf as rulesOf } from "@/lib/practiceData";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function practiceCheckIn(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a club member first." };
  const w = practiceWindow(rulesOf(d), new Date());
  if (!w.open) return { error: w.reason === "off" ? `No practice today${w.off?.reason ? `: ${w.off.reason}` : ""}.` : `Check-in is open on practice days from ${w.start} to ${w.end}.` };
  const svc = supabaseService();
  const { error } = await svc.from("practice_checkins").upsert(
    { dojo_id: d.dojo.id, member_id: d.me.memberId, practice_on: w.date },
    { onConflict: "member_id,practice_on", ignoreDuplicates: true },
  );
  if (error) return { error: error.code === "42P01" ? "Practice check-in needs SQL 34 to be run first." : error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Checked in. Enjoy practice!" };
}

async function saveRules(d: DojoData, next: PracticeRules) {
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  return svc.from("dojos").update({ rules: { ...raw, practice: next } }).eq("id", d.dojo.id);
}

async function manager(dojo: string): Promise<{ d: DojoData } | { error: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!canManagePractice(d)) return { error: "Only EMB, BoT, admins and the owner can change the practice schedule." };
  return { d };
}

export async function savePracticeSchedule(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const m = await manager(dojo);
  if ("error" in m) return m;
  const days = f.getAll("day").map(Number);
  const start = str(f, "start"), end = str(f, "end");
  if (!days.length) return { error: "Pick at least one practice day." };
  if (!(start < end)) return { error: "The end time must be after the start time." };
  const cur = rulesOf(m.d);
  const next = practiceRules({ ...cur, days, start, end });
  const { error } = await saveRules(m.d, next);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Schedule saved." };
}

export async function addOffDays(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const m = await manager(dojo);
  if ("error" in m) return m;
  const from = str(f, "from"), to = str(f, "to") || from, reason = str(f, "reason").slice(0, 120);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return { error: "Pick the first (and last) day off." };
  if (to < from) return { error: "The last day must be on or after the first day." };
  const cur = rulesOf(m.d);
  const { error } = await saveRules(m.d, practiceRules({ ...cur, off: [...cur.off, { from, to, reason }] }));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: from === to ? "Day off added." : "Days off added." };
}

export async function removeOffDays(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const m = await manager(dojo);
  if ("error" in m) return m;
  const from = str(f, "from"), to = str(f, "to");
  const cur = rulesOf(m.d);
  const off = cur.off.filter((o) => !(o.from === from && o.to === to));
  const { error } = await saveRules(m.d, { ...cur, off });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Removed. Practice is back on for those days." };
}
