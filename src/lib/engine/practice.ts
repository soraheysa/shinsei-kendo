/**
 * Regular practice check-in (Sò 2026-12-16).
 * Quick check-in opens on practice days (default Mon/Wed/Fri) from start to end (default 17:00-21:00,
 * club time = Vietnam), unless EMB or BoT have put that day on the off schedule.
 * Rules live in dojos.rules.practice; days use JS numbering (0 = Sunday).
 */
export type OffPeriod = { from: string; to: string; reason: string };
export interface PracticeRules { days: number[]; start: string; end: string; off: OffPeriod[] }

export const PRACTICE_DEFAULTS: PracticeRules = { days: [1, 3, 5], start: "17:00", end: "21:00", off: [] };
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function practiceRules(raw: Partial<PracticeRules> | undefined): PracticeRules {
  const r = raw ?? {};
  const days = Array.isArray(r.days) ? [...new Set(r.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : PRACTICE_DEFAULTS.days;
  const start = typeof r.start === "string" && HHMM.test(r.start) ? r.start : PRACTICE_DEFAULTS.start;
  const end = typeof r.end === "string" && HHMM.test(r.end) && r.end > start ? r.end : PRACTICE_DEFAULTS.end;
  const off = Array.isArray(r.off) ? r.off.filter((o) => o && DAY.test(o.from) && DAY.test(o.to) && o.to >= o.from).map((o) => ({ from: o.from, to: o.to, reason: String(o.reason ?? "") })) : [];
  return { days, start, end, off: off.sort((a, b) => a.from.localeCompare(b.from)) };
}

/** Club-time date ("YYYY-MM-DD"), time ("HH:MM") and weekday for an instant. */
export function clubClock(now: Date): { date: string; time: string; dow: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, dow: DAY_NAMES.indexOf(parts.weekday) };
}

export const offOn = (rules: PracticeRules, date: string): OffPeriod | null => rules.off.find((o) => o.from <= date && date <= o.to) ?? null;

const dowOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const addDays = (date: string, n: number) => { const t = new Date(`${date}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Is a practice scheduled on this date (a practice weekday and not on the off schedule)? */
export function isPracticeDay(rules: PracticeRules, date: string): boolean {
  return rules.days.includes(dowOf(date)) && !offOn(rules, date);
}

export type PracticeWindow =
  | { open: true; date: string; start: string; end: string }
  | { open: false; date: string; reason: "not_today" | "off" | "before" | "after"; off?: OffPeriod; start: string; end: string };

/** Whether quick check-in is open right now. */
export function practiceWindow(rules: PracticeRules, now: Date): PracticeWindow {
  const { date, time, dow } = clubClock(now);
  const base = { date, start: rules.start, end: rules.end };
  if (!rules.days.includes(dow)) return { ...base, open: false, reason: "not_today" };
  const off = offOn(rules, date);
  if (off) return { ...base, open: false, reason: "off", off };
  if (time < rules.start) return { ...base, open: false, reason: "before" };
  if (time >= rules.end) return { ...base, open: false, reason: "after" };
  return { ...base, open: true };
}

/** The next practice day on or after `from` (skips off days), within 60 days. */
export function nextPractice(rules: PracticeRules, from: string): string | null {
  if (!rules.days.length) return null;
  for (let i = 0; i < 60; i++) { const day = addDays(from, i); if (isPracticeDay(rules, day)) return day; }
  return null;
}

/** Upcoming practice dates that the off schedule cancels, for the schedule page. */
export function cancelledDays(rules: PracticeRules, from: string, days = 60): { date: string; reason: string }[] {
  const out: { date: string; reason: string }[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const off = rules.days.includes(dowOf(day)) ? offOn(rules, day) : null;
    if (off) out.push({ date: day, reason: off.reason });
  }
  return out;
}
