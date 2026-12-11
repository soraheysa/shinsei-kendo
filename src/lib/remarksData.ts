/** Coach remarks (SQL 31), loaded only by the player profile and its remark actions. */
import { supabaseConfigured, supabaseServer } from "./supabase/server";
import { can, isAdmin, type DojoData } from "./data";
import type { Remark, RemarkViewer } from "./engine/remarks";
import { sortRemarks } from "./engine/remarks";

export interface RemarkSession { id: string; title: string; heldOn: string; startsAt: string; attended: boolean }
export interface RemarksData {
  /** false until SQL 31 has run. */
  ready: boolean;
  remarks: Remark[];
  /** Sessions named by remarks, plus recent ones to pick from (BoT and above). */
  sessions: RemarkSession[];
}

export const remarkViewer = (d: DojoData): RemarkViewer => ({
  memberId: d.me?.memberId ?? null,
  profileId: d.me?.profileId ?? null,
  botPlus: can(d.me, "grade"),
  admin: isAdmin(d.me),
});

const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

export async function loadRemarks(d: DojoData, memberId: string): Promise<RemarksData> {
  if (d.mode !== "live" || !supabaseConfigured()) return { ready: false, remarks: [], sessions: [] };
  const sb = await supabaseServer();
  const botPlus = can(d.me, "grade");
  const { data, error } = await sb.from("coach_remarks").select("*").eq("dojo_id", d.dojo.id).eq("member_id", memberId);
  if (error) return { ready: false, remarks: [], sessions: [] };
  const remarks: Remark[] = sortRemarks((data ?? []).map((x) => ({
    id: x.id, memberId: x.member_id, authorId: x.author_id, createdBy: x.created_by, matchId: x.match_id, sessionId: x.session_id,
    body: x.body, visibleToMember: x.visible_to_member, createdAt: x.created_at, updatedAt: x.updated_at,
  })));
  const named = [...new Set(remarks.map((r) => r.sessionId).filter((x): x is string => !!x))];
  const [linked, recent, att] = await Promise.all([
    named.length ? sb.from("training_sessions").select("id, title, held_on, starts_at").in("id", named) : Promise.resolve({ data: [] as never[] }),
    botPlus ? sb.from("training_sessions").select("id, title, held_on, starts_at").eq("dojo_id", d.dojo.id).neq("status", "cancelled").gte("held_on", daysAgo(120)).order("held_on", { ascending: false }).limit(20) : Promise.resolve({ data: [] as never[] }),
    sb.from("training_attendance").select("session_id, checked_in_at").eq("dojo_id", d.dojo.id).eq("member_id", memberId),
  ]);
  const went = new Set((att.data ?? []).filter((a) => a.checked_in_at).map((a) => a.session_id as string));
  const seen = new Map<string, RemarkSession>();
  for (const x of [...(recent.data ?? []), ...(linked.data ?? [])] as { id: string; title: string; held_on: string; starts_at: string }[]) {
    if (!seen.has(x.id)) seen.set(x.id, { id: x.id, title: x.title, heldOn: x.held_on, startsAt: String(x.starts_at).slice(0, 5), attended: went.has(x.id) });
  }
  const sessions = [...seen.values()].sort((a, b) => b.heldOn.localeCompare(a.heldOn));
  return { ready: true, remarks, sessions };
}
