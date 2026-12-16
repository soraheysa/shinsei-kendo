"use server";
/**
 * Coach remarks (Sò, 2026-12-11; SQL 31). Only BoT and above (owner, admin, BoT seat) write remarks.
 * Writes go through the signed-in client, so RLS enforces the same rule; the member is told in the inbox.
 */
import { revalidatePath } from "next/cache";
import { notify } from "@/lib/push";
import { loadDojo, type DojoData } from "@/lib/data";
import { canEditRemark, parseRemarkLink, remarkProblem, type Remark } from "@/lib/engine/remarks";
import { remarkViewer } from "@/lib/remarksData";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

async function botPlus(dojo: string) {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." } as const;
  const v = remarkViewer(d);
  if (!v.botPlus) return { error: "Only the Board of Training, the owner and admins write remarks." } as const;
  return { d, v } as const;
}


/** Validate and save one remark about one member, then tell the member. Returns the member's name. */
async function saveRemark(d: DojoData, dojo: string, memberId: string, body: string, linkRaw: string, visible: boolean): Promise<{ error: string } | { name: string }> {
  const member = d.members.find((m) => m.id === memberId && !m.isBank);
  if (!member) return { error: "Member not found." };
  const link = parseRemarkLink(linkRaw);
  if (!link) return { error: "Pick what the remark is about." };
  let about = "";
  if (link.matchId) {
    const m = d.matches.find((x) => x.id === link.matchId);
    if (!m || (m.red !== memberId && m.white !== memberId)) return { error: "That bout is not one of this member's." };
    const opp = d.members.find((x) => x.id === (m.red === memberId ? m.white : m.red))?.name ?? "?";
    about = ` on your bout vs ${opp} (${dayLabel(m.playedOn)})`;
  }
  const sb = await supabaseServer();
  if (link.sessionId) {
    const { data: s } = await sb.from("training_sessions").select("title, held_on").eq("id", link.sessionId).eq("dojo_id", d.dojo.id).maybeSingle();
    if (!s) return { error: "Training session not found." };
    about = ` on ${s.title} (${dayLabel(s.held_on)})`;
  }
  const { error } = await sb.from("coach_remarks").insert({
    dojo_id: d.dojo.id, member_id: memberId, author_id: d.me!.memberId, match_id: link.matchId, session_id: link.sessionId,
    body, visible_to_member: visible, created_by: d.me!.profileId,
  });
  if (error) return { error: /relation|does not exist|schema cache/i.test(error.message) ? "Remarks need SQL 31 (coach_remarks) to be run first." : error.message };
  if (visible && member.profileId && memberId !== d.me!.memberId) {
    const author = d.members.find((x) => x.id === d.me!.memberId)?.name ?? "Your coach";
    await notify(supabaseService(), {
      dojo_id: d.dojo.id, profile_id: member.profileId, title: `New coach remark${about}`,
      body: `${author}: ${body.length > 140 ? `${body.slice(0, 140)}…` : body}`, link: `/d/${dojo}/p/${member.slug}#remarks`,
    });
  }
  revalidatePath(`/d/${dojo}/p/${member.slug}`);
  return { name: member.name };
}

export async function addRemark(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), body = str(f, "body");
  const who = await botPlus(dojo);
  if ("error" in who) return { error: who.error };
  const problem = remarkProblem(body);
  if (problem) return { error: problem };
  const visible = f.get("private") !== "on";
  const r = await saveRemark(who.d, dojo, str(f, "member"), body, str(f, "link"), visible);
  if ("error" in r) return { error: r.error };
  return { ok: visible ? `Remark saved. ${r.name} was notified.` : "Remark saved (BoT only)." };
}

/** From the Shiai list: one remark about a bout for the red fighter, the white fighter, or both (a copy each). */
export async function addBoutRemark(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), body = str(f, "body"), matchId = str(f, "match"), who_ = str(f, "fighter");
  const who = await botPlus(dojo);
  if ("error" in who) return { error: who.error };
  const problem = remarkProblem(body);
  if (problem) return { error: problem };
  const m = who.d.matches.find((x) => x.id === matchId);
  if (!m) return { error: "Bout not found." };
  const ids = who_ === "red" ? [m.red] : who_ === "white" ? [m.white] : who_ === "both" ? [m.red, m.white] : [];
  if (!ids.length) return { error: "Pick who the note is for." };
  const visible = f.get("private") !== "on";
  const names: string[] = [];
  for (const id of ids) {
    const r = await saveRemark(who.d, dojo, id, body, `bout:${matchId}`, visible);
    if ("error" in r) return { error: names.length ? `Saved for ${names.join(" and ")}, then: ${r.error}` : r.error };
    names.push(r.name);
  }
  revalidatePath(`/d/${dojo}/shiai`);
  return { ok: `Note saved for ${names.join(" and ")}${visible ? " and sent to their inbox" : " (BoT only)"}.` };
}

async function ownRemark(dojo: string, id: string) {
  const who = await botPlus(dojo);
  if ("error" in who) return { error: who.error } as const;
  const sb = await supabaseServer();
  const { data } = await sb.from("coach_remarks").select("id, member_id, created_by, dojo_id").eq("id", id).maybeSingle();
  if (!data || data.dojo_id !== who.d.dojo.id) return { error: "Remark not found." } as const;
  if (!canEditRemark({ createdBy: data.created_by } as Pick<Remark, "createdBy">, who.v)) return { error: "Only the author, the owner or an admin can change this remark." } as const;
  const slug = who.d.members.find((m) => m.id === data.member_id)?.slug ?? "";
  return { sb, slug } as const;
}

export async function editRemark(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), body = str(f, "body");
  const problem = remarkProblem(body);
  if (problem) return { error: problem };
  const r = await ownRemark(dojo, str(f, "id"));
  if ("error" in r) return { error: r.error };
  const { error } = await r.sb.from("coach_remarks").update({ body, visible_to_member: f.get("private") !== "on", updated_at: new Date().toISOString() }).eq("id", str(f, "id"));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}/p/${r.slug}`);
  return { ok: "Remark updated." };
}

export async function deleteRemark(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const r = await ownRemark(dojo, str(f, "id"));
  if ("error" in r) return { error: r.error };
  const { error } = await r.sb.from("coach_remarks").delete().eq("id", str(f, "id"));
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}/p/${r.slug}`);
  return { ok: "Remark deleted." };
}
