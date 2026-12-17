/**
 * Spectator betting on an upcoming bout, against the house (Sò, 2026-12-03):
 *  - Every stake goes into escrow (the club bank) when the bet is placed.
 *  - Odds come from the win probability of the side you back, fixed when you
 *    bet: odds = 1 / p (p = chance to win given the bout is decided, since
 *    draws are refunded), capped at maxOdds.
 *  - A winning bet gets its stake back plus the winnings, minus winTax (16%)
 *    of the winnings, which stays with the house.
 *  - Losing stakes stay with the house. Void: every bet is refunded.
 *  - Draw bets (Sò, 2026-12-03): priced from the draw chance. On a draw, draw
 *    bets win and red/white bets are refunded; otherwise draw bets lose.
 *  - New-player damper (Sò, 2026-12-17): when any fighter in the bout has
 *    fewer than newcomer.minBouts recorded ranked bouts, their Elo is still a
 *    guess, so the winnings part of every odd on that bout is cut to
 *    newcomer.factor (×4 becomes 1 + 3 × 0.25 = ×1.75). Fixed at bet time.
 */
import type { Side } from "./live";
import type { Outcome } from "./types";

export interface BettingParams {
  enabled: boolean;
  /** Share of the winnings paid to the house (0.16 = 16%). */
  winTax: number;
  minStake: number;
  /** Most one member can stake on one bout, all bets together. */
  maxStake: number;
  /** Cap on odds (decimal, stake included). */
  maxOdds: number;
  /** New-player damper: bouts with a fighter under minBouts ranked bouts pay factor × the usual winnings. */
  newcomer?: { minBouts: number; factor: number };
}

export type BetSide = Side | "draw";
export interface PlacedBet { id: string; member: string; side: BetSide; amount: number; odds: number }
export interface BetSettlement { id: string; member: string; payout: number; tax: number; status: "won" | "lost" | "refunded" }

/** Decimal odds for a side with win probability p (draws refund). damp (0-1] scales the winnings part. */
export function quoteOdds(p: number, params: Pick<BettingParams, "maxOdds">, damp = 1): number {
  const raw = Math.min(params.maxOdds, 1 / Math.max(p, 0.01));
  const odds = 1 + (raw - 1) * Math.min(1, Math.max(0, damp));
  return Math.round(Math.max(1.01, odds) * 100) / 100;
}

/**
 * Winnings factor for a bout: newcomer.factor when any fighter has fewer than
 * newcomer.minBouts ranked bouts, else 1. rankedBouts gives a member's count.
 */
export function betDamp(fighters: string[], rankedBouts: (id: string) => number, params: Pick<BettingParams, "newcomer">): number {
  const n = params.newcomer;
  if (!n || n.minBouts <= 0) return 1;
  return fighters.some((id) => rankedBouts(id) < n.minBouts) ? n.factor : 1;
}

/** What a winning bet pays: stake back + winnings - tax on the winnings. */
export function betReturn(amount: number, odds: number, winTax: number): { winnings: number; tax: number; payout: number } {
  const winnings = Math.floor(amount * (odds - 1));
  const tax = Math.round(winnings * winTax);
  return { winnings, tax, payout: amount + winnings - tax };
}

/** Chance each side wins, given the bout is decided (draws are refunded). */
export function decisiveShares(f: { red: number; white: number }): Record<Side, number> {
  const t = f.red + f.white || 1;
  return { red: f.red / t, white: f.white / t };
}

/** Chances used for odds: red/white given a decided bout (draws refund them), draw as is. */
export function betChances(f: { red: number; draw: number; white: number }): Record<BetSide, number> {
  return { ...decisiveShares(f), draw: f.draw };
}

export function poolTotals(bets: PlacedBet[]): Record<BetSide, number> {
  const t = { red: 0, white: 0, draw: 0 };
  for (const b of bets) t[b.side] += b.amount;
  return t;
}

export function settleBets(bets: PlacedBet[], outcome: Outcome | "void", winTax: number): BetSettlement[] {
  if (outcome === "void")
    return bets.map((b) => ({ id: b.id, member: b.member, payout: b.amount, tax: 0, status: "refunded" }));
  return bets.map((b) => {
    if (outcome === "draw" && b.side !== "draw") return { id: b.id, member: b.member, payout: b.amount, tax: 0, status: "refunded" };
    if (b.side !== outcome) return { id: b.id, member: b.member, payout: 0, tax: 0, status: "lost" };
    const r = betReturn(b.amount, b.odds, winTax);
    return { id: b.id, member: b.member, payout: r.payout, tax: r.tax, status: "won" };
  });
}
