/**
 * Special training (Sò, 2026-12-08). Pure rules, no I/O.
 *
 *  - Planning: bogu members vote on one-hour cells, Saturdays and Sundays only, 9 AM to 10 PM (club time, UTC+7).
 *  - BoT and above confirm a session (date, start, end inside that window).
 *  - Bogu members confirm attendance, then check in on the day. Check-in counts as activity for SHC decay.
 *  - Late = checked in more than 30 minutes after the start. Confirmed but never checked in = absent.
 *  - After the session's day ends, BoT and above review the list, excuse anyone, then approve:
 *    10 SHC per absence, 5 SHC per late, multiplied by 1.2 for each consecutive absence or late before it
 *    (reading chosen: the 1st miss in a row pays the base, the 2nd base × 1.2, the 3rd base × 1.44 ...).
 *    Arriving on time breaks the streak. An excused session neither adds to nor breaks it.
 */

export interface TrainingRules {
  /** SHC deducted for a confirmed member who never checked in. */
  absentFine: number;
  /** SHC deducted for checking in more than lateAfterMin minutes after the start. */
  lateFine: number;
  lateAfterMin: number;
  /** Multiplier applied for each earlier consecutive absence or late. */
  streakMultiplier: number;
  /** Check-in opens this many minutes before the start. */
  checkInOpensMin: number;
  /** Weekends shown on the planning calendar. */
  planWeeks: number;
}

export const TRAINING_DEFAULTS: TrainingRules = { absentFine: 10, lateFine: 5, lateAfterMin: 30, streakMultiplier: 1.2, checkInOpensMin: 60, planWeeks: 4 };

export const trainingRules = (r?: Partial<TrainingRules> | null): TrainingRules => ({ ...TRAINING_DEFAULTS, ...(r ?? {}) });

/** First and last start hour of a one-hour voting cell: 9:00 ... 21:00 (the last cell ends at 22:00). */
export const FIRST_HOUR = 9;
export const LAST_HOUR = 21;
export const DAY_END_HOUR = 22;
export const SLOT_HOURS = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);

const DAY = 86_400_000;
/** Club offset: Vietnam has no daylight saving. */
const OFFSET = "+07:00";

/** Day of week of a YYYY-MM-DD date (0 = Sunday). */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const isWeekend = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && [0, 6].includes(weekday(date));

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Saturdays and Sundays in the `weeks` weeks starting today (today included). */
export function planningDays(today: string, weeks: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const day = addDays(today, i);
    if (isWeekend(day)) out.push(day);
  }
  return out;
}

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? " AM" : " PM"}`;
export const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** "HH:MM" to minutes after midnight, or null. */
export function minutesOf(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

/** Problem with a session time, or null. Weekend only, inside 9:00 to 22:00. */
export function sessionProblem(date: string, start: string, end: string, today?: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Pick a date.";
  if (!isWeekend(date)) return "Special training is on Saturdays and Sundays only.";
  if (today && date < today) return "That day has passed.";
  const s = minutesOf(start), e = minutesOf(end);
  if (s === null || e === null) return "Pick a start and end time.";
  if (s < FIRST_HOUR * 60 || e > DAY_END_HOUR * 60) return "Sessions run between 9:00 AM and 10:00 PM.";
  if (e <= s) return "The end time must be after the start time.";
  return null;
}

/** The instant (ms) a club-time date and "HH:MM" happen. */
export const at = (date: string, time: string) => Date.parse(`${date}T${time.slice(0, 5)}:00${OFFSET}`);
/** The instant the session's day ends (midnight after it, club time). */
export const dayEnd = (date: string) => Date.parse(`${addDays(date, 1)}T00:00:00${OFFSET}`);

export interface SessionTime { heldOn: string; startsAt: string; endsAt: string }

export type CheckInWindow = "early" | "open" | "closed";
/** Check-in opens `checkInOpensMin` before the start and closes at the session end. */
export function checkInWindow(s: SessionTime, now: Date, r: TrainingRules = TRAINING_DEFAULTS): CheckInWindow {
  const t = now.getTime();
  if (t < at(s.heldOn, s.startsAt) - r.checkInOpensMin * 60_000) return "early";
  if (t > at(s.heldOn, s.endsAt)) return "closed";
  return "open";
}

/** Review opens once the session's day has ended (Sò: "after that day end"). */
export const reviewOpen = (s: SessionTime, now: Date) => now.getTime() >= dayEnd(s.heldOn);

export type Outcome = "on_time" | "late" | "absent" | "excused";

/** What the record says, before any excuse. */
export function outcomeOf(s: SessionTime, checkedInAt: string | null, r: TrainingRules = TRAINING_DEFAULTS): Exclude<Outcome, "excused"> {
  if (!checkedInAt) return "absent";
  return Date.parse(checkedInAt) > at(s.heldOn, s.startsAt) + r.lateAfterMin * 60_000 ? "late" : "on_time";
}

export const isMiss = (o: Outcome | null | undefined) => o === "late" || o === "absent";

/**
 * Consecutive misses (absent or late) a member has just before a session, from their earlier reviewed
 * outcomes in time order. On time resets the count; excused is skipped.
 */
export function streakBefore(earlier: Outcome[]): number {
  let n = 0;
  for (const o of earlier) {
    if (o === "excused") continue;
    n = isMiss(o) ? n + 1 : 0;
  }
  return n;
}

/** SHC deducted for this outcome given `prior` consecutive misses before it. */
export function fineFor(o: Outcome, prior: number, r: TrainingRules = TRAINING_DEFAULTS): number {
  const base = o === "absent" ? r.absentFine : o === "late" ? r.lateFine : 0;
  if (!base) return 0;
  return Math.round(base * r.streakMultiplier ** prior);
}

/** Vote counts per "date|hour" cell. */
export function tally(votes: { slotOn: string; hour: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const v of votes) {
    const k = `${v.slotOn}|${v.hour}`;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/** Best runs of consecutive voted hours: for each day, the cells with the most votes. */
export function topCells(counts: Map<string, number>, limit = 5): { slotOn: string; hour: number; votes: number }[] {
  return [...counts.entries()]
    .map(([k, votes]) => { const [slotOn, h] = k.split("|"); return { slotOn, hour: Number(h), votes }; })
    .sort((a, b) => b.votes - a.votes || a.slotOn.localeCompare(b.slotOn) || a.hour - b.hour)
    .slice(0, limit);
}
