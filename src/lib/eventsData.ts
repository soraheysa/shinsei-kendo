/**
 * Club events (Sò, 2026-12-15; SQL 32): data and who may do what. Tables are service-key only, so every
 * read goes through here and is filtered by visibility before it reaches a page.
 */
import { can, isAdmin, isLevel3, type DojoData } from "./data";
import { eventRules, typeOf, type CostMode, type EventKind, type KyuResult, type EventRules, type EventTypeDef, type RsvpLite } from "./engine/events";
import { canExamine, type ScoreSheet } from "./engine/grading";
import { allRows } from "./allRows";
import { supabaseConfigured, supabaseService } from "./supabase/server";

export interface ClubEvent {
  id: string; type: string; title: string; description: string | null; coverUrl: string | null;
  startsOn: string | null; endsOn: string | null; hostMember: string | null; coHosts: string[];
  status: "pending" | "published" | "rejected" | "cancelled"; visibility: "club" | "invite" | "board"; invitees: string[];
  rsvpDeadline: string | null; capacity: number | null; maxGuests: number; expectedPax: number | null; deposit: number;
  payment: { bank?: string; account?: string; name?: string; note?: string };
  countsActivity: boolean; countsAchievement: boolean; mandatory: boolean;
  details: EventDetails; linkedTask: string | null;
  report: { actualCost?: number; notes?: string; photosUrl?: string; at?: string; by?: string } | null;
  resultsStatus: "pending" | "approved" | null;
  createdByMember: string | null; decidedAt: string | null; decisionNote: string | null; createdAt: string;
}
export interface EventDetails {
  // exam
  examiners?: string; grades?: string[]; fee?: number;
  /** Examiners who score on the grading sheet (Sò, 2026-12-15): verified 3 dan+, picked by BoT. */
  examinerIds?: string[];
  /** Outside venue: 1 kyu and above can't be hosted by the club. */
  venue?: { place?: string; address?: string; mapsUrl?: string };
  /** Bogu & kyu test results by member: bogu allowed, kyu given. */
  kyuResults?: Record<string, KyuResult>;
  // taikai
  divisions?: string; lineup?: string; entryFee?: number; organiserUrl?: string;
  // trip / camp
  accommodation?: string; transport?: string; meetingPoint?: string; packing?: string;
  // anything else
  dressCode?: string;
  /** A board (or the whole club) hosts the event (Sò, 2026-12-15); hostMember is then the person in charge. */
  hostBoard?: HostBoard;
}
export type HostBoard = "emb" | "boa" | "bot" | "club";
export const HOST_BOARDS: { key: HostBoard; label: string }[] = [
  { key: "emb", label: "EMB" }, { key: "boa", label: "BoA" }, { key: "bot", label: "BoT" }, { key: "club", label: "Shinsei Kendo Club" },
];
export const hostBoardLabel = (b: HostBoard | undefined) => HOST_BOARDS.find((x) => x.key === b)?.label ?? null;
export interface EventActivity {
  id: string; eventId: string; title: string; kind: string; dayNo: number; startsAt: string | null; endsAt: string | null;
  place: string | null; address: string | null; mapsUrl: string | null; cost: number; costMode: CostMode; capacity: number | null; note: string | null;
}
export interface EventRsvp extends RsvpLite {
  id: string; eventId: string; note: string | null; emergencyName: string | null; emergencyPhone: string | null;
  paid: number; paidAt: string | null; checkedInAt: string | null; examTarget: string | null; examResult: "pass" | "fail" | "absent" | null; createdAt: string;
}
export interface DateOption { id: string; eventId: string; startsOn: string; endsOn: string; proposedBy: string | null; voters: string[] }
export interface EventsData { ready: boolean; rules: EventRules; events: ClubEvent[]; activities: EventActivity[]; rsvps: EventRsvp[]; options: DateOption[] }

const hhmm = (t: string | null) => (t ? String(t).slice(0, 5) : null);
export const rulesOf = (d: DojoData) => eventRules((d.rules as { events?: Partial<EventRules> }).events);

/* eslint-disable @typescript-eslint/no-explicit-any */
export const toEvent = (x: any): ClubEvent => ({
  id: x.id, type: x.type, title: x.title, description: x.description, coverUrl: x.cover_url, startsOn: x.starts_on, endsOn: x.ends_on,
  hostMember: x.host_member, coHosts: x.co_hosts ?? [], status: x.status, visibility: x.visibility, invitees: x.invitees ?? [],
  rsvpDeadline: x.rsvp_deadline, capacity: x.capacity, maxGuests: x.max_guests ?? 1, expectedPax: x.expected_pax, deposit: x.deposit ?? 0,
  payment: x.payment ?? {}, countsActivity: x.counts_activity, countsAchievement: x.counts_achievement, mandatory: x.mandatory,
  details: x.details ?? {}, linkedTask: x.linked_task, report: x.report, resultsStatus: x.results_status,
  createdByMember: x.created_by_member, decidedAt: x.decided_at, decisionNote: x.decision_note, createdAt: x.created_at,
});
const toActivity = (x: any): EventActivity => ({
  id: x.id, eventId: x.event_id, title: x.title, kind: x.kind, dayNo: x.day_no, startsAt: hhmm(x.starts_at), endsAt: hhmm(x.ends_at),
  place: x.place, address: x.address, mapsUrl: x.maps_url, cost: x.cost ?? 0, costMode: x.cost_mode, capacity: x.capacity, note: x.note,
});
const toRsvp = (x: any): EventRsvp => ({
  id: x.id, eventId: x.event_id, memberId: x.member_id, status: x.status, whole: x.whole, activities: x.activities ?? [], guests: x.guests ?? 0,
  note: x.note, emergencyName: x.emergency_name, emergencyPhone: x.emergency_phone, paid: x.paid ?? 0, paidAt: x.paid_at,
  checkedInAt: x.checked_in_at, examTarget: x.exam_target, examResult: x.exam_result, createdAt: x.created_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Loads the events this viewer may see (all of them with `all`, for server-side checks). */
export async function loadEvents(d: DojoData, opts: { id?: string; all?: boolean } = {}): Promise<EventsData> {
  const rules = rulesOf(d);
  const empty = { ready: false, rules, events: [], activities: [], rsvps: [], options: [] };
  if (d.mode !== "live" || !supabaseConfigured() || !d.me) return empty;
  const svc = supabaseService();
  let q = svc.from("events").select("*").eq("dojo_id", d.dojo.id);
  if (opts.id) q = q.eq("id", opts.id);
  const ev = await q.order("starts_on", { ascending: true, nullsFirst: false }).order("created_at");
  if (ev.error) return empty;
  const events = (ev.data ?? []).map(toEvent).filter((e) => opts.all || canSee(d, e));
  const ids = events.map((e) => e.id);
  if (!ids.length) return { ...empty, ready: true };
  const [a, r, o] = await Promise.all([
    svc.from("event_activities").select("*").in("event_id", ids).order("day_no").order("starts_at", { nullsFirst: true }).order("created_at"),
    allRows((f, t) => svc.from("event_rsvps").select("*").in("event_id", ids).order("created_at").order("id").range(f, t)),
    svc.from("event_date_options").select("*, event_date_votes(member_id)").in("event_id", ids).order("starts_on"),
  ]);
  return {
    ready: true, rules, events,
    activities: (a.data ?? []).map(toActivity),
    rsvps: (r.data ?? []).map(toRsvp),
    options: (o.data ?? []).map((x) => ({ id: x.id, eventId: x.event_id, startsOn: x.starts_on, endsOn: x.ends_on, proposedBy: x.proposed_by,
      voters: ((x.event_date_votes ?? []) as { member_id: string }[]).map((v) => v.member_id) })),
  };
}

// ---------- Who may do what ----------

type Me = DojoData["me"];
const mySeats = (d: DojoData) => (d.me?.memberId ? d.boards.filter((b) => b.memberId === d.me!.memberId) : []);
/** Publish without approval and approve others' events (Sò, 2026-12-15): owner, admin, Head or Deputy Head of any board. */
export const isPublisher = (d: DojoData) => isAdmin(d.me) || (d.me?.role === "board" && mySeats(d).some((s) => s.position === "head" || s.position === "deputy"));
export const publisherIds = (d: DojoData) => [...new Set([
  ...d.members.filter((m) => !m.isBank && m.active !== false && (m.role === "owner" || m.role === "admin")).map((m) => m.id),
  ...d.boards.filter((b) => b.position === "head" || b.position === "deputy").map((b) => b.memberId),
])];
/** Examinations: Head of BoT approves (owner and admin too). */
export const isExamApprover = (d: DojoData) => isAdmin(d.me) || mySeats(d).some((s) => s.board === "bot" && s.position === "head");
export const examApproverIds = (d: DojoData) => [...new Set([
  ...d.boards.filter((b) => b.board === "bot" && b.position === "head").map((b) => b.memberId),
  ...d.members.filter((m) => !m.isBank && m.active !== false && (m.role === "owner" || m.role === "admin")).map((m) => m.id),
])];
const isEmbSeat = (d: DojoData) => mySeats(d).some((s) => s.board === "emb");

export const kindOf = (d: DojoData, e: Pick<ClubEvent, "type">): EventKind => typeOf(rulesOf(d), e.type).kind;
export const typeDefOf = (d: DojoData, e: Pick<ClubEvent, "type">): EventTypeDef => typeOf(rulesOf(d), e.type);
/** Host side: the person in charge, co-hosts, and every seat of the hosting board (a club-hosted event: owner and admins). */
const isHost = (d: DojoData, e: ClubEvent) => !!d.me?.memberId && (e.hostMember === d.me.memberId || e.coHosts.includes(d.me.memberId)
  || (!!e.details.hostBoard && (e.details.hostBoard === "club" ? isAdmin(d.me) : mySeats(d).some((s) => s.board === e.details.hostBoard))));
/** Boards this member may host as: their own boards; publishers any board; owner/admin the whole club. */
export const hostableBoards = (d: DojoData): HostBoard[] => {
  if (isAdmin(d.me)) return ["emb", "boa", "bot", "club"];
  const own = [...new Set(mySeats(d).map((s) => s.board as HostBoard))];
  return isPublisher(d) ? [...new Set<HostBoard>([...own, "emb", "boa", "bot"])] : own;
};

/** Who approves this event: exam approvers for an exam, publishers otherwise. */
export const approverIds = (d: DojoData, e: Pick<ClubEvent, "type">) => (kindOf(d, e) === "exam" ? examApproverIds(d) : publisherIds(d));
export const canApprove = (d: DojoData, e: Pick<ClubEvent, "type">) => (kindOf(d, e) === "exam" ? isExamApprover(d) : isPublisher(d));
/** Publishes straight away (no approval needed). */
export const publishesDirectly = (d: DojoData, type: string) => canApprove(d, { type });
/** Examinations are created by BoT and above only. */
export const canCreateType = (d: DojoData, type: string) => !!d.me?.memberId && (typeOf(rulesOf(d), type).kind !== "exam" || can(d.me, "grade"));

export function canSee(d: DojoData, e: ClubEvent): boolean {
  const me: Me = d.me;
  if (!me?.memberId && !isAdmin(me)) return false;
  if (isHost(d, e) || e.createdByMember === me?.memberId) return true;
  if (e.status === "pending" || e.status === "rejected") return canApprove(d, e);
  if (e.visibility === "club") return true;
  if (e.visibility === "board") return isLevel3(me) || isAdmin(me);
  return isPublisher(d) || (!!me?.memberId && e.invitees.includes(me.memberId));
}
/** Edit details and activities, cancel, pick the date, mark attendance: host, co-hosts, publishers (and exam approvers for exams). */
export const canManage = (d: DojoData, e: ClubEvent) => isHost(d, e) || canApprove(d, e) || isPublisher(d);
/** Delete for good (Sò, 2026-12-15): whoever manages it; an exam whose results are approved only owner/admin (it changed grades). */
/**
 * Exam results are final once the Head of BoT approves them (Sò, 2026-12-17): nobody edits, cancels or deletes the exam,
 * changes a registration, re-records results or re-scores after that. Registrations also freeze while results are pending.
 */
export const resultsFinal = (e: ClubEvent) => e.resultsStatus === "approved";
export const registrationFrozen = (e: ClubEvent) => !!e.resultsStatus;
export const canDelete = (d: DojoData, e: ClubEvent) => !resultsFinal(e) && canManage(d, e);
/** Mark who paid: managers and the EMB CFO. */
export const canTrackPay = (d: DojoData, e: ClubEvent) => canManage(d, e) || mySeats(d).some((s) => s.board === "emb" && s.position === "cfo");
/** Write the after-event report: host, co-hosts, EMB and up. */
export const canWriteReport = (d: DojoData, e: ClubEvent) => isHost(d, e) || isAdmin(d.me) || isEmbSeat(d) || isPublisher(d);
/** Read the report (Sò, 2026-12-15): host, co-hosts, board members and up. */
export const canReadReport = (d: DojoData, e: ClubEvent) => isHost(d, e) || isLevel3(d.me) || isAdmin(d.me);
/** Emergency contacts: host, co-hosts, publishers. */
export const canSeeEmergency = (d: DojoData, e: ClubEvent) => isHost(d, e) || isPublisher(d);
/** Record exam results: BoT and above. */
export const canRecordResults = (d: DojoData) => can(d.me, "grade");
/** Members who may sit on an exam panel: verified grade at or above rules.events.grading.examinerFrom (3 dan). */
export const eligibleExaminers = (d: DojoData) => {
  const from = rulesOf(d).grading.examinerFrom;
  return d.members.filter((m) => !m.isBank && m.active !== false && canExamine(m.grade, Boolean(m.gradeVerified), from));
};
/** On this exam's panel. */
export const isExaminer = (d: DojoData, e: ClubEvent) => !!d.me?.memberId && (e.details.examinerIds ?? []).includes(d.me.memberId);
/** Open the grading sheet: panel examiners score; BoT and above read every sheet. */
export const canOpenSheet = (d: DojoData, e: ClubEvent) => isExaminer(d, e) || canRecordResults(d);

/** Grading sheets of one exam, by candidate. Service key; callers filter who sees what. */
export async function loadScores(d: DojoData, eventId: string): Promise<Record<string, ScoreSheet[]>> {
  if (d.mode !== "live" || !supabaseConfigured()) return {};
  const { data } = await supabaseService().from("event_scores").select("candidate, examiner, scores, comment, updated_at").eq("dojo_id", d.dojo.id).eq("event_id", eventId);
  const out: Record<string, ScoreSheet[]> = {};
  for (const x of data ?? []) (out[x.candidate] ??= []).push({ examiner: x.examiner, scores: x.scores ?? {}, comment: x.comment, updatedAt: x.updated_at });
  return out;
}

/** Events that need this viewer's decision (for the inbox). */
export function pendingForMe(d: DojoData, data: EventsData) {
  return {
    publish: data.events.filter((e) => e.status === "pending" && canApprove(d, e)),
    results: data.events.filter((e) => e.resultsStatus === "pending" && isExamApprover(d)),
  };
}
