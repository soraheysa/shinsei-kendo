/**
 * Season reset (Sò, 2026-12-03). A season is one RMIT Vietnam semester
 * (about 4 months). Closing a season:
 *  - pays every member the next semester's SHC income,
 *  - pays an SHC bonus by the tier each member finished the season in
 *    (Tier.bonus; members need at least one bout that season),
 *  - gives the season titles (top member per title metric, ties share it;
 *    "manual" titles are picked by the board),
 *  - seasonal achievements start again (they count from the semester start).
 * Elo is not reset.
 */
import type { BoutLine, Standing } from "./replay";
import type { Tier } from "./types";
import type { ShcStats } from "./shcStats";

/**
 * What a title is won by (Sò, 2026-12-04: criteria grouped and adjustable by owner/admin).
 * `chance`: the W/D/L metrics can count only bouts where the member's pre-bout Elo win chance was under / over a %.
 * `target`: the ippon metric can count one strike only.
 */
export interface TitleMetric { key: string; label: string; group: "Elo" | "W/D/L" | "Ippon" | "Bouts" | "SHC" | "Board"; shc?: boolean; manual?: boolean; chance?: boolean; target?: boolean; hidden?: boolean }

export const TITLE_METRICS: TitleMetric[] = [
  { key: "rating", label: "Highest Elo at season end", group: "Elo" },
  { key: "peak", label: "Highest Elo reached in the season", group: "Elo" },
  { key: "gain", label: "Biggest Elo gain over the season", group: "Elo" },
  { key: "loss", label: "Biggest Elo loss over the season", group: "Elo" },
  { key: "wins", label: "Most wins", group: "W/D/L", chance: true },
  { key: "draws", label: "Most draws", group: "W/D/L", chance: true },
  { key: "losses", label: "Most losses", group: "W/D/L", chance: true },
  { key: "ippons", label: "Most ippon scored", group: "Ippon", target: true },
  { key: "bouts", label: "Most bouts", group: "Bouts" },
  { key: "fulltime", label: "Most drawn-out bouts (fought to the end of the timer)", group: "Bouts" },
  { key: "upsets", label: "Most wins with under 35% win chance", group: "W/D/L", hidden: true },
  // SHC (Sò, 2026-12-04): these don't need a bout in the season.
  { key: "shc_balance", label: "Highest SHC balance at season end", group: "SHC", shc: true },
  { key: "shc_earned", label: "Most SHC earned in the season", group: "SHC", shc: true },
  { key: "shc_spent", label: "Most SHC spent in the season", group: "SHC", shc: true },
  { key: "shc_bet_best", label: "Biggest single bet win", group: "SHC", shc: true },
  { key: "shc_bet_total", label: "Most SHC won from bets", group: "SHC", shc: true },
  { key: "shc_given", label: "Most SHC sent to other members", group: "SHC", shc: true },
  { key: "shc_donated", label: "Most SHC given to board quest funds", group: "SHC", shc: true },
  { key: "shc_purchases", label: "Most market purchases", group: "SHC", shc: true },
  { key: "manual", label: "Picked by the board", group: "Board", manual: true },
];
export const TITLE_TARGETS = [["men", "Men"], ["kote", "Kote"], ["do", "Dō"], ["tsuki", "Tsuki"]] as const;
export const titleMetricOf = (key: string) => TITLE_METRICS.find((m) => m.key === key);

/** `anytime`: a board-picked title the board can give at any time instead of at the season reset. */
export interface TitleDef {
  key: string; name: string; metric: string; enabled?: boolean; anytime?: boolean;
  /** W/D/L only: count bouts where the pre-bout win chance was under / over `pct` %. */
  chance?: { op: "under" | "over"; pct: number } | null;
  /** Ippon only: one strike (men, kote, do, tsuki); empty = all ippon. */
  target?: string | null;
  /** Instead of the top member only: everyone who reaches at least this value gets the title (Sò, 2026-12-04). */
  min?: number | null;
}

/** Plain-words description of a title's criterion, e.g. "Most wins with under 35% win chance". */
export function describeTitle(t: TitleDef): string {
  const m = titleMetricOf(t.metric);
  if (!m) return t.metric;
  const base = m.chance && t.chance ? `${m.label} with ${t.chance.op} ${t.chance.pct}% win chance` : m.target && t.target ? `Most ${TITLE_TARGETS.find(([k]) => k === t.target)?.[1] ?? t.target} ippon scored` : m.label;
  if (m.manual || t.min == null) return base;
  return `${titleMinLabel(t.metric)}: ${t.min} or more${t.chance ? ` (win chance ${t.chance.op} ${t.chance.pct}%)` : ""}${t.target ? ` (${TITLE_TARGETS.find(([k]) => k === t.target)?.[1] ?? t.target} only)` : ""}`;
}

/** What a threshold counts, e.g. "Elo gained over the season". */
export const titleMinLabel = (metric: string) => ({
  rating: "Elo at season end", peak: "Highest Elo reached", gain: "Elo gained over the season", loss: "Elo lost over the season",
  wins: "Wins", draws: "Draws", losses: "Losses", ippons: "Ippon scored", bouts: "Bouts", fulltime: "Drawn-out bouts", upsets: "Wins with under 35% win chance",
  shc_balance: "SHC balance at season end", shc_earned: "SHC earned", shc_spent: "SHC spent", shc_bet_best: "SHC won on one bet", shc_bet_total: "SHC won from bets",
  shc_given: "SHC sent to other members", shc_donated: "SHC given to board quest funds", shc_purchases: "Market purchases",
} as Record<string, string>)[metric] ?? metric;

export const DEFAULT_TITLES: TitleDef[] = [
  { key: "champion", name: "Season Champion", metric: "rating" },
  { key: "rising", name: "Rising Star", metric: "gain" },
  { key: "warrior", name: "Warrior of the Season", metric: "wins" },
  { key: "everpresent", name: "Ever-present", metric: "bouts" },
  { key: "sharpshooter", name: "Sharpshooter", metric: "ippons" },
  { key: "slayer", name: "Giant Slayer", metric: "wins", chance: { op: "under", pct: 35 } },
  { key: "spirit", name: "Spirit of Shinsei", metric: "manual" },
  { key: "taikai", name: "Taikai Medallist", metric: "manual", anytime: true },
  { key: "t_richest", name: "Daimyō of Coin", metric: "shc_balance" },
  { key: "t_earner", name: "Koban Collector", metric: "shc_earned" },
  { key: "t_spender", name: "Big Spender", metric: "shc_spent" },
  { key: "t_jackpot", name: "Jackpot", metric: "shc_bet_best" },
  { key: "t_bookie", name: "Bane of the Bookmaker", metric: "shc_bet_total" },
  { key: "t_giver", name: "Open Hand", metric: "shc_given" },
  { key: "t_patron", name: "Guild Patron", metric: "shc_donated" },
  { key: "t_shopper", name: "Market Regular", metric: "shc_purchases" },
];

export const activeTitles = (list?: TitleDef[]) => (list?.length ? list : DEFAULT_TITLES).filter((t) => t.enabled !== false);
/** Titles given at the season reset (not the anytime ones). */
export const seasonTitles = (list?: TitleDef[]) => activeTitles(list).filter((t) => !(t.metric === "manual" && t.anytime));

export type TitleAward = { season: string; seasonName: string; title: string; titleName: string; member: string };
/** Stable id of an award, used when a member picks the title to show. */
export const awardId = (a: TitleAward) => `${a.season}:${a.title}`;

/** The title a member chose to show next to their name, if they still hold it. */
export function shownTitle(awards: TitleAward[] | undefined, shown: Record<string, string> | undefined, member: string): string | null {
  const pick = shown?.[member];
  if (!pick) return null;
  return (awards ?? []).find((a) => a.member === member && awardId(a) === pick)?.titleName ?? null;
}

export function validateTitles(list: TitleDef[]): string | null {
  const keys = new Set<string>();
  for (const t of list) {
    if (!t.name.trim()) return "Every title needs a name.";
    if (!t.key || keys.has(t.key)) return `Duplicate id for ${t.name}.`;
    keys.add(t.key);
    if (!titleMetricOf(t.metric)) return `${t.name}: pick how it is won.`;
    if (t.anytime && t.metric !== "manual") return `${t.name}: only board-picked titles can be given at any time.`;
    if (t.chance && !(t.chance.pct > 0 && t.chance.pct < 100)) return `${t.name}: the win chance must be between 1 and 99%.`;
    if (t.min != null && !(Number.isFinite(t.min) && t.min > 0)) return `${t.name}: the amount must be above 0.`;
    if (t.target && !TITLE_TARGETS.some(([k]) => k === t.target)) return `${t.name}: pick men, kote, dō or tsuki.`;
  }
  return null;
}

/** Used when a stored tier has no bonus set (index = rank − 1). */
const FALLBACK_BONUS = [100, 80, 60, 40, 25, 10];
export const tierBonus = (t: Tier) => t.bonus ?? FALLBACK_BONUS[t.rank - 1] ?? 0;

export const tierFor = (tiers: Tier[], rating: number): Tier =>
  [...tiers].sort((a, b) => b.min - a.min).find((t) => rating >= t.min) ?? tiers[tiers.length - 1];

/** Rating at the end of `date` (later bouts excluded). */
export function ratingAt(st: Standing, date: string): number {
  const after = st.history.find((h) => h.playedOn > date);
  return after ? after.ratingBefore : st.rating;
}

export interface SeasonLine {
  id: string;
  name: string;
  bouts: number;
  wins: number;
  ippons: number;
  upsets: number;
  ratingStart: number;
  ratingEnd: number;
  gain: number;
  tier: Tier;
  bonus: number;
  /** The season's bouts, for title criteria. */
  history: BoutLine[];
  /** SHC over the season, for the SHC titles (filled in by the caller). */
  shc?: ShcStats;
}

export function seasonLine(st: Standing, tiers: Tier[], startsOn: string, endsOn: string): SeasonLine {
  const h = st.history.filter((x) => x.playedOn >= startsOn && x.playedOn <= endsOn);
  const ratingEnd = Math.round(ratingAt(st, endsOn));
  const first = st.history.find((x) => x.playedOn >= startsOn);
  const ratingStart = Math.round(first && first.playedOn <= endsOn ? first.ratingBefore : ratingEnd);
  const tier = tierFor(tiers, ratingEnd);
  return {
    id: st.id, name: st.name, bouts: h.length,
    wins: h.filter((x) => x.result === "W").length,
    ippons: h.reduce((n, x) => n + x.ipponsFor, 0),
    upsets: h.filter((x) => x.result === "W" && x.expected < 0.35).length,
    ratingStart, ratingEnd, gain: ratingEnd - ratingStart, tier,
    bonus: h.length > 0 ? tierBonus(tier) : 0,
    history: h,
  };
}

/** Winners of each automatic title (members with at least one bout; ties share). */
export function titleWinners(titles: TitleDef[], lines: SeasonLine[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of titles) {
    if (t.metric === "manual") continue;
    // Bout titles need a bout in the season; SHC titles don't.
    const active = titleMetricOf(t.metric)?.shc ? lines.filter((l) => !!l.shc) : lines.filter((l) => l.bouts > 0);
    const val = (l: SeasonLine) => titleValue(t, l);
    if (t.min != null) { out[t.key] = active.filter((l) => val(l) >= t.min!).map((l) => l.id); continue; }
    const best = Math.max(...active.map(val));
    out[t.key] = active.length && best > 0 ? active.filter((l) => val(l) === best).map((l) => l.id) : [];
  }
  return out;
}

/** A member's score for a title's criterion over the season (higher wins). */
export function titleValue(t: TitleDef, l: SeasonLine): number {
  const h = l.history;
  const chance = (x: BoutLine) => !t.chance || (t.chance.op === "under" ? x.expected * 100 < t.chance.pct : x.expected * 100 > t.chance.pct);
  const count = (r: "W" | "D" | "L") => h.filter((x) => x.result === r && chance(x)).length;
  switch (t.metric) {
    case "rating": return l.ratingEnd;
    case "peak": return Math.round(Math.max(l.ratingStart, ...h.map((x) => x.ratingAfter)));
    case "gain": return l.gain;
    case "loss": return -l.gain;
    case "wins": return count("W");
    case "draws": return count("D");
    case "losses": return count("L");
    case "ippons": return t.target ? h.reduce((n, x) => n + (x.strikes?.[t.target as "men"] ?? 0), 0) : l.ippons;
    case "bouts": return l.bouts;
    case "fulltime": return h.filter((x) => x.fullTime).length;
    case "upsets": return l.upsets;
    case "shc_balance": return l.shc?.balance ?? 0;
    case "shc_earned": return l.shc?.earned ?? 0;
    case "shc_spent": return l.shc?.spent ?? 0;
    case "shc_bet_best": return l.shc?.betBest ?? 0;
    case "shc_bet_total": return l.shc?.betTotal ?? 0;
    case "shc_given": return l.shc?.given ?? 0;
    case "shc_donated": return l.shc?.donated ?? 0;
    case "shc_purchases": return l.shc?.purchases ?? 0;
    default: return 0;
  }
}
