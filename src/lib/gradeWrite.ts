/**
 * Writes a member's grade (server only, service key). Shared by grade claims, assigned grades and exam results.
 * Not a server action module: callers check permissions first.
 */
import type { DojoData } from "./data";
import { danOf } from "./engine/access";
import { entryFor, NO_ENTRY_RATING } from "./engine/entry";
import { clubToday } from "./engine/semester";
import { supabaseService } from "./supabase/server";

export async function setGrade(d: DojoData, memberId: string, grade: string | null, source: "claim" | "assigned", claimId: string | null, note: string | null) {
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
export async function applyEntry(d: DojoData, memberId: string, grade: string): Promise<string | null> {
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

/** Bogu status on (after a bogu test): shiaisha level follows, board/admin/owner keep theirs. */
export async function grantBogu(d: DojoData, memberId: string): Promise<string | null> {
  const m = d.members.find((x) => x.id === memberId);
  if (!m || m.bogu) return null;
  const patch: Record<string, unknown> = { bogu: true, bogu_since: m.boguSince ?? clubToday() };
  if (m.role === "non_shiaisha") patch.role = "shiaisha";
  const { error } = await supabaseService().from("members").update(patch).eq("id", memberId).eq("dojo_id", d.dojo.id);
  return error?.message ?? null;
}
