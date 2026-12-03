/**
 * Pre-match estimate for a team match, built from each pairing's bout
 * estimate. Positional: count bout wins (ippon tiebreak ignored). Kachinuki:
 * exact walk over who is left. A level result goes to the daihyōsen when the
 * match has one (split by the bout-decided chances of the two teams' first
 * players), otherwise it is a draw.
 */
import type { Forecast } from "./forecast";
import { positionalPairs, type TeamPlan } from "./team";

type P3 = { red: number; draw: number; white: number };

export function teamForecast(plan: TeamPlan, pair: (red: string, white: string) => P3): Forecast {
  const R = plan.red.players.filter(Boolean), W = plan.white.players.filter(Boolean);
  let red = 0, white = 0, tie = 0;
  if (!R.length || !W.length) return { red: 0, draw: 1, white: 0, expected: 0.5 };
  if (plan.format === "positional") {
    // Distribution of (red wins − white wins).
    let dist = new Map<number, number>([[0, 1]]);
    for (const b of positionalPairs({ ...plan, red: { ...plan.red, players: R }, white: { ...plan.white, players: W } })) {
      const p = pair(b.red, b.white);
      const next = new Map<number, number>();
      for (const [d, q] of dist) {
        next.set(d + 1, (next.get(d + 1) ?? 0) + q * p.red);
        next.set(d, (next.get(d) ?? 0) + q * p.draw);
        next.set(d - 1, (next.get(d - 1) ?? 0) + q * p.white);
      }
      dist = next;
    }
    for (const [d, q] of dist) { if (d > 0) red += q; else if (d < 0) white += q; else tie += q; }
  } else {
    // Kachinuki: state (i, j) = index of the next red and white player.
    const memo = new Map<string, P3>();
    const walk = (i: number, j: number): P3 => {
      if (i >= R.length && j >= W.length) return { red: 0, draw: 1, white: 0 };
      if (i >= R.length) return { red: 0, draw: 0, white: 1 };
      if (j >= W.length) return { red: 1, draw: 0, white: 0 };
      const k = `${i},${j}`;
      const hit = memo.get(k);
      if (hit) return hit;
      const p = pair(R[i], W[j]);
      const a = walk(i, j + 1), b = walk(i + 1, j), c = walk(i + 1, j + 1);
      const r = {
        red: p.red * a.red + p.white * b.red + p.draw * c.red,
        draw: p.red * a.draw + p.white * b.draw + p.draw * c.draw,
        white: p.red * a.white + p.white * b.white + p.draw * c.white,
      };
      memo.set(k, r);
      return r;
    };
    const r = walk(0, 0);
    red = r.red; white = r.white; tie = r.draw;
  }
  if (plan.daihyosen && tie > 0) {
    const p = pair(R[0], W[0]);
    const s = p.red + p.white || 1;
    red += tie * (p.red / s); white += tie * (p.white / s); tie = 0;
  }
  return { red, draw: tie, white, expected: red + tie / 2 };
}
