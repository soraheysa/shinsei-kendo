import type { EloParams } from "./types";

/** Expected score of A against B. */
export function expectedScore(ra: number, rb: number, scale = 400): number {
  return 1 / (1 + Math.pow(10, (rb - ra) / scale));
}

/** Dynamic K from number of rated matches already played. */
export function kFactor(n: number, p: EloParams): number {
  return p.kNumerator / (n + p.kOffset) + p.kFloor;
}

/** Ippon factor from the winner's / drawn scoreline. */
export function ipponFactor(winnerIppons: number, loserIppons: number, draw: boolean, p: EloParams): number {
  const f = p.ipponFactor;
  if (draw) return winnerIppons >= 1 ? f.draw11 : f.draw00;
  const w = Math.min(winnerIppons, 2);
  const l = Math.min(loserIppons, 1);
  if (w >= 2 && l === 0) return f.win20;
  if (w >= 2 && l >= 1) return f.win21;
  if (w === 1) return f.win10;
  return f.winOther;
}

/** Time factor: faster decisive wins count more. Draws, encho and unknown
 *  durations resolve to 1.0. */
export function timeFactor(durationSec: number | null, draw: boolean, encho: boolean, p: EloParams): number {
  if (draw || encho || durationSec == null || !Number.isFinite(durationSec)) return 1;
  const t = Math.min(Math.max(durationSec, 0), p.regulationSec);
  return 1 + ((p.regulationSec - t) / p.regulationSec) * p.timeWeight;
}

export interface EloUpdate {
  expected: number;
  k: number;
  multiplier: number;
  delta: number;
  after: number;
}

export function eloUpdate(
  rating: number,
  opponent: number,
  matchesPlayed: number,
  actual: 0 | 0.5 | 1,
  multiplier: number,
  p: EloParams,
  /** Expected score adjusted for buffs/nerfs; defaults to the plain Elo expectation. */
  expectedOverride?: number,
): EloUpdate {
  const expected = expectedOverride ?? expectedScore(rating, opponent, p.scale);
  const k = kFactor(matchesPlayed, p);
  const delta = k * multiplier * (actual - expected);
  return { expected, k, multiplier, delta, after: rating + delta };
}
