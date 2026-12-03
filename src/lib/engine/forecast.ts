/**
 * Live win probability for a bout, as a scoring race.
 *
 * Each side scores ippon as a Poisson process. The combined rate comes from
 * the club's own bouts (≈0.021 ippon/s, 142 sheet bouts Feb–Jun 2026) and is
 * split between the players by their Elo expectation. The state is walked
 * second by second to time-up, applying each side's rules (ippon value,
 * target, toriketsu still to come, banned targets, ½-ippon tiebreak).
 * In encho the first point wins.
 *
 * It is deliberately simple and transparent (MSc groundwork): the
 * calibration constants live here and can be fitted later.
 */
import type { Side, Strike } from "./live";
import { BASE_RULES, type BoutRules } from "./modifiers";

/** Ippon per second, both players together (club data). */
export const BASE_RATE = 0.0214;
/** Share of ippon by target in club data (men, kote, dō, tsuki). */
export const TARGET_SHARE: Record<Strike, number> = { M: 0.72, K: 0.16, D: 0.11, T: 0.01 };
/** How strongly Elo expectation tilts who scores (1 = rate ratio equals E/(1−E)). */
export const SKEW = 1;

export interface Forecast { red: number; draw: number; white: number; /** Expected score for Aka: P(win) + ½·P(draw). */ expected: number }

export interface ForecastInput {
  /** Elo expectation for Aka (0..1). */
  eloExpected: number;
  rules: BoutRules;
  /** Points on the board now. */
  score?: Record<Side, number>;
  /** Toriketsu still to be applied per side. */
  toriketsuLeft?: Record<Side, number>;
  /** Seconds left in regulation (ignored in encho). */
  secondsLeft: number;
  encho?: boolean;
  /** Already decided. */
  winner?: Side | "draw" | null;
}

const PLAIN: BoutRules = { red: BASE_RULES, white: BASE_RULES };

export function scoringRates(eloExpected: number, rules: BoutRules): Record<Side, number> {
  const e = Math.min(0.99, Math.max(0.01, eloExpected));
  const wr = Math.pow(e, SKEW), ww = Math.pow(1 - e, SKEW);
  const usable = (s: Side) => 1 - rules[s].bannedTargets.reduce((a, t) => a + TARGET_SHARE[t], 0);
  return { red: BASE_RATE * (wr / (wr + ww)) * usable("red"), white: BASE_RATE * (ww / (wr + ww)) * usable("white") };
}

export function forecast(inp: ForecastInput): Forecast {
  const { rules } = inp;
  if (inp.winner) {
    const f = { red: inp.winner === "red" ? 1 : 0, draw: inp.winner === "draw" ? 1 : 0, white: inp.winner === "white" ? 1 : 0 };
    return { ...f, expected: f.red + f.draw / 2 };
  }
  const lam = scoringRates(inp.eloExpected, rules);
  const pr = 1 - Math.exp(-lam.red), pw = 1 - Math.exp(-lam.white); // per second
  const start = inp.score ?? { red: rules.red.headStart, white: rules.white.headStart };
  const tori = inp.toriketsuLeft ?? { red: rules.red.toriketsu, white: rules.white.toriketsu };
  // State: points + toriketsu left for each side. Small, so a Map is fine.
  type K = string;
  const key = (r: number, w: number, tr: number, tw: number) => `${r}|${w}|${tr}|${tw}`;
  let dist = new Map<K, number>([[key(start.red, start.white, tori.red, tori.white), 1]]);
  const out = { red: 0, draw: 0, white: 0 };
  const steps = inp.encho ? 900 : Math.max(0, Math.round(inp.secondsLeft));
  const settle = (r: number, w: number, p: number): boolean => {
    if (r >= rules.red.ipponToWin) { out.red += p; return true; }
    if (w >= rules.white.ipponToWin) { out.white += p; return true; }
    if (inp.encho && r !== w) { (r > w ? (out.red += p) : (out.white += p)); return true; }
    return false;
  };
  for (const [k, p] of dist) { const [r, w] = k.split("|").map(Number); if (settle(r, w, p)) dist.delete(k); }
  for (let t = 0; t < steps && dist.size; t++) {
    const next = new Map<K, number>();
    const add = (r: number, w: number, tr: number, tw: number, p: number) => {
      if (p <= 0 || settle(r, w, p)) return;
      const k = key(r, w, tr, tw);
      next.set(k, (next.get(k) ?? 0) + p);
    };
    for (const [k, p] of dist) {
      const [r, w, tr, tw] = k.split("|").map(Number);
      // Red scores (or loses it to toriketsu), white scores, or nothing happens.
      add(tr > 0 ? r : r + rules.red.ipponValue, w, Math.max(0, tr - 1), tw, p * pr);
      add(r, tw > 0 ? w : w + rules.white.ipponValue, tr, Math.max(0, tw - 1), p * pw);
      add(r, w, tr, tw, p * (1 - pr - pw));
    }
    dist = next;
  }
  // Time-up: compare points; a ½-ippon head start breaks a level score.
  for (const [k, p] of dist) {
    const [r, w] = k.split("|").map(Number);
    if (r !== w) (r > w ? (out.red += p) : (out.white += p));
    else if (rules.red.halfPoint !== rules.white.halfPoint) (rules.red.halfPoint ? (out.red += p) : (out.white += p));
    else out.draw += p;
  }
  const total = out.red + out.draw + out.white || 1;
  const f = { red: out.red / total, draw: out.draw / total, white: out.white / total };
  return { ...f, expected: f.red + f.draw / 2 };
}

/**
 * Elo expectation adjusted for buffs/nerfs: the plain Elo expectation shifted
 * by how much the modifiers move the pre-bout forecast. A buffed favourite
 * therefore gains less for winning; a nerfed player loses less for losing.
 * With no modifiers this returns the plain Elo expectation unchanged.
 */
export function adjustedExpected(eloExpected: number, rules: BoutRules, regulationSec: number): number {
  const withMods = forecast({ eloExpected, rules, secondsLeft: regulationSec }).expected;
  const plain = forecast({ eloExpected, rules: PLAIN, secondsLeft: regulationSec }).expected;
  return Math.min(0.99, Math.max(0.01, eloExpected + (withMods - plain)));
}
