/**
 * Achievements (Sò, 2026-12-03). Most are derived from data the app already
 * keeps (bouts, bets, challenges), so nothing is stored and the whole history
 * counts. Admins edit the catalog (dojos.rules.achievements): each achievement
 * picks a metric and three thresholds (bronze, silver, gold). "manual"
 * achievements are awarded by hand (dojos.rules.achievementAwards).
 */
import type { Standing } from "./replay";
import type { Tier } from "./types";
import { shcSeries, type ShcBetWin, type ShcMove } from "./shcStats";

export type Medal = "bronze" | "silver" | "gold";
export const MEDALS: Medal[] = ["bronze", "silver", "gold"];

export interface MetricDef {
  key: string;
  /** Shown after the number, e.g. "bouts fought". */
  unit: string;
  /** "count" totals, "best" record so far, "tier" peak tier rank (lower is better), "odds" best odds, "manual" given by hand. */
  kind: "count" | "best" | "tier" | "odds" | "manual";
}

export const METRICS: MetricDef[] = [
  { key: "bouts", unit: "bouts fought", kind: "count" },
  { key: "wins", unit: "wins", kind: "count" },
  { key: "draws", unit: "draws", kind: "count" },
  { key: "ippons", unit: "ippon scored", kind: "count" },
  { key: "streak", unit: "wins in a row", kind: "best" },
  { key: "wall", unit: "bouts in a row without conceding an ippon", kind: "best" },
  { key: "marathon", unit: "bouts in one day", kind: "best" },
  { key: "upset", unit: "wins with under 35% win chance", kind: "count" },
  { key: "nihon", unit: "2–0 wins", kind: "count" },
  { key: "men", unit: "men ippon", kind: "count" },
  { key: "kote", unit: "kote ippon", kind: "count" },
  { key: "do", unit: "dō ippon", kind: "count" },
  { key: "tsuki", unit: "tsuki ippon", kind: "count" },
  { key: "elo", unit: "peak Elo", kind: "best" },
  { key: "climber", unit: "peak tier (tier number, 1 = top)", kind: "tier" },
  { key: "challenger", unit: "challenges sent", kind: "count" },
  { key: "punter", unit: "bets won", kind: "count" },
  { key: "longshot", unit: "best winning odds", kind: "odds" },
  // Quests (Sò, 2026-12-04)
  { key: "quests", unit: "quests completed", kind: "count" },
  { key: "quest_stamina", unit: "stamina quests completed", kind: "count" },
  { key: "quest_chore", unit: "club chores completed", kind: "count" },
  { key: "quest_donation", unit: "donation quests completed", kind: "count" },
  { key: "bounty_hunter", unit: "bounties collected", kind: "count" },
  { key: "wanted", unit: "bounties posted on you", kind: "count" },
  { key: "quest_giver", unit: "quests posted (on the board)", kind: "count" },
  // Events (Sò, 2026-12-15)
  { key: "events", unit: "club events attended", kind: "count" },
  // SHC (Sò, 2026-12-04)
  { key: "shc_peak", unit: "SHC highest balance", kind: "best" },
  { key: "shc_earned", unit: "SHC earned", kind: "count" },
  { key: "shc_spent", unit: "SHC spent", kind: "count" },
  { key: "shc_bet_best", unit: "SHC won on a single bet", kind: "best" },
  { key: "shc_bet_total", unit: "SHC won from bets", kind: "count" },
  { key: "shc_given", unit: "SHC sent to other members", kind: "count" },
  { key: "shc_donated", unit: "SHC given to board quest funds", kind: "count" },
  { key: "shc_purchases", unit: "market purchases", kind: "count" },
  { key: "manual", unit: "awarded by the board", kind: "manual" },
];
export const metricOf = (key: string) => METRICS.find((m) => m.key === key);

export interface AchievementDef {
  key: string;
  name: string;
  group: string;
  metric: string;
  levels: [number, number, number];
  enabled?: boolean;
  /** Counts only the current season (semester) and starts again at each season reset. */
  seasonal?: boolean;
  /** SHC paid the first time a member reaches bronze, silver and gold (Sò, 2026-12-04). Missing = DEFAULT_UNLOCK_REWARDS. */
  rewards?: [number, number, number];
  /** Congratulation message on this achievement's decree (Sò, 2026-12-04). Empty = the club's default message. */
  message?: string;
  /** Per-medal overrides (bronze, silver, gold); an empty one falls back to `message`. */
  medalMessages?: [string, string, string];
}

/** The decree's default message. Placeholders: {member} {name} {medal} {feat} {group} {reward} {currency}. */
export const DEFAULT_DECREE_MESSAGE = "By order of the RMIT Shinsei Kendo Club, {member} is hereby honoured for {feat}. Congratulations, and keep swinging!";
export const DECREE_PLACEHOLDERS = ["member", "name", "medal", "feat", "group", "reward", "currency"] as const;
export type DecreeVars = Record<(typeof DECREE_PLACEHOLDERS)[number], string>;

/** The message for a medal: its own override, else the achievement's, else the club default, with placeholders filled in. */
export function decreeMessage(def: Pick<AchievementDef, "message" | "medalMessages">, medal: 1 | 2 | 3, vars: DecreeVars, clubDefault?: string | null): string {
  const t = def.medalMessages?.[medal - 1]?.trim() || def.message?.trim() || clubDefault?.trim() || DEFAULT_DECREE_MESSAGE;
  return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k as keyof DecreeVars] : m));
}

/** Default first-time unlock reward in SHC for bronze, silver, gold. */
export const DEFAULT_UNLOCK_REWARDS: [number, number, number] = [10, 25, 50];
export const rewardsOf = (def: AchievementDef): [number, number, number] => def.rewards ?? DEFAULT_UNLOCK_REWARDS;

/** Unlock rewards and decrees start with medals earned from this day; older medals are recorded quietly. */
export const UNLOCKS_FROM = "2026-12-04";

export interface UnlockRow { achievement: string; medal: 1 | 2 | 3; reward: number; baseline: boolean }

/**
 * Medals a member holds that aren't recorded yet (`have` = "key:medal"). A medal dated before UNLOCKS_FROM, or
 * with no date on the member's first check (totals and hand awards carry no date), is recorded as a quiet
 * baseline with no reward. Everything else is a first-time unlock that pays the achievement's reward.
 */
export function newUnlocks(earned: EarnedAchievement[], have: Set<string>, firstCheck: boolean, from = UNLOCKS_FROM): UnlockRow[] {
  const out: UnlockRow[] = [];
  for (const a of earned) {
    if (!a.medal) continue;
    const top = MEDALS.indexOf(a.medal) + 1;
    for (let lvl = 1; lvl <= top; lvl++) {
      if (have.has(`${a.def.key}:${lvl}`)) continue;
      const on = a.dates[lvl - 1];
      const baseline = on ? on < from : firstCheck;
      out.push({ achievement: a.def.key, medal: lvl as 1 | 2 | 3, reward: baseline ? 0 : Math.max(0, Math.round(rewardsOf(a.def)[lvl - 1] ?? 0)), baseline });
    }
  }
  return out;
}

export const DEFAULT_ACHIEVEMENTS: AchievementDef[] = [
  { key: "bouts", name: "Shiai regular", group: "Shiai", metric: "bouts", levels: [10, 25, 50], seasonal: true },
  { key: "wins", name: "Victor", group: "Shiai", metric: "wins", levels: [5, 15, 30], seasonal: true },
  { key: "streak", name: "On a roll", group: "Shiai", metric: "streak", levels: [3, 5, 8], seasonal: true },
  { key: "wall", name: "Iron wall", group: "Shiai", metric: "wall", levels: [3, 5, 8] },
  { key: "marathon", name: "Marathon day", group: "Shiai", metric: "marathon", levels: [3, 5, 8], seasonal: true },
  { key: "upset", name: "Giant slayer", group: "Shiai", metric: "upset", levels: [1, 3, 5], seasonal: true },
  { key: "nihon", name: "Nihon-gachi", group: "Technique", metric: "nihon", levels: [1, 5, 10] },
  { key: "men", name: "Men specialist", group: "Technique", metric: "men", levels: [5, 15, 30] },
  { key: "kote", name: "Kote specialist", group: "Technique", metric: "kote", levels: [5, 15, 30] },
  { key: "do", name: "Dō specialist", group: "Technique", metric: "do", levels: [3, 10, 20] },
  { key: "tsuki", name: "Tsuki specialist", group: "Technique", metric: "tsuki", levels: [1, 3, 5] },
  { key: "climber", name: "Climber", group: "Ladder", metric: "climber", levels: [4, 2, 1] },
  { key: "challenger", name: "Challenger spirit", group: "Community", metric: "challenger", levels: [1, 5, 10], seasonal: true },
  { key: "punter", name: "Sharp eye", group: "Community", metric: "punter", levels: [1, 5, 15], seasonal: true },
  { key: "longshot", name: "Long shot", group: "Community", metric: "longshot", levels: [3, 5, 8] },
  { key: "quests", name: "Adventurer", group: "Quests", metric: "quests", levels: [3, 10, 25], seasonal: true },
  { key: "quest_stamina", name: "Iron body", group: "Quests", metric: "quest_stamina", levels: [3, 10, 20] },
  { key: "quest_chore", name: "Dojo keeper", group: "Quests", metric: "quest_chore", levels: [3, 10, 20] },
  { key: "quest_donation", name: "Patron", group: "Quests", metric: "quest_donation", levels: [1, 3, 5] },
  { key: "bounty_hunter", name: "Bounty hunter", group: "Quests", metric: "bounty_hunter", levels: [1, 3, 5] },
  { key: "wanted", name: "Most wanted", group: "Quests", metric: "wanted", levels: [1, 3, 5] },
  { key: "quest_giver", name: "Quest giver", group: "Quests", metric: "quest_giver", levels: [1, 5, 10] },
  { key: "events", name: "Event-goer", group: "Community", metric: "events", levels: [1, 5, 15] },
  { key: "shc_peak", name: "Treasure hoard", group: "SHC", metric: "shc_peak", levels: [500, 1000, 2500] },
  { key: "shc_earned", name: "Coin earner", group: "SHC", metric: "shc_earned", levels: [200, 500, 1000], seasonal: true },
  { key: "shc_spent", name: "Big spender", group: "SHC", metric: "shc_spent", levels: [100, 300, 800], seasonal: true },
  { key: "shc_bet_best", name: "Jackpot", group: "SHC", metric: "shc_bet_best", levels: [50, 150, 400] },
  { key: "shc_bet_total", name: "House breaker", group: "SHC", metric: "shc_bet_total", levels: [100, 300, 800], seasonal: true },
  { key: "shc_given", name: "Open hand", group: "SHC", metric: "shc_given", levels: [50, 200, 500] },
  { key: "shc_donated", name: "Guild patron", group: "SHC", metric: "shc_donated", levels: [20, 100, 300] },
  { key: "shc_purchases", name: "Market regular", group: "SHC", metric: "shc_purchases", levels: [3, 10, 25] },
];
/** Kept for older imports. */
export const ACHIEVEMENTS = DEFAULT_ACHIEVEMENTS;

export const activeAchievements = (catalog?: AchievementDef[]) => (catalog?.length ? catalog : DEFAULT_ACHIEVEMENTS).filter((a) => a.enabled !== false);

/** Problems with an edited catalog, or null. */
export function validateCatalog(list: AchievementDef[]): string | null {
  const keys = new Set<string>();
  for (const a of list) {
    if (!a.name.trim()) return "Every achievement needs a name.";
    if (!a.key || keys.has(a.key)) return `Duplicate id for ${a.name}.`;
    keys.add(a.key);
    const m = metricOf(a.metric);
    if (!m) return `${a.name}: pick what it counts.`;
    if (m.kind === "manual") continue;
    if (a.levels.some((x) => !Number.isFinite(x) || x <= 0)) return `${a.name}: thresholds must be above 0.`;
    const [b, s, g] = a.levels;
    if (m.kind === "tier" ? !(b >= s && s >= g) : !(b <= s && s <= g)) return `${a.name}: ${m.kind === "tier" ? "tier numbers must go down from bronze to gold (1 is the top tier)" : "thresholds must go up from bronze to gold"}.`;
  }
  return null;
}

export interface EarnedAchievement {
  def: AchievementDef;
  metric: MetricDef;
  medal: Medal | null;
  /** Date each medal was reached (same order as MEDALS). */
  dates: (string | null)[];
  value: number;
  next: number | null;
}

export interface CommunityFacts {
  challengesSent: string[];
  betsWon: { on: string; odds: number }[];
  /** Confirmed quest completions (date and quest type), bounties posted on this member, quests they posted. */
  questsDone?: { on: string; category: string }[];
  bountiesOn?: string[];
  questsPosted?: string[];
  /** Days of club events checked in to (one per event, events whose type counts toward the achievement). */
  eventsAttended?: string[];
  /** The member's SHC ledger moves (date order) and bet profits, for the SHC achievements. */
  shc?: { moves: ShcMove[]; bets: ShcBetWin[] };
  /** Manual medals for this member: achievement key → 1..3. */
  awards?: Record<string, number>;
}

type Series = [string, number][];

/**
 * `seasonStart` (YYYY-MM-DD): seasonal achievements count only from that date.
 * Without it they count the whole history.
 */
export function computeAchievements(st: Standing, tiers: Tier[], facts: CommunityFacts, catalog: AchievementDef[] = DEFAULT_ACHIEVEMENTS, seasonStart?: string | null): EarnedAchievement[] {
  const all = measure(st, tiers, facts);
  const season = seasonStart && catalog.some((a) => a.seasonal) ? measure(st, tiers, facts, seasonStart) : all;
  return catalog.map((def) => rate(def, def.seasonal ? season : all, facts));
}

type Measured = { series: Record<string, Series>; totals: Record<string, number>; peak: number; rankOf: (r: number) => number };

function measure(st: Standing, tiers: Tier[], facts: CommunityFacts, since?: string): Measured {
  const history = since ? st.history.filter((h) => h.playedOn >= since) : st.history;
  const series: Record<string, Series> = {};
  const push = (k: string, d: string, v: number) => (series[k] ??= []).push([d, v]);
  let bouts = 0, wins = 0, draws = 0, ippons = 0, streak = 0, wall = 0, upsets = 0, nihon = 0;
  const day = new Map<string, number>();
  let peak = history[0]?.ratingBefore ?? (since ? st.rating : st.history[0]?.ratingBefore ?? st.rating);
  const rankOf = (rating: number) => [...tiers].sort((a, b) => b.min - a.min).find((t) => rating >= t.min)?.rank ?? tiers.length;
  for (const h of history) {
    const d = h.playedOn;
    bouts++; push("bouts", d, bouts);
    if (h.result === "W") { wins++; push("wins", d, wins); }
    if (h.result === "D") { draws++; push("draws", d, draws); }
    if (h.ipponsFor) { ippons += h.ipponsFor; push("ippons", d, ippons); }
    streak = h.result === "W" ? streak + 1 : 0; push("streak", d, streak);
    wall = h.ipponsAgainst === 0 ? wall + 1 : 0; push("wall", d, wall);
    day.set(d, (day.get(d) ?? 0) + 1); push("marathon", d, day.get(d)!);
    if (h.result === "W" && h.expected < 0.35) { upsets++; push("upset", d, upsets); }
    if (h.result === "W" && h.ipponsFor >= 2 && h.ipponsAgainst === 0) { nihon++; push("nihon", d, nihon); }
    peak = Math.max(peak, h.ratingAfter);
    push("elo", d, Math.round(peak));
    push("climber", d, rankOf(peak));
  }
  facts.challengesSent.filter((d) => !since || d >= since).forEach((d, i) => push("challenger", d, i + 1));
  facts.betsWon.filter((b) => !since || b.on >= since).forEach((b, i) => { push("punter", b.on, i + 1); push("longshot", b.on, b.odds); });
  const inSeason = (on: string) => !since || on >= since;
  const done = (facts.questsDone ?? []).filter((q) => inSeason(q.on));
  done.forEach((q, i) => push("quests", q.on, i + 1));
  for (const [metric, cat] of [["quest_stamina", "stamina"], ["quest_chore", "chore"], ["quest_donation", "donation"], ["bounty_hunter", "bounty"]] as const)
    done.filter((q) => q.category === cat).forEach((q, i) => push(metric, q.on, i + 1));
  (facts.bountiesOn ?? []).filter(inSeason).forEach((on, i) => push("wanted", on, i + 1));
  (facts.questsPosted ?? []).filter(inSeason).forEach((on, i) => push("quest_giver", on, i + 1));
  (facts.eventsAttended ?? []).filter(inSeason).forEach((on, i) => push("events", on, i + 1));
  if (facts.shc) Object.assign(series, shcSeries(facts.shc.moves, facts.shc.bets, since));
  const strikes = (t: "men" | "kote" | "do" | "tsuki") => (since ? history.reduce((n, h) => n + (h.strikes?.[t] ?? 0), 0) : st.targets[t] ?? 0);
  const totals: Record<string, number> = { men: strikes("men"), kote: strikes("kote"), do: strikes("do"), tsuki: strikes("tsuki") };
  return { series, totals, peak, rankOf };
}

function rate(def: AchievementDef, { series, totals, peak, rankOf }: Measured, facts: CommunityFacts): EarnedAchievement {
  {
    const metric = metricOf(def.metric) ?? METRICS[0];
    if (metric.kind === "manual") {
      const got = Math.max(0, Math.min(3, facts.awards?.[def.key] ?? 0));
      return { def, metric, medal: got ? MEDALS[got - 1] : null, dates: [null, null, null], value: got, next: null };
    }
    const tier = metric.kind === "tier";
    const raw = series[metric.key] ?? [];
    // Best value reached by each point in time (lower is better for tiers).
    let best = tier ? Infinity : -Infinity;
    const s: Series = raw.map(([d, v]) => [d, (best = tier ? Math.min(best, v) : Math.max(best, v))]);
    const value = metric.key in totals ? totals[metric.key] : tier ? (s.at(-1)?.[1] ?? rankOf(peak)) : (s.at(-1)?.[1] ?? 0);
    const reached = (lvl: number) => (tier ? value <= lvl : value >= lvl);
    const dates = def.levels.map((lvl) => (reached(lvl) && !(metric.key in totals) ? s.find(([, v]) => (tier ? v <= lvl : v >= lvl))?.[0] ?? null : null));
    const got = def.levels.filter(reached).length;
    return { def, metric, medal: got ? MEDALS[got - 1] : null, dates, value, next: got < 3 ? def.levels[got] : null };
  }
}

export const medalPoints = (m: Medal | null) => (m === "gold" ? 3 : m === "silver" ? 2 : m === "bronze" ? 1 : 0);
