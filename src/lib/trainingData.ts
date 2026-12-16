/** Special training data (SQL 28), loaded only by the training page and its actions. */
import { supabaseConfigured, supabaseServer } from "./supabase/server";
import { trainingRules, type Outcome, type TrainingRules } from "./engine/training";
import { allRows } from "./allRows";
import type { DojoData } from "./data";

export interface TrainingSession {
  id: string; title: string; heldOn: string; startsAt: string; endsAt: string; place: string | null; note: string | null;
  status: "scheduled" | "cancelled" | "reviewed"; createdBy: string | null; reviewedAt: string | null; createdAt: string;
}
export interface TrainingAttendance {
  id: string; sessionId: string; memberId: string; confirmedAt: string | null; checkedInAt: string | null;
  outcome: Outcome | null; streak: number; fine: number;
}
export interface TrainingVote { memberId: string; slotOn: string; hour: number }
export interface TrainingData { sessions: TrainingSession[]; attendance: TrainingAttendance[]; votes: TrainingVote[]; rules: TrainingRules; ready: boolean }

const hhmm = (t: string) => String(t).slice(0, 5);

export async function loadTraining(d: DojoData, votesFrom: string): Promise<TrainingData> {
  const rules = trainingRules((d.rules as { training?: Partial<TrainingRules> }).training);
  if (d.mode !== "live" || !supabaseConfigured()) return { sessions: [], attendance: [], votes: [], rules, ready: false };
  const sb = await supabaseServer();
  const [s, a, v] = await Promise.all([
    allRows((f, t) => sb.from("training_sessions").select("*").eq("dojo_id", d.dojo.id).order("held_on").order("starts_at").order("id").range(f, t)),
    allRows((f, t) => sb.from("training_attendance").select("*").eq("dojo_id", d.dojo.id).order("id").range(f, t)),
    sb.from("training_votes").select("member_id, slot_on, hour").eq("dojo_id", d.dojo.id).gte("slot_on", votesFrom),
  ]);
  return {
    ready: !s.error,
    rules,
    sessions: (s.data ?? []).map((x) => ({ id: x.id, title: x.title, heldOn: x.held_on, startsAt: hhmm(x.starts_at), endsAt: hhmm(x.ends_at), place: x.place, note: x.note, status: x.status, createdBy: x.created_by, reviewedAt: x.reviewed_at, createdAt: x.created_at })),
    attendance: (a.data ?? []).map((x) => ({ id: x.id, sessionId: x.session_id, memberId: x.member_id, confirmedAt: x.confirmed_at, checkedInAt: x.checked_in_at, outcome: x.outcome, streak: x.streak ?? 0, fine: x.fine ?? 0 })),
    votes: (v.data ?? []).map((x) => ({ memberId: x.member_id, slotOn: x.slot_on, hour: x.hour })),
  };
}

/** A member's reviewed outcomes (confirmed sessions only) in session order, before `session`. */
export function earlierOutcomes(t: TrainingData, memberId: string, session: TrainingSession): Outcome[] {
  const order = (x: TrainingSession) => `${x.heldOn} ${x.startsAt}`;
  const key = order(session);
  const byId = new Map(t.sessions.map((s) => [s.id, s]));
  return t.attendance
    .filter((a) => a.memberId === memberId && a.confirmedAt && a.outcome && a.sessionId !== session.id)
    .map((a) => ({ a, s: byId.get(a.sessionId) }))
    .filter((x) => x.s && x.s.status === "reviewed" && order(x.s) < key)
    .sort((x, y) => order(x.s!).localeCompare(order(y.s!)))
    .map((x) => x.a.outcome!);
}
