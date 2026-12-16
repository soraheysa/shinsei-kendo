/**
 * Writes a member's grade (server only, service key). Shared by grade claims, assigned grades and exam results.
 * Not a server action module: callers check permissions first.
 */
import type { DojoData } from "./data";
import { danOf } from "./engine/access";
import { entryFor, NO_ENTRY_RATING } from "./engine/entry";
import { isPromotion, promotionBonus, promotionLabel, promotionMemo } from "./engine/promotion";
import { clubToday } from "./engine/semester";
import { notify } from "./push";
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
  if (isPromotion(before, grade)) await payPromotionBonus(d, memberId, grade!);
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
  if (error) return error.message;
  await payPromotionBonus(d, memberId, "bogu");
  return null;
}

/**
 * Congratulation bonus (Sò, 2026-12-16): the Central Bank pays rules.shc.promotionBonus[key] to the member,
 * once per member per step (guarded by the ledger memo), with an Inbox/push note. Never blocks the promotion itself.
 */
export async function payPromotionBonus(d: DojoData, memberId: string, key: string): Promise<number> {
  const amount = promotionBonus(d.rules.shc.promotionBonus, key);
  const m = d.members.find((x) => x.id === memberId);
  if (!amount || !m || m.isBank) return 0;
  const svc = supabaseService();
  const memo = promotionMemo(key);
  const { data: paid } = await svc.from("ledger").select("id").eq("dojo_id", d.dojo.id).eq("to_member", memberId).eq("memo", memo).limit(1);
  if (paid?.length) return 0;
  const bank = d.members.find((x) => x.isBank);
  const { error } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: memberId, amount, kind: "grant", memo, created_by: d.me?.profileId ?? null });
  if (error) return 0;
  const profile = (await svc.from("members").select("profile_id").eq("id", memberId).maybeSingle()).data?.profile_id;
  await notify(svc, { dojo_id: d.dojo.id, profile_id: profile, title: `Congratulations on ${promotionLabel(key)}! +${amount} ${d.dojo.currency}`, body: `The club sends you a ${amount} ${d.dojo.currency} bonus for your promotion.`, link: `/d/${d.dojo.slug}/wallet` });
  return amount;
}
