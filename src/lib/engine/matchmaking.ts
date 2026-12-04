/**
 * Matchmaking (Sò, 2026-12-04). Members join queues (Ranked or Normal, individual or team, at a stake);
 * the queue pairs people with the closest Elo. A member can wait in several queues at once.
 */
export interface Seeker { id: string; rating: number }

/** Ranked matches need at least this many SHC per match (individual) or per player (team). */
export const RANKED_MIN_STAKE = 10;

/** The waiting member whose Elo is closest to mine (ties: who waited longest, i.e. first in the list). */
export function closestOpponent(me: Seeker, waiting: Seeker[]): Seeker | null {
  let best: Seeker | null = null;
  for (const w of waiting) if (w.id !== me.id && (!best || Math.abs(w.rating - me.rating) < Math.abs(best.rating - me.rating))) best = w;
  return best;
}

/** Me plus the 2n−1 waiting members closest to my Elo, or null if there aren't enough yet. */
export function teamGroup(me: Seeker, waiting: Seeker[], n: number): Seeker[] | null {
  const others = [...new Map(waiting.filter((w) => w.id !== me.id).map((w) => [w.id, w])).values()]
    .sort((a, b) => Math.abs(a.rating - me.rating) - Math.abs(b.rating - me.rating));
  if (others.length < 2 * n - 1) return null;
  return [me, ...others.slice(0, 2 * n - 1)];
}

/** Split 2n players into two even teams: snake draft by Elo (1st→A, 2nd,3rd→B, 4th,5th→A…). */
export function balanceTeams(players: Seeker[]): { red: Seeker[]; white: Seeker[] } {
  const sorted = [...players].sort((a, b) => b.rating - a.rating);
  const red: Seeker[] = [], white: Seeker[] = [];
  sorted.forEach((p, i) => ((i % 4 === 0 || i % 4 === 3) ? red : white).push(p));
  return { red, white };
}

/** Team pools must match: each side's total SHC is the same; Ranked needs ≥ 10 per player. */
export function poolProblem(red: string[], white: string[], pool: Record<string, number>, ranked: boolean, currency = "SHC"): string | null {
  for (const id of [...red, ...white]) {
    const v = pool[id] ?? 0;
    if (!Number.isInteger(v) || v < 0) return "Each share must be a whole number.";
    if (ranked && v < RANKED_MIN_STAKE) return `Ranked team matches need at least ${RANKED_MIN_STAKE} ${currency} from each player.`;
  }
  const sum = (ids: string[]) => ids.reduce((s, id) => s + (pool[id] ?? 0), 0);
  if (sum(red) !== sum(white)) return `The two pools must match (${sum(red)} vs ${sum(white)} ${currency}).`;
  return null;
}

/** Random pairing (Sò, 2026-12-04): any waiting member, not the closest Elo. `rand` is injectable for tests. */
export function randomOpponent(me: Seeker, waiting: Seeker[], rand: () => number = Math.random): Seeker | null {
  const others = waiting.filter((w) => w.id !== me.id);
  return others.length ? others[Math.floor(rand() * others.length)] : null;
}

/** Me plus 2n−1 random waiting members, split into two random teams (or null if not enough yet). */
export function randomTeams(me: Seeker, waiting: Seeker[], n: number, rand: () => number = Math.random): { red: Seeker[]; white: Seeker[] } | null {
  const others = [...new Map(waiting.filter((w) => w.id !== me.id).map((w) => [w.id, w])).values()];
  if (others.length < 2 * n - 1) return null;
  const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const all = shuffle([me, ...shuffle(others).slice(0, 2 * n - 1)]);
  return { red: all.slice(0, n), white: all.slice(n) };
}

/**
 * Uneven team matches (Sò, 2026-12-04: "1 vs many"). `base` is the per-player stake on the bigger side; the smaller
 * side puts in the same total, split evenly (any remainder on the first players). Pools always match.
 */
export function unevenShares(base: number, small: number, big: number): number[] {
  const total = base * big, each = Math.floor(total / small), extra = total - each * small;
  return Array.from({ length: small }, (_, i) => each + (i < extra ? 1 : 0));
}
/** What one player on a side of `mine` against `other` puts in (the most, if it doesn't split evenly). */
export const myShare = (base: number, mine: number, other: number) => (mine >= other ? base : unevenShares(base, mine, other)[0]);

/**
 * Me plus (a−1) teammates from people queued for the same shape, against b people queued for the mirror shape.
 * Elo mode takes those closest to my rating; random takes anyone. Never the same member twice.
 */
export function unevenTeams(me: Seeker, same: Seeker[], mirror: Seeker[], a: number, b: number, mode: "elo" | "random", rand: () => number = Math.random): { red: Seeker[]; white: Seeker[] } | null {
  const uniq = (l: Seeker[]) => [...new Map(l.filter((w) => w.id !== me.id).map((w) => [w.id, w])).values()];
  const order = (l: Seeker[]) => mode === "random"
    ? l.map((x) => [rand(), x] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1])
    : [...l].sort((p, q) => Math.abs(p.rating - me.rating) - Math.abs(q.rating - me.rating));
  const mates = order(uniq(same)).slice(0, a - 1);
  if (mates.length < a - 1) return null;
  const taken = new Set(mates.map((m) => m.id));
  const foes = order(uniq(mirror).filter((w) => !taken.has(w.id))).slice(0, b);
  if (foes.length < b) return null;
  return { red: [me, ...mates], white: foes };
}
