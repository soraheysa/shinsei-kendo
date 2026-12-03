/**
 * The fighters' own SHC stake on a shiai.
 *
 * From `flatStakeFrom` on (Sò, 2026-12-03): the stake is a straight bet. The
 * loser pays the full stake; the winner receives it minus the win tax (8%),
 * which goes to the house. A draw moves nothing.
 *
 * Before that date the old "elo-stake" rule applies (bet x stakeScale x M x
 * (S - E), zero-sum), so bouts already settled keep the numbers they were paid.
 */
import { roundHalfAway } from "./round";
import type { ShcParams } from "./types";

export interface StakeResult { red: number; white: number; tax: number }

export function usesFlatStake(shc: ShcParams, playedOn: string): boolean {
  return !!shc.flatStakeFrom && playedOn >= shc.flatStakeFrom;
}

/** Winner's take on a flat stake, after the win tax. */
export function flatStakeWin(bet: number, winTax: number): { gain: number; tax: number } {
  const tax = Math.round(bet * winTax);
  return { gain: bet - tax, tax };
}

export function shiaiStake(shc: ShcParams, bet: number, playedOn: string, sRed: 0 | 0.5 | 1, expectedRed: number, M: number): StakeResult {
  if (!bet) return { red: 0, white: 0, tax: 0 };
  if (usesFlatStake(shc, playedOn)) {
    if (sRed === 0.5) return { red: 0, white: 0, tax: 0 };
    const { gain, tax } = flatStakeWin(bet, shc.winTax ?? 0);
    return sRed === 1 ? { red: gain, white: -bet, tax } : { red: -bet, white: gain, tax };
  }
  const red = roundHalfAway(bet * shc.stakeScale * M * (sRed - expectedRed));
  return { red, white: -red, tax: 0 };
}

export interface StakeCfg { flat: boolean; winTax: number }

/** What the fighters' own stake does, in one line. */
export function stakeOutcome(stake: number, cfg: StakeCfg, currency: string): string {
  if (!stake) return "No stake: Elo only.";
  if (!cfg.flat) return `Stake ${stake} ${currency}, scaled by the Elo estimate.`;
  const tax = Math.round(stake * cfg.winTax);
  return `Win: +${stake - tax} ${currency} (${stake} minus ${tax} tax) · Lose: −${stake} ${currency} · Draw: nothing moves`;
}
