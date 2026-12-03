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
import type { Standing } from "./replay";
import type { Tier } from "./types";

export interface TitleMetric { key: string; label: string; manual?: boolean }

export const TITLE_METRICS: TitleMetric[] = [
  { key: "rating", label: "Highest Elo at season end" },
  { key: "gain", label: "Biggest Elo gain over the season" },
  { key: "wins", label: "Most wins in the season" },
  { key: "bouts", label: "Most bouts in the season" },
  { key: "ippons", label: "Most ippon scored in the season" },
  { key: "upsets", label: "Most wins with under 35% win chance" },
  { key: "manual", label: "Picked by the board", manual: true },
];
export const titleMetricOf = (key: string) => TITLE_METRICS.find((m) => m.key === key);

/** `anytime`: a board-picked title the board can give at any time instead of at the season reset. */
export interface TitleDef { key: string; name: string; metric: string; enabled?: boolean; anytime?: boolean }

export const DEFAULT_TITLES: TitleDef[] = [
  { key: "champion", name: "Season Champion", metric: "rating" },
  { key: "rising", name: "Rising Star", metric: "gain" },
  { key: "warrior", name: "Warrior of the Season", metric: "wins" },
  { key: "everpresent", name: "Ever-present", metric: "bouts" },
  { key: "sharpshooter", name: "Sharpshooter", metric: "ippons" },
  { key: "slayer", name: "Giant Slayer", metric: "upsets" },
  { key: "spirit", name: "Spirit of Shinsei", metric: "manual" },
  { key: "taikai", name: "Taikai Medallist", metric: "manual", anytime: true },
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
  };
}

/** Winners of each automatic title (members with at least one bout; ties share). */
export function titleWinners(titles: TitleDef[], lines: SeasonLine[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const active = lines.filter((l) => l.bouts > 0);
  for (const t of titles) {
    if (t.metric === "manual") continue;
    const val = (l: SeasonLine) => (t.metric === "rating" ? l.ratingEnd : (l[t.metric as keyof SeasonLine] as number));
    const best = Math.max(...active.map(val));
    out[t.key] = active.length && best > 0 ? active.filter((l) => val(l) === best).map((l) => l.id) : [];
  }
  return out;
}
