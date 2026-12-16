/**
 * Semester recap (Sò 2026-12-16): one member's season in numbers, for the recap page and share card.
 * Pure: everything comes in as plain rows, dates are "YYYY-MM-DD" club days.
 */
import type { BoutLine } from "./replay";

export type Target = "men" | "kote" | "do" | "tsuki";
export interface RecapInput {
  from: string;
  to: string;
  /** The member's full bout history from replay (any order). */
  history: BoutLine[];
  /** Ledger rows touching the member: amount > 0, `dir` from the member's side. */
  ledger: { on: string; amount: number; dir: "in" | "out" }[];
  /** Days the member checked in to practice, special training or an event (duplicates are fine). */
  checkIns: string[];
  /** Medal dates the member reached, with the achievement name. */
  medals: { name: string; medal: string; on: string }[];
  /** Rating at the start if they had no bout before the semester (their entry rating). */
  startRating: number;
  names: Map<string, string>;
}

export interface Recap {
  bouts: number; wins: number; draws: number; losses: number; winRate: number | null;
  eloStart: number; eloEnd: number; eloChange: number; peak: number;
  ippons: number; conceded: number; favourite: { target: Target; count: number } | null;
  bestWin: { opponent: string; on: string; chance: number } | null;
  longestStreak: number;
  topRival: { opponent: string; bouts: number; wins: number } | null;
  shcIn: number; shcOut: number;
  checkIns: number;
  medals: { name: string; medal: string; on: string }[];
}

const TARGETS: Target[] = ["men", "kote", "do", "tsuki"];
const inRange = (day: string, from: string, to: string) => day >= from && day <= to;

export function semesterRecap(x: RecapInput): Recap {
  const all = [...x.history].sort((a, b) => a.playedOn.localeCompare(b.playedOn));
  const lines = all.filter((b) => inRange(b.playedOn.slice(0, 10), x.from, x.to));
  const before = all.filter((b) => b.playedOn.slice(0, 10) < x.from).pop();
  const eloStart = lines[0]?.ratingBefore ?? before?.ratingAfter ?? x.startRating;
  const eloEnd = lines.length ? lines[lines.length - 1].ratingAfter : eloStart;
  const wins = lines.filter((b) => b.result === "W").length, draws = lines.filter((b) => b.result === "D").length;
  const counts = Object.fromEntries(TARGETS.map((t) => [t, lines.reduce((n, b) => n + (b.strikes?.[t] ?? 0), 0)])) as Record<Target, number>;
  const fav = TARGETS.reduce<{ target: Target; count: number } | null>((best, t) => (counts[t] > (best?.count ?? 0) ? { target: t, count: counts[t] } : best), null);
  // Best win = the win the rating gave the lowest chance (biggest upset).
  const best = lines.filter((b) => b.result === "W").sort((a, b) => a.expected - b.expected)[0];
  let streak = 0, longest = 0;
  for (const b of lines) { streak = b.result === "W" ? streak + 1 : 0; longest = Math.max(longest, streak); }
  const vs = new Map<string, { bouts: number; wins: number }>();
  for (const b of lines) { const v = vs.get(b.opponent) ?? { bouts: 0, wins: 0 }; v.bouts++; if (b.result === "W") v.wins++; vs.set(b.opponent, v); }
  const rival = [...vs.entries()].sort((a, b) => b[1].bouts - a[1].bouts || a[0].localeCompare(b[0]))[0];
  const ledger = x.ledger.filter((l) => inRange(l.on, x.from, x.to));
  return {
    bouts: lines.length, wins, draws, losses: lines.length - wins - draws,
    winRate: lines.length ? Math.round((wins / lines.length) * 100) : null,
    eloStart, eloEnd, eloChange: eloEnd - eloStart,
    peak: Math.max(eloStart, ...lines.map((b) => b.ratingAfter)),
    ippons: lines.reduce((n, b) => n + b.ipponsFor, 0), conceded: lines.reduce((n, b) => n + b.ipponsAgainst, 0),
    favourite: fav,
    bestWin: best ? { opponent: x.names.get(best.opponent) ?? "Opponent", on: best.playedOn.slice(0, 10), chance: Math.round(best.expected * 100) } : null,
    longestStreak: longest,
    topRival: rival && rival[1].bouts > 1 ? { opponent: x.names.get(rival[0]) ?? "Opponent", ...rival[1] } : null,
    shcIn: ledger.filter((l) => l.dir === "in").reduce((n, l) => n + l.amount, 0),
    shcOut: ledger.filter((l) => l.dir === "out").reduce((n, l) => n + l.amount, 0),
    checkIns: new Set(x.checkIns.filter((d) => inRange(d, x.from, x.to))).size,
    medals: x.medals.filter((m) => inRange(m.on, x.from, x.to)).sort((a, b) => a.on.localeCompare(b.on)),
  };
}
