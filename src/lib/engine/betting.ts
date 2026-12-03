/**
 * Spectator betting on a bout. "Pool first, house covers the rest" (Sò, 2026-12-03):
 *  - Every stake goes into escrow (the club bank) when the bet is placed.
 *  - Draw or void: every bet is refunded.
 *  - If the losing side has stakes, winners split that pot in proportion to
 *    their stakes, on top of getting their own stake back. No house edge.
 *  - If nobody backed the losing side, the house pays each winner at the odds
 *    quoted when they bet (from the pre-bout estimate, minus the house edge).
 *  - If nobody backed the winner, the losing stakes stay with the house.
 */
import type { Side } from "./live";
import type { Outcome } from "./types";

export interface BettingParams {
  enabled: boolean;
  /** Share the house keeps when it pays fixed odds (0.05 = 5%). */
  houseEdge: number;
  minStake: number;
  /** Most one member can stake on one bout, all bets together. */
  maxStake: number;
  /** Cap on house odds (decimal, stake included). */
  maxOdds: number;
}

export interface PlacedBet { id: string; member: string; side: Side; amount: number; odds: number }
export interface BetSettlement { id: string; member: string; payout: number; status: "won" | "lost" | "refunded" }

/** Decimal odds the house offers on a side with win probability p (draws refund). */
export function quoteOdds(p: number, params: BettingParams): number {
  const raw = (1 - params.houseEdge) / Math.max(p, 0.01);
  return Math.round(Math.min(params.maxOdds, Math.max(1.01, raw)) * 100) / 100;
}

/** Chance each side wins, given the bout is decided (draws are refunded). */
export function decisiveShares(f: { red: number; white: number }): Record<Side, number> {
  const t = f.red + f.white || 1;
  return { red: f.red / t, white: f.white / t };
}

export function poolTotals(bets: PlacedBet[]): Record<Side, number> {
  const t = { red: 0, white: 0 };
  for (const b of bets) t[b.side] += b.amount;
  return t;
}

export function settleBets(bets: PlacedBet[], outcome: Outcome | "void"): BetSettlement[] {
  if (outcome === "draw" || outcome === "void")
    return bets.map((b) => ({ id: b.id, member: b.member, payout: b.amount, status: "refunded" }));
  const pool = poolTotals(bets);
  const winPot = pool[outcome];
  const losePot = pool[outcome === "red" ? "white" : "red"];
  return bets.map((b) => {
    if (b.side !== outcome) return { id: b.id, member: b.member, payout: 0, status: "lost" };
    const payout = losePot > 0
      ? b.amount + Math.floor((b.amount / winPot) * losePot)
      : Math.round(b.amount * b.odds);
    return { id: b.id, member: b.member, payout, status: "won" };
  });
}
