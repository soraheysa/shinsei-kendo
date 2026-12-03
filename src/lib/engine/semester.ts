/**
 * Semesters (Sò, 2026-12-03): board members (L3+) set each semester's dates.
 * The current semester drives the SHC calendar:
 *  - semester income is due from its start date (once per semester);
 *  - a whole semester without a bout wipes a balance (decay.wipeAfterDays);
 *  - buy-backs get harder within the same semester (buyBack.windowDays).
 * Elo seasons are separate and unaffected.
 */
import type { RuleSet } from "./types";

export interface Semester { id: string; name: string; startsOn: string; endsOn: string }

const DAY = 86_400_000;
export const semesterDays = (s: Semester) => Math.round((Date.parse(s.endsOn) - Date.parse(s.startsOn)) / DAY) + 1;

export function sortSemesters(list: Semester[]): Semester[] {
  return [...list].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

export function currentSemester(list: Semester[], today: string): Semester | null {
  return sortSemesters(list).find((s) => s.startsOn <= today && today <= s.endsOn) ?? null;
}

export function nextSemester(list: Semester[], today: string): Semester | null {
  return sortSemesters(list).find((s) => s.startsOn > today) ?? null;
}

/** Problems with a semester list, or null if it is fine. */
export function validateSemesters(list: Semester[]): string | null {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  for (const s of list) {
    if (!s.name.trim()) return "Every semester needs a name.";
    if (!re.test(s.startsOn) || !re.test(s.endsOn)) return `${s.name}: pick both dates.`;
    if (s.endsOn < s.startsOn) return `${s.name}: the end date is before the start date.`;
    if (semesterDays(s) > 366) return `${s.name}: a semester can't be longer than a year.`;
  }
  const sorted = sortSemesters(list);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].startsOn <= sorted[i - 1].endsOn) return `${sorted[i - 1].name} and ${sorted[i].name} overlap.`;
  const names = new Set(list.map((s) => s.name.trim().toLowerCase()));
  if (names.size !== list.length) return "Two semesters have the same name.";
  return null;
}

export const incomeMemo = (s: Semester) => `Semester income · ${s.name}`;

/** Rules with the current semester's length applied to decay wipe and buy-back window. */
export function applySemester(rules: RuleSet, today: string): RuleSet {
  const cur = currentSemester(rules.semesters ?? [], today);
  if (!cur) return rules;
  const days = semesterDays(cur);
  return {
    ...rules,
    shc: {
      ...rules.shc,
      decay: rules.shc.decay ? { ...rules.shc.decay, wipeAfterDays: days } : null,
      buyBack: { ...rules.shc.buyBack, windowDays: days },
    },
  };
}

/** Today's date in the club's time zone (Vietnam). */
export const clubToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
