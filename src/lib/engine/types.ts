import type { StaminaTest } from "./stamina";
import type { EntryParams } from "./entry";
import type { BettingParams } from "./betting";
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
  /** Buffs/nerfs used in the bout (Shinsei Challengers marketplace). */
  modifiers?: import("./modifiers").AppliedModifier[];
  /** false = a Normal bout: recorded, but Elo doesn't move (Sò, 2026-12-04). */
  ranked?: boolean;
  /** Official result when it can't be read from the marks alone (e.g. ½-ippon tiebreak, ippon ×2). */
  outcome?: Outcome | null;
  /** Bout length in seconds; used to weigh modifiers in the expectation. */
  regulationSec?: number | null;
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
  /** Badge colour: challenger, diamond, platinum, gold, silver, bronze (defaults by name). */
  color?: string;
  /** SHC paid at the season reset to members who finish the season in this tier. */
  bonus?: number;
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
  /** "elo-stake": delta = round(bet * stakeScale * M * (S - E)). Zero-sum.
   *  Only used for bouts before flatStakeFrom. */
  mode: "elo-stake";
  stakeScale: number;
  /** From this date (YYYY-MM-DD) the stake is a flat bet: loser pays the stake,
   *  winner gets it minus winTax, the tax goes to the house. */
  flatStakeFrom?: string;
  /** Share of a won shiai stake paid to the house (0.08 = 8%). */
  winTax?: number;
  /** Credit given to every active member at the start of a semester. */
  semesterIncome: number;
  /** Extra semester income by board seat (highest seat counts). */
  seatBonus?: { member: number; deputy: number; cfo: number; head: number };
  /** Fee for posting a personal quest (0.05 = 5% of the reward). */
  questFee?: number;
  /** Share of each member-to-member transfer paid to the house (0.03 = 3%). */
  transferFee?: number;
  /** Congratulation bonus by step: "bogu" or a grade ("2kyu", "1dan" ...); 6 dan+ use "6dan" (Sò 2026-12-16). */
  promotionBonus?: Record<string, number>;
  /** Bogu rental fee per semester after getting bogu (index 0 = first semester). */
  boguRent?: number[];
  /** Credits expire this many days after they were earned (oldest spent first). null = off. */
  expiryDays: number | null;
  /** After graceDays without a bout, lose percentPerDay % of the balance per
   *  inactive day, compounding. The next bout stops it. null = off. */
  decay: { percentPerDay: number; graceDays: number; wipeAfterDays: number | null; startsOn?: string } | null;
  /** Buy-back when a balance hits 0: challenge gets harder with each buy-back in the window. */
  buyBack: { windowDays: number; levels: { challenge: string; reward: number }[] };
}

export interface CoachingParams {
  /** Radar chart axes, scored 1–10. */
  dimensions: string[];
  /** Physical / stamina stats a profile tracks. */
  bodyMetrics: { key: string; label: string; unit: string; higherIsBetter: boolean | null }[];
  /** Stamina log tests (Sò 2026-12-19, SQL 0035). Missing = DEFAULT_STAMINA_TESTS. */
  stamina?: StaminaTest[];
  /** Confirmed sessions averaged for the sustainable level. Default 5. */
  staminaWindow?: number;
}

export interface RecorderParams {
  hansokuReasons: string[];
  cancelReasons: string[];
  /** Old flat list, kept for stored rules. The recorder uses techniquesByTarget. */
  techniques: string[];
  /** Waza offered for each ippon target: M, K, D, T. */
  techniquesByTarget?: Record<string, string[]>;
  /** Bout lengths the recorder can choose from, seconds. */
  boutLengths: number[];
  /** Exact waza name → category and timing, overriding the built-in table (engine/tags.ts). */
  wazaTags?: Record<string, { category: "shikake" | "oji"; timing: "sen_sen_no_sen" | "sen_no_sen" | "go_no_sen" }>;
}

export interface RegistrationParams {
  /** RMIT email domains. "rmit" applicants (students / staff) must sign in with one. */
  studentDomains: string[];
  /** Applicants must enter an existing member's referral code. */
  requireReferralCode: boolean;
  /** Who may apply, and an optional fee paid by bank transfer (0 = no payment step). */
  memberTypes: { key: MemberType; label: string; fee: number }[];
  /** Currency of the membership fee, e.g. "VND". */
  feeCurrency: string;
  /** Where applicants send the fee. null = not set up yet (EMB collects it in person). */
  bank: { bankName: string; accountName: string; accountNumber: string; note: string } | null;
  /** SHC credited to the referrer when EMB approves someone they referred. */
  referralReward: number;
  /** SHC credited to the newcomer who used a referral code. */
  newcomerBonus: number;
  /** Bogu, shiaisha and entry Elo by verified grade for new members (engine/entry.ts). Missing = defaults. */
  entry?: EntryParams;
}

export type MemberType = "rmit" | "alumni" | "other";

export interface RuleSet {
  elo: EloParams;
  shc: ShcParams;
  tiers: Tier[];
  coaching: CoachingParams;
  recorder: RecorderParams;
  registration: RegistrationParams;
  betting: BettingParams;
  /** Achievement catalog edited on the Admin desk (engine/achievements.ts). Missing = defaults. */
  achievements?: { key: string; name: string; group: string; metric: string; levels: [number, number, number]; enabled?: boolean; seasonal?: boolean }[];
  /** Medals given by hand for "manual" achievements: achievement key → member id → 1..3. */
  achievementAwards?: Record<string, Record<string, number>>;
  /** Club default for the achievement decree message (Sò, 2026-12-04); see DEFAULT_DECREE_MESSAGE. */
  decreeMessage?: string;
  /** Semester calendar set by the board (engine/semester.ts). */
  semesters?: { id: string; name: string; startsOn: string; endsOn: string }[];
  /** Season titles catalog (engine/season.ts). */
  titles?: { key: string; name: string; metric: string; enabled?: boolean; anytime?: boolean; chance?: { op: "under" | "over"; pct: number } | null; target?: string | null; min?: number | null }[];
  /** Title each member chose to show next to their name: member id → index into titleAwards. */
  shownTitles?: Record<string, string>;
  /** Buff/nerf catalog edited by owner/admin (Sò, 2026-12-04); empty = built-in list (engine/modifiers.ts). */
  modifiers?: import("./modifiers").ModifierDef[];
  /** Named buff/nerf groups with a per-fighter limit (1 = OR). */
  modifierGroups?: import("./modifiers").ModifierGroup[];
  /** Custom icon per title key (Sò, 2026-12-04): an emoji, or an uploaded image's public URL. Set by Level 3+. */
  titleIcons?: Record<string, string>;
  /** Titles given at each season reset. */
  titleAwards?: { season: string; seasonName: string; title: string; titleName: string; member: string }[];
  /** Semester ids whose season reset has been run. */
  closedSeasons?: string[];
  /** Default achievement/title keys added after a club saved its own list, which an admin removed (kept out of the merge). */
  retiredDefaults?: string[];
  /** Links and small extras edited from the admin desk. */
  extras?: { kendoGameUrl?: string | null; kendoGameNote?: string | null };
  /** Terms & Charter page text edited at admin/terms (Sò 2026-12-16). Missing fields fall back to lib/charter.ts. */
  terms?: {
    appMd?: string; charterMd?: string;
    meta?: { title?: string; titleVi?: string; version?: string; status?: string; effective?: string };
    updatedAt?: string; updatedBy?: string;
  };
}
