/**
 * Core domain types for the Shinsei Challengers engine.
 * The engine is pure TypeScript (no database, no React) so it can be unit
 * tested, re-run with different parameters for research, and reused by any dojo.
 */

export type Side = "red" | "white";
export type Outcome = "red" | "white" | "draw";

/** Score marks as written on a kendo scoresheet: M, K, D, T (men/kote/do/tsuki),
 *  circled variants (Ⓜ Ⓚ Ⓓ Ⓣ) for the first ippon, H/Ⓗ for hansoku-awarded ippon,
 *  and ▲/△ triangle marks. */
export type IpponMark = string;

export interface MatchRecord {
  id: string;
  /** ISO date (YYYY-MM-DD) */
  playedOn: string;
  /** Monotonic order within the day (record order). */
  seq: number;
  red: string; // player id
  white: string; // player id
  redMarks: IpponMark[];
  whiteMarks: IpponMark[];
  /** Elapsed seconds when the bout ended, null if unknown. */
  durationSec: number | null;
  encho: boolean;
  /** SHC each side stakes on the bout. 0 = friendly. */
  bet: number;
  /** Tier numbers written on the legacy sheet (used only for legacy parity). */
  legacyRedTier?: number | null;
  legacyWhiteTier?: number | null;
}

export interface Tier {
  /** 1 = highest */
  rank: number;
  name: string; // e.g. Challenger
  role: string; // training role, e.g. Dai Senpai
  /** Inclusive lower bound of the rating band. */
  min: number;
}

export interface EloParams {
  /** Rating given to a player with no history and no seed. */
  defaultRating: number;
  /** Logistic scale; 400 = classic Elo. */
  scale: number;
  /** K = kNumerator / (N + kOffset) + kFloor */
  kNumerator: number;
  kOffset: number;
  kFloor: number;
  /** Ippon factor table. */
  ipponFactor: {
    win20: number;
    win21: number;
    win10: number;
    winOther: number; // win with 0 ippons (hantei / fusensho)
    draw11: number;
    draw00: number;
  };
  /** Regulation bout length in seconds (Tmax). */
  regulationSec: number;
  /** Time weight W. */
  timeWeight: number;
}

export interface ShcParams {
  /** "elo-stake": delta = round(bet * stakeScale * M * (S - E)). Zero-sum. */
  mode: "elo-stake";
  stakeScale: number;
}

export interface RuleSet {
  elo: EloParams;
  shc: ShcParams;
  tiers: Tier[];
}
