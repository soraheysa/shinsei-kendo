/**
 * Achievements (Sò asked for a system on 2026-12-03). Everything is derived
 * from data the app already keeps (bouts, bets, challenges), so nothing is
 * stored and the whole history counts. Each achievement has three levels:
 * bronze, silver, gold. Badges only for now: no SHC reward yet.
 */
import type { Standing } from "./replay";
import type { Tier } from "./types";

export type Medal = "bronze" | "silver" | "gold";
export const MEDALS: Medal[] = ["bronze", "silver", "gold"];

export interface AchievementDef {
  key: string;
  name: string;
  group: "Shiai" | "Technique" | "Ladder" | "Community";
  /** What one unit means, e.g. "bouts fought". */
  unit: string;
  levels: [number, number, number];
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: "bouts", name: "Shiai regular", group: "Shiai", unit: "bouts fought", levels: [10, 25, 50] },
  { key: "wins", name: "Victor", group: "Shiai", unit: "wins", levels: [5, 15, 30] },
  { key: "streak", name: "On a roll", group: "Shiai", unit: "wins in a row", levels: [3, 5, 8] },
  { key: "wall", name: "Iron wall", group: "Shiai", unit: "bouts in a row without conceding an ippon", levels: [3, 5, 8] },
  { key: "marathon", name: "Marathon day", group: "Shiai", unit: "bouts in one day", levels: [3, 5, 8] },
  { key: "upset", name: "Giant slayer", group: "Shiai", unit: "wins with under 35% win chance", levels: [1, 3, 5] },
  { key: "nihon", name: "Nihon-gachi", group: "Technique", unit: "2–0 wins", levels: [1, 5, 10] },
  { key: "men", name: "Men specialist", group: "Technique", unit: "men ippon", levels: [5, 15, 30] },
  { key: "kote", name: "Kote specialist", group: "Technique", unit: "kote ippon", levels: [5, 15, 30] },
  { key: "do", name: "Dō specialist", group: "Technique", unit: "dō ippon", levels: [3, 10, 20] },
  { key: "tsuki", name: "Tsuki specialist", group: "Technique", unit: "tsuki ippon", levels: [1, 3, 5] },
  { key: "climber", name: "Climber", group: "Ladder", unit: "peak tier (Gold, Diamond, Challenger)", levels: [4, 2, 1] },
  { key: "challenger", name: "Challenger spirit", group: "Community", unit: "challenges sent", levels: [1, 5, 10] },
  { key: "punter", name: "Sharp eye", group: "Community", unit: "bets won", levels: [1, 5, 15] },
  { key: "longshot", name: "Long shot", group: "Community", unit: "best winning odds (×3, ×5, ×8)", levels: [3, 5, 8] },
];

export interface EarnedAchievement {
  def: AchievementDef;
  /** Highest medal reached, or null if not yet. */
  medal: Medal | null;
  /** Date each medal was reached (same order as MEDALS). */
  dates: (string | null)[];
  /** Current value, for progress bars. */
  value: number;
  /** Next threshold, or null at gold. */
  next: number | null;
}

export interface CommunityFacts {
  /** Challenge creation dates by this member, oldest first. */
  challengesSent: string[];
  /** Winning bets by this member: date and odds, oldest first. */
  betsWon: { on: string; odds: number }[];
}

/**
 * Value series: [date, value] pairs in time order; value is the metric right
 * after that event (counts rise, "best so far" metrics never fall).
 */
type Series = [string, number][];

function bestSoFar(s: Series): Series {
  let best = -Infinity;
  return s.map(([d, v]) => [d, (best = Math.max(best, v))]);
}

export function computeAchievements(st: Standing, tiers: Tier[], facts: CommunityFacts): EarnedAchievement[] {
  const series: Record<string, Series> = {};
  const push = (k: string, d: string, v: number) => (series[k] ??= []).push([d, v]);
  let bouts = 0, wins = 0, streak = 0, wall = 0, upsets = 0, nihon = 0;
  const day = new Map<string, number>();
  const targets = { men: 0, kote: 0, do: 0, tsuki: 0 };
  let peak = st.history[0]?.ratingBefore ?? st.rating;
  const rankOf = (rating: number) => [...tiers].sort((a, b) => b.min - a.min).find((t) => rating >= t.min)?.rank ?? 99;
  for (const h of st.history) {
    const d = h.playedOn;
    bouts++; push("bouts", d, bouts);
    if (h.result === "W") { wins++; push("wins", d, wins); }
    streak = h.result === "W" ? streak + 1 : 0; push("streak", d, streak);
    wall = h.ipponsAgainst === 0 ? wall + 1 : 0; push("wall", d, wall);
    day.set(d, (day.get(d) ?? 0) + 1); push("marathon", d, day.get(d)!);
    if (h.result === "W" && h.expected < 0.35) { upsets++; push("upset", d, upsets); }
    if (h.result === "W" && h.ipponsFor >= 2 && h.ipponsAgainst === 0) { nihon++; push("nihon", d, nihon); }
    peak = Math.max(peak, h.ratingAfter);
    // Climber is ranked: smaller tier rank is better, so store the negative.
    push("climber", d, -rankOf(peak));
  }
  // Per-target ippon counts are only kept as totals on the standing.
  for (const k of Object.keys(targets) as (keyof typeof targets)[]) targets[k] = st.targets[k] ?? 0;
  facts.challengesSent.forEach((d, i) => push("challenger", d, i + 1));
  facts.betsWon.forEach((b, i) => { push("punter", b.on, i + 1); push("longshot", b.on, b.odds); });

  return ACHIEVEMENTS.map((def) => {
    const ranked = def.key === "climber";
    const isTarget = def.key in targets;
    const s = isTarget ? [] : bestSoFar(series[def.key] ?? []);
    const value = isTarget ? targets[def.key as keyof typeof targets] : ranked ? -(s.at(-1)?.[1] ?? -rankOf(peak)) : (s.at(-1)?.[1] ?? 0);
    const reached = (lvl: number) => (ranked ? value > 0 && value <= lvl : value >= lvl);
    const dates = def.levels.map((lvl) => {
      if (!reached(lvl)) return null;
      if (isTarget) return null;
      const hit = s.find(([, v]) => (ranked ? -v <= lvl : v >= lvl));
      return hit?.[0] ?? null;
    });
    const got = def.levels.filter(reached).length;
    return { def, medal: got ? MEDALS[got - 1] : null, dates, value, next: got < 3 ? def.levels[got] : null };
  });
}

export const medalPoints = (m: Medal | null) => (m === "gold" ? 3 : m === "silver" ? 2 : m === "bronze" ? 1 : 0);
