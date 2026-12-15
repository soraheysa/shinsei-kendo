/**
 * Club events (Sò, 2026-12-15; SQL 32). Pure rules: event types, budget per pax, exam eligibility,
 * times in club time (Vietnam, UTC+7), Google Maps / Calendar links and .ics text.
 *
 * An event runs over one or more days (starts_on … ends_on). Its activities sit on a day of the event
 * (day 1, day 2 …) with a start and end time, so a date poll can move the whole event without touching them.
 */
import { GRADES } from "./access";
import { gradingRules, type GradingRules } from "./grading";

/** What an event type does beyond the basics: extra fields and rules. */
export type EventKind = "social" | "trip" | "camp" | "exam" | "taikai" | "meeting" | "service";
export const EVENT_KINDS: { key: EventKind; label: string; hint: string }[] = [
  { key: "social", label: "Social", hint: "Activities, RSVP and budget only." },
  { key: "trip", label: "Trip", hint: "Adds accommodation, transport, meeting point, packing list and emergency contacts." },
  { key: "camp", label: "Training camp", hint: "Trip fields, for gasshuku and other training away from the dojo." },
  { key: "exam", label: "Examination", hint: "BoT and above create it, the Head of BoT approves it. Members register for a grade; results update grades after approval." },
  { key: "taikai", label: "Tournament", hint: "Adds divisions, line-up, entry fee and organiser link. Can link a Taikai quest." },
  { key: "meeting", label: "Meeting", hint: "Can be mandatory and board-only." },
  { key: "service", label: "Club service", hint: "Can link a club quest that pays SHC." },
];

export interface EventTypeDef {
  key: string; label: string; emoji: string; kind: EventKind;
  /** Checking in counts as activity, so it stops SHC decay. */
  countsActivity: boolean;
  /** Checking in counts toward the Event-goer achievement. */
  countsAchievement: boolean;
  active?: boolean;
}
export interface ActivityKind { key: string; label: string; emoji: string }

export const DEFAULT_EVENT_TYPES: EventTypeDef[] = [
  { key: "bonding", label: "Bonding", emoji: "🤝", kind: "social", countsActivity: true, countsAchievement: true },
  { key: "trip", label: "Outing / Trip", emoji: "🧳", kind: "trip", countsActivity: true, countsAchievement: true },
  { key: "gasshuku", label: "Gasshuku", emoji: "🥋", kind: "camp", countsActivity: true, countsAchievement: true },
  { key: "exam", label: "Examination", emoji: "📜", kind: "exam", countsActivity: true, countsAchievement: true },
  { key: "taikai", label: "Taikai", emoji: "🏆", kind: "taikai", countsActivity: true, countsAchievement: true },
  { key: "enbu", label: "Enbu / Demo", emoji: "🎌", kind: "service", countsActivity: true, countsAchievement: true },
  { key: "meeting", label: "Meeting / AGM", emoji: "🗣️", kind: "meeting", countsActivity: true, countsAchievement: false },
  { key: "volunteer", label: "Volunteer", emoji: "🙌", kind: "service", countsActivity: true, countsAchievement: true },
];
export const DEFAULT_ACTIVITY_KINDS: ActivityKind[] = [
  { key: "food", label: "Food", emoji: "🍜" },
  { key: "drink", label: "Drink", emoji: "🍺" },
  { key: "karaoke", label: "Karaoke", emoji: "🎤" },
  { key: "action", label: "Action", emoji: "⚡" },
  { key: "movie", label: "Movie", emoji: "🎬" },
  { key: "travel", label: "Travel", emoji: "🚌" },
  { key: "stay", label: "Stay", emoji: "🏨" },
  { key: "keiko", label: "Keiko", emoji: "🥋" },
  { key: "meeting", label: "Meeting", emoji: "🗣️" },
  { key: "other", label: "Other", emoji: "📍" },
];

export interface EventRules {
  types: EventTypeDef[];
  activityKinds: ActivityKind[];
  /** Check-in opens this many minutes before the first activity. */
  checkInOpensMin: number;
  /** Exam grading sheets and score → result suggestions. */
  grading: GradingRules;
}
export function eventRules(raw?: Partial<EventRules> | null): EventRules {
  return {
    types: raw?.types?.length ? raw.types : DEFAULT_EVENT_TYPES,
    activityKinds: raw?.activityKinds?.length ? raw.activityKinds : DEFAULT_ACTIVITY_KINDS,
    checkInOpensMin: raw?.checkInOpensMin ?? 60,
    grading: gradingRules(raw?.grading),
  };
}
export const typeOf = (r: EventRules, key: string): EventTypeDef =>
  r.types.find((t) => t.key === key) ?? { key, label: key, emoji: "📅", kind: "social", countsActivity: true, countsAchievement: false };
const oneKind = (r: EventRules, key: string): ActivityKind => r.activityKinds.find((k) => k.key === key) ?? { key, label: key, emoji: "📍" };
/** An activity can have several types at once (Sò, 2026-12-15: food + drink + karaoke), stored comma-separated. */
export const activityKeys = (kind: string) => [...new Set(kind.split(",").map((k) => k.trim()).filter(Boolean))];
export const activityKindOf = (r: EventRules, kind: string): ActivityKind => {
  const all = activityKeys(kind).map((k) => oneKind(r, k));
  if (all.length <= 1) return all[0] ?? oneKind(r, "other");
  return { key: kind, label: all.map((k) => k.label).join(" · "), emoji: all.map((k) => k.emoji).join("") };
};

/** Checks an edited type list. */
export function validateTypes(list: EventTypeDef[]): string | null {
  if (!list.length) return "Keep at least one event type.";
  const keys = new Set<string>();
  for (const t of list) {
    if (!/^[a-z0-9_]{2,24}$/.test(t.key)) return `“${t.key}” isn't a valid key (2–24 lowercase letters, digits or _).`;
    if (keys.has(t.key)) return `Two types use the key “${t.key}”.`;
    keys.add(t.key);
    if (!t.label.trim()) return "Every type needs a name.";
    if (!EVENT_KINDS.some((k) => k.key === t.kind)) return `Pick what “${t.label}” does.`;
  }
  return null;
}

// ---------- Money ----------

export type CostMode = "person" | "shared";
export interface CostedActivity { id: string; cost: number; costMode: CostMode }
export interface RsvpLite { memberId: string; status: "going" | "maybe" | "waitlist" | "declined"; whole: boolean; activities: string[]; guests: number }

/** Heads in an activity: going members who join it (whole event or picked), each with their guests. */
export function activityHeads(activityId: string, rsvps: RsvpLite[]): number {
  return rsvps.filter((r) => r.status === "going" && (r.whole || r.activities.includes(activityId))).reduce((n, r) => n + 1 + r.guests, 0);
}
/** Heads going to the event (members + guests). */
export const eventHeads = (rsvps: RsvpLite[]) => rsvps.filter((r) => r.status === "going").reduce((n, r) => n + 1 + r.guests, 0);

/** Cost of one activity for one person. A shared cost is split across the people in it, or the expected head count before anyone joins. */
export function perPerson(a: CostedActivity, heads: number, expected: number | null): number {
  if (!a.cost) return 0;
  if (a.costMode === "person") return a.cost;
  const n = heads > 0 ? heads : expected && expected > 0 ? expected : 1;
  return Math.ceil(a.cost / n);
}

export interface Budget { perPax: number; total: number; lines: { id: string; perPerson: number; heads: number }[] }
/** Estimated budget per pax for the whole event: the sum of every activity's cost per person. */
export function eventBudget(activities: CostedActivity[], rsvps: RsvpLite[], expected: number | null): Budget {
  const lines = activities.map((a) => {
    const heads = activityHeads(a.id, rsvps);
    return { id: a.id, heads, perPerson: perPerson(a, heads, expected) };
  });
  const perPax = lines.reduce((s, l) => s + l.perPerson, 0);
  const total = activities.reduce((s, a, i) => s + (a.costMode === "shared" ? a.cost : a.cost * Math.max(lines[i].heads, expected ?? 0)), 0);
  return { perPax, total, lines };
}
/** What one member pays for themselves and their guests, for the activities they join. */
export function myEstimate(b: Budget, rsvp: Pick<RsvpLite, "whole" | "activities" | "guests">): number {
  return b.lines.filter((l) => rsvp.whole || rsvp.activities.includes(l.id)).reduce((s, l) => s + l.perPerson, 0) * (1 + rsvp.guests);
}

/** 150000 → "150,000 ₫". */
export const vnd = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₫`;

// ---------- RSVP ----------

/** Status a new or changed "going" RSVP gets: going while seats last, otherwise the waitlist. */
export function goingOrWaitlist(capacity: number | null, rsvps: RsvpLite[], memberId: string, guests: number): "going" | "waitlist" {
  if (!capacity) return "going";
  const others = eventHeads(rsvps.filter((r) => r.memberId !== memberId));
  return others + 1 + guests <= capacity ? "going" : "waitlist";
}
/** Activities in the pick that are already full (capacity counts other people only). */
export function fullActivities(pick: string[], caps: { id: string; capacity: number | null }[], rsvps: RsvpLite[], memberId: string, guests: number): string[] {
  const others = rsvps.filter((r) => r.memberId !== memberId);
  return caps.filter((c) => c.capacity && pick.includes(c.id) && activityHeads(c.id, others) + 1 + guests > c.capacity).map((c) => c.id);
}
/** Waitlisted members who now fit, oldest first. */
export function promotable(capacity: number | null, rsvps: (RsvpLite & { createdAt: string })[]): string[] {
  if (!capacity) return rsvps.filter((r) => r.status === "waitlist").map((r) => r.memberId);
  let used = eventHeads(rsvps);
  const out: string[] = [];
  for (const r of rsvps.filter((x) => x.status === "waitlist").sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (used + 1 + r.guests > capacity) break;
    used += 1 + r.guests;
    out.push(r.memberId);
  }
  return out;
}

// ---------- Examination ----------

/**
 * Exam targets (Sò, 2026-12-15): "kyu" = the bogu & kyu test (9 to 3 kyu, one group; the result says whether the
 * candidate may wear bogu and which kyu they get), then 2 kyu, 1 kyu and the dan grades, each pass or fail.
 * "bogu" and single kyu keys from the first release are still understood.
 */
export const KYU_GROUP = "kyu";
/** Kyu the bogu & kyu test can award. */
export const KYU_AWARDS = GRADES.filter((g) => g.endsWith("kyu") && Number(g.replace("kyu", "")) >= 3);
const LEGACY_TARGETS = ["bogu", ...KYU_AWARDS];
export const EXAM_TARGETS = [KYU_GROUP, ...GRADES.filter((g) => !KYU_AWARDS.includes(g))];
export const examTargetLabel = (t: string) => (t === KYU_GROUP ? "Bogu & kyu test (9–3 kyu)" : t === "bogu" ? "Bogu test" : t.endsWith("kyu") ? `${t.replace("kyu", "")} kyu` : t === "1dan" ? "Shodan" : `${t.replace("dan", "")} dan`);
/** Open targets (Sò, 2026-12-15): anyone may take the bogu & kyu test. */
export const isOpenTarget = (t: string) => t === KYU_GROUP || LEGACY_TARGETS.includes(t);
/** Bogu & kyu test result: bogu allowed or not, and the kyu assigned (none = no kyu this time). */
export interface KyuResult { bogu: boolean; grade: string | null }
/** pass = bogu allowed or a kyu given. */
export const kyuOutcome = (r: KyuResult): "pass" | "fail" => (r.bogu || r.grade ? "pass" : "fail");
export const kyuResultLabel = (r: KyuResult | undefined) => (!r ? "—" : [r.bogu ? "Bogu ✓" : "No bogu", r.grade ? examTargetLabel(r.grade) : "no kyu"].join(" · "));
export function examProblem(target: string, offered: string[], grade: string | null, verified: boolean): string | null {
  if (!EXAM_TARGETS.includes(target) && !LEGACY_TARGETS.includes(target)) return "Pick a grade.";
  if (!offered.includes(target)) return "This exam doesn't test that grade.";
  if (isOpenTarget(target)) return null;
  const i = GRADES.indexOf(target);
  const need = GRADES[i - 1];
  if (!grade || !verified || grade !== need) return `${examTargetLabel(target)} needs a verified ${examTargetLabel(need)} first.`;
  return null;
}

// ---------- Time ----------

const OFFSET = "+07:00";
const DAY = 86_400_000;
/** YYYY-MM-DD plus n days. */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
/** Club time → epoch ms. */
export const clubAt = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm.slice(0, 5)}:00${OFFSET}`);

export interface TimedActivity { dayNo: number; startsAt: string | null; endsAt: string | null }
/** Start and end (ms) of an activity, or null without a start time or event date. An end before the start runs past midnight. */
export function activitySpan(startsOn: string | null, a: TimedActivity): { start: number; end: number } | null {
  if (!startsOn || !a.startsAt) return null;
  const date = addDays(startsOn, Math.max(0, a.dayNo - 1));
  const start = clubAt(date, a.startsAt);
  let end = a.endsAt ? clubAt(date, a.endsAt) : start + 2 * 3_600_000;
  if (end <= start) end += DAY;
  return { start, end };
}
/** Whole event span: from the first activity (or 00:00 of day 1) to the end of the last day (or the last activity, if later). */
export function eventSpan(startsOn: string | null, endsOn: string | null, acts: TimedActivity[]): { start: number; end: number } | null {
  if (!startsOn) return null;
  const spans = acts.map((a) => activitySpan(startsOn, a)).filter((x): x is { start: number; end: number } => !!x);
  const dayEnd = clubAt(addDays(endsOn ?? startsOn, 1), "00:00");
  return {
    start: spans.length ? Math.min(...spans.map((s) => s.start)) : clubAt(startsOn, "00:00"),
    end: Math.max(dayEnd, ...spans.map((s) => s.end)),
  };
}
export type CheckInState = "early" | "open" | "closed" | "undated";
export function checkInState(span: { start: number; end: number } | null, now: number, opensMin = 60): CheckInState {
  if (!span) return "undated";
  if (now < span.start - opensMin * 60_000) return "early";
  return now <= span.end ? "open" : "closed";
}

// ---------- Links ----------

/** Google Maps directions from the viewer's location (opens the Maps app on phones). Official Maps URLs, no key. */
export function directionsUrl(place: { address?: string | null; name?: string | null; mapsUrl?: string | null }): string | null {
  const dest = place.address?.trim() || place.name?.trim();
  if (dest) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
  return place.mapsUrl?.trim() || null;
}
/** Pinned place: the host's Google Maps link, or a search for the address. */
export function placeUrl(place: { address?: string | null; name?: string | null; mapsUrl?: string | null }): string | null {
  if (place.mapsUrl?.trim()) return place.mapsUrl.trim();
  const q = [place.name, place.address].filter((x) => x?.trim()).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}
/** Accept only Google Maps links for the pasted map field. */
export function cleanMapsUrl(raw: string): string | null | "bad" {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    const ok = u.protocol === "https:" && (/^(www\.)?google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith("/maps") || ["maps.app.goo.gl", "goo.gl", "maps.google.com"].includes(u.hostname));
    return ok ? u.toString() : "bad";
  } catch { return "bad"; }
}

const gcalStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** "Add to Google Calendar" link. */
export function googleCalendarUrl(e: { title: string; start: number; end: number; details?: string; location?: string }): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${gcalStamp(e.start)}/${gcalStamp(e.end)}` });
  if (e.details) p.set("details", e.details);
  if (e.location) p.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** An .ics calendar file with one entry per item. */
export function icsFile(items: { uid: string; title: string; start: number; end: number; details?: string; location?: string; url?: string }[], now = Date.now()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Shinsei Kendo//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const i of items) {
    lines.push("BEGIN:VEVENT", `UID:${i.uid}`, `DTSTAMP:${gcalStamp(now)}`, `DTSTART:${gcalStamp(i.start)}`, `DTEND:${gcalStamp(i.end)}`, `SUMMARY:${icsText(i.title)}`);
    if (i.details) lines.push(`DESCRIPTION:${icsText(i.details)}`);
    if (i.location) lines.push(`LOCATION:${icsText(i.location)}`);
    if (i.url) lines.push(`URL:${i.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** VietQR image for a bank transfer (bank short name or BIN, account number). */
export function vietQrUrl(p: { bank: string; account: string; name?: string | null; amount?: number | null; memo?: string | null }): string | null {
  const bank = p.bank.trim(), account = p.account.replace(/\s/g, "");
  if (!/^[A-Za-z0-9]{2,20}$/.test(bank) || !/^[0-9A-Za-z]{4,30}$/.test(account)) return null;
  const q = new URLSearchParams();
  if (p.amount && p.amount > 0) q.set("amount", String(Math.round(p.amount)));
  if (p.memo) q.set("addInfo", p.memo.slice(0, 50));
  if (p.name) q.set("accountName", p.name);
  const qs = q.toString();
  return `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(account)}-compact2.png${qs ? `?${qs}` : ""}`;
}
