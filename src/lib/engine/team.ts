/**
 * Team shiai: any X vs Y, in two formats.
 *  - positional: senpo vs senpo, jiho vs jiho … The shorter team's players
 *    fight more than one position in order, so 1 vs all also works.
 *    Most bout wins, then most ippon; still level → daihyosen (or a draw).
 *  - kachinuki (winner stays): the winner keeps fighting the next opponent;
 *    a draw eliminates both. The team that still has a fighter wins; if both
 *    run out together → daihyosen (or a draw).
 * Every bout is also an individual bout for Elo.
 */
import type { Side } from "./live";
import { resolveRules, type AppliedModifier, type BoutRules } from "./modifiers";

export type TeamFormat = "positional" | "kachinuki";

/** Label of the representative bout (also stored as its team position). */
export const DAIHYOSEN = "Daihyōsen";

export interface TeamSide { name: string; players: string[] }
export interface TeamPlan { format: TeamFormat; red: TeamSide; white: TeamSide; daihyosen: boolean }

export interface TeamBoutResult {
  red: string;
  white: string;
  label: string;
  winner: Side | "draw";
  ippons: Record<Side, number>;
  daihyosen?: boolean;
}

export interface NextBout { label: string; red: string; white: string; daihyosen: boolean }

export interface TeamStatus {
  done: boolean;
  winner: Side | "draw" | null;
  wins: Record<Side, number>;
  ippons: Record<Side, number>;
  next: NextBout | null;
  /** Kachinuki: who is still standing. */
  remaining: Record<Side, string[]>;
  reason: string;
}

const NAMES: Record<number, string[]> = {
  1: ["Taishō"],
  2: ["Senpō", "Taishō"],
  3: ["Senpō", "Chūken", "Taishō"],
  4: ["Senpō", "Jihō", "Fukushō", "Taishō"],
  5: ["Senpō", "Jihō", "Chūken", "Fukushō", "Taishō"],
  7: ["Senpō", "Jihō", "Gohō", "Chūken", "Sanpō", "Fukushō", "Taishō"],
};
export function positionNames(n: number): string[] {
  return NAMES[n] ?? Array.from({ length: n }, (_, i) => (i === n - 1 ? "Taishō" : `Position ${i + 1}`));
}

/** Pairings for a positional match. The shorter side repeats its order. */
export function positionalPairs(plan: TeamPlan): NextBout[] {
  const n = Math.max(plan.red.players.length, plan.white.players.length);
  const names = positionNames(n);
  const at = (list: string[], i: number) => list[i % list.length];
  return names.map((label, i) => ({ label, red: at(plan.red.players, i), white: at(plan.white.players, i), daihyosen: false }));
}

export function teamStatus(plan: TeamPlan, results: TeamBoutResult[]): TeamStatus {
  const regular = results.filter((r) => !r.daihyosen);
  const daihyo = results.find((r) => r.daihyosen);
  const wins = { red: 0, white: 0 }, ippons = { red: 0, white: 0 };
  for (const r of regular) {
    if (r.winner === "red") wins.red++; else if (r.winner === "white") wins.white++;
    ippons.red += r.ippons.red; ippons.white += r.ippons.white;
  }
  const lastOf = (s: Side) => plan[s].players[plan[s].players.length - 1];
  const daihyosenBout = (): NextBout => ({ label: DAIHYOSEN, red: lastOf("red"), white: lastOf("white"), daihyosen: true });
  const finish = (base: Omit<TeamStatus, "next" | "done" | "winner" | "reason">, winner: Side | "draw" | null, reason: string): TeamStatus => {
    if (winner === "draw" && plan.daihyosen) {
      if (daihyo && daihyo.winner !== "draw") return { ...base, done: true, winner: daihyo.winner, next: null, reason: "Won the daihyōsen" };
      return { ...base, done: false, winner: null, next: daihyosenBout(), reason: "Level: representative bout" };
    }
    return { ...base, done: winner != null, winner, next: null, reason };
  };

  if (plan.format === "positional") {
    const pairs = positionalPairs(plan);
    const remaining = { red: [] as string[], white: [] as string[] };
    if (regular.length < pairs.length) return { done: false, winner: null, wins, ippons, remaining, next: pairs[regular.length], reason: "" };
    const base = { wins, ippons, remaining };
    if (wins.red !== wins.white) return finish(base, wins.red > wins.white ? "red" : "white", "More bouts won");
    if (ippons.red !== ippons.white) return finish(base, ippons.red > ippons.white ? "red" : "white", "Level on wins, more ippon");
    return finish(base, "draw", "Level on wins and ippon");
  }

  // Kachinuki
  let ri = 0, wi = 0;
  for (const r of regular) {
    if (r.winner === "red") wi++;
    else if (r.winner === "white") ri++;
    else { ri++; wi++; }
  }
  const remaining = { red: plan.red.players.slice(ri), white: plan.white.players.slice(wi) };
  const base = { wins, ippons, remaining };
  const redOut = ri >= plan.red.players.length, whiteOut = wi >= plan.white.players.length;
  if (!redOut && !whiteOut)
    return { ...base, done: false, winner: null, next: { label: `Bout ${regular.length + 1}`, red: plan.red.players[ri], white: plan.white.players[wi], daihyosen: false }, reason: "" };
  if (redOut && whiteOut) return finish(base, "draw", "Both teams ran out together");
  return finish(base, redOut ? "white" : "red", "Last team standing");
}

/**
 * Rules for one bout of a team match. The daihyōsen is ippon shōbu: the first
 * point decides, so every side's target drops by one ippon (never below one).
 */
export function teamBoutRules(applied: AppliedModifier[] = [], daihyosen = false): BoutRules {
  const r = resolveRules(applied);
  if (!daihyosen) return r;
  return {
    red: { ...r.red, ipponToWin: Math.max(1, r.red.ipponToWin - 1) },
    white: { ...r.white, ipponToWin: Math.max(1, r.white.ipponToWin - 1) },
  };
}
