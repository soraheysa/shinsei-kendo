/**
 * Admin activity dashboard (Sò 2026-12-16): system-wide SHC and activity metrics over a date window.
 * Pure: the page hands in ledger rows, wallets, members and dated actions; nothing is stored.
 */

export type ActionKind = "bout" | "quest" | "practice" | "training" | "event" | "bet" | "gacha" | "market" | "transfer";

/** Weight of each action in the activity score (my reading, easy to change). */
export const ACTION_WEIGHT: Record<ActionKind, number> = { bout: 3, quest: 3, practice: 2, training: 2, event: 2, bet: 1, gacha: 1, market: 1, transfer: 1 };
export const ACTION_LABEL: Record<ActionKind, string> = { bout: "Bouts", quest: "Quests", practice: "Practice check-ins", training: "Special training", event: "Event check-ins", bet: "Bets", gacha: "Gacha pulls", market: "Market buys", transfer: "Transfers" };

export interface DashMove { from: string | null; to: string | null; amount: number; kind: string; /** Vietnam date YYYY-MM-DD */ on: string }
export interface DashAction { memberId: string; on: string; kind: ActionKind }
export interface DashPerson { id: string; name: string }

export interface DashInput {
  moves: DashMove[];
  /** Bank + board wallets: ledger accounts that are not people. */
  wallets: Set<string>;
  people: DashPerson[];
  actions: DashAction[];
  /** Inclusive window; null from = since the start. */
  from: string | null;
  to: string;
  today: string;
  /** Decay starts after this many days without activity. */
  decayAfter?: number;
}

export interface RankRow {
  id: string; name: string; score: number; activeDays: number; last: string | null;
  counts: Partial<Record<ActionKind, number>>; earned: number; spent: number; balance: number;
  /** Lifetime value: everything earned / spent up to the end of the window, whatever the period (opening balances excluded). */
  lifeEarned: number; lifeSpent: number;
}

const DAY = 86_400_000;
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Gini coefficient of non-negative values (0 = equal, 1 = one holds all). */
export function gini(values: number[]): number {
  const v = values.map((x) => Math.max(0, x)).sort((a, b) => a - b);
  const n = v.length, sum = v.reduce((s, x) => s + x, 0);
  if (n < 2 || sum === 0) return 0;
  let acc = 0;
  v.forEach((x, i) => { acc += (2 * (i + 1) - n - 1) * x; });
  return acc / (n * sum);
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b), m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Share of the total held by the top `frac` of holders. */
export function topShare(values: number[], frac = 0.1): number {
  const v = values.map((x) => Math.max(0, x)).sort((a, b) => b - a);
  const sum = v.reduce((s, x) => s + x, 0);
  if (!sum) return 0;
  const k = Math.max(1, Math.ceil(v.length * frac));
  return v.slice(0, k).reduce((s, x) => s + x, 0) / sum;
}

export function dashboard(i: DashInput) {
  const decayAfter = i.decayAfter ?? 14;
  const inWin = (on: string) => (!i.from || on >= i.from) && on <= i.to;
  const firstDay = i.from ?? [...i.moves.map((m) => m.on), ...i.actions.map((a) => a.on)].sort()[0] ?? i.to;
  const span = daysBetween(firstDay, i.to) + 1;
  const prevFrom = i.from ? addDays(i.from, -span) : null, prevTo = i.from ? addDays(i.from, -1) : null;
  const isPerson = (id: string | null) => !!id && !i.wallets.has(id);
  const peopleIds = new Set(i.people.map((p) => p.id));

  // Volume
  let total = 0, count = 0, prevTotal = 0, prevCount = 0, minted = 0, burned = 0, faucet = 0, sink = 0, p2p = 0;
  const byKind = new Map<string, { amount: number; count: number }>();
  const daily = new Map<string, { amount: number; count: number }>();
  const earned = new Map<string, number>(), spent = new Map<string, number>();
  const balance = new Map<string, number>();
  const lifeEarned = new Map<string, number>(), lifeSpent = new Map<string, number>();
  for (const m of i.moves) {
    if (m.on <= i.to) {
      if (m.to) balance.set(m.to, (balance.get(m.to) ?? 0) + m.amount);
      if (m.from) balance.set(m.from, (balance.get(m.from) ?? 0) - m.amount);
      if (isPerson(m.to) && m.kind !== "opening") lifeEarned.set(m.to!, (lifeEarned.get(m.to!) ?? 0) + m.amount);
      if (isPerson(m.from)) lifeSpent.set(m.from!, (lifeSpent.get(m.from!) ?? 0) + m.amount);
    }
    if (prevFrom && prevTo && m.on >= prevFrom && m.on <= prevTo) { prevTotal += m.amount; prevCount++; }
    if (!inWin(m.on)) continue;
    total += m.amount; count++;
    const k = byKind.get(m.kind) ?? { amount: 0, count: 0 }; k.amount += m.amount; k.count++; byKind.set(m.kind, k);
    const dd = daily.get(m.on) ?? { amount: 0, count: 0 }; dd.amount += m.amount; dd.count++; daily.set(m.on, dd);
    if (!m.from) minted += m.amount;
    if (!m.to) burned += m.amount;
    const fp = isPerson(m.from), tp = isPerson(m.to);
    if (fp && tp) p2p += m.amount;
    else if (tp) faucet += m.amount; // wallet or mint → person
    else if (fp) sink += m.amount; // person → wallet or burn
    // Opening balances are a starting grant, not earnings.
    if (tp && m.kind !== "opening") earned.set(m.to!, (earned.get(m.to!) ?? 0) + m.amount);
    if (fp) spent.set(m.from!, (spent.get(m.from!) ?? 0) + m.amount);
  }

  // Activity
  const last = new Map<string, string>();
  const days = new Map<string, Set<string>>();
  const counts = new Map<string, Partial<Record<ActionKind, number>>>();
  const mix = new Map<ActionKind, number>();
  const dailyActive = new Map<string, Set<string>>();
  for (const a of i.actions) {
    if (!peopleIds.has(a.memberId) || a.on > i.to) continue;
    if ((last.get(a.memberId) ?? "") < a.on) last.set(a.memberId, a.on);
    if (!inWin(a.on)) continue;
    (days.get(a.memberId) ?? days.set(a.memberId, new Set()).get(a.memberId)!).add(a.on);
    (dailyActive.get(a.on) ?? dailyActive.set(a.on, new Set()).get(a.on)!).add(a.memberId);
    const c = counts.get(a.memberId) ?? {}; c[a.kind] = (c[a.kind] ?? 0) + 1; counts.set(a.memberId, c);
    mix.set(a.kind, (mix.get(a.kind) ?? 0) + 1);
  }
  const activeWithin = (n: number) => i.people.filter((p) => { const l = last.get(p.id); return !!l && daysBetween(l, i.to) < n; }).length;

  const ranking: RankRow[] = i.people.map((p) => {
    const c = counts.get(p.id) ?? {};
    const score = (Object.keys(c) as ActionKind[]).reduce((s, k) => s + (c[k] ?? 0) * ACTION_WEIGHT[k], 0);
    return { id: p.id, name: p.name, score, activeDays: days.get(p.id)?.size ?? 0, last: last.get(p.id) ?? null, counts: c, earned: earned.get(p.id) ?? 0, spent: spent.get(p.id) ?? 0, balance: balance.get(p.id) ?? 0, lifeEarned: lifeEarned.get(p.id) ?? 0, lifeSpent: lifeSpent.get(p.id) ?? 0 };
  }).sort((a, b) => b.score - a.score || b.activeDays - a.activeDays || a.name.localeCompare(b.name));

  const activeInWin = ranking.filter((r) => r.score > 0).length;
  const bals = i.people.map((p) => balance.get(p.id) ?? 0);
  const earnings = i.people.map((p) => earned.get(p.id) ?? 0);
  const nets = i.people.map((p) => (earned.get(p.id) ?? 0) - (spent.get(p.id) ?? 0));
  const earners = earnings.filter((x) => x > 0);

  const series: { on: string; amount: number; count: number; active: number }[] = [];
  const seriesFrom = daysBetween(firstDay, i.to) > 89 ? addDays(i.to, -89) : firstDay;
  for (let d = seriesFrom; d <= i.to; d = addDays(d, 1)) series.push({ on: d, amount: daily.get(d)?.amount ?? 0, count: daily.get(d)?.count ?? 0, active: dailyActive.get(d)?.size ?? 0 });

  const atRisk = i.people.map((p) => ({ id: p.id, name: p.name, last: last.get(p.id) ?? null, idle: last.get(p.id) ? daysBetween(last.get(p.id)!, i.today) : null, balance: balance.get(p.id) ?? 0 }))
    .filter((r) => r.idle === null || r.idle >= decayAfter - 4)
    .sort((a, b) => (b.idle ?? 1e9) - (a.idle ?? 1e9));

  return {
    span,
    volume: { total, count, prevTotal, prevCount, change: prevFrom && prevTotal ? (total - prevTotal) / prevTotal : null, avgPerDay: total / span },
    byKind: [...byKind].map(([kind, v]) => ({ kind, ...v })).sort((a, b) => b.amount - a.amount),
    flows: { minted, burned, faucet, sink, p2p },
    supply: { circulating: bals.reduce((s, x) => s + Math.max(0, x), 0), wallets: [...i.wallets].map((id) => ({ id, balance: balance.get(id) ?? 0 })) },
    wealth: { mean: bals.length ? bals.reduce((s, x) => s + x, 0) / bals.length : 0, median: median(bals), gini: gini(bals), top10: topShare(bals, 0.1) },
    earnings: {
      avgPerMember: earnings.length ? earnings.reduce((s, x) => s + x, 0) / earnings.length : 0,
      avgPerActive: activeInWin ? ranking.filter((r) => r.score > 0).reduce((s, r) => s + r.earned, 0) / activeInWin : 0,
      median: median(earners), earners: earners.length, avgNet: nets.length ? nets.reduce((s, x) => s + x, 0) / nets.length : 0,
    },
    activity: { members: i.people.length, activeInWin, active7: activeWithin(7), active14: activeWithin(14), active30: activeWithin(30),
      mix: [...mix].map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n),
      avgDailyActive: series.length ? series.reduce((s, x) => s + x.active, 0) / series.length : 0 },
    series,
    ranking,
    lifetime: (() => {
      const e = i.people.map((p) => lifeEarned.get(p.id) ?? 0);
      return { avg: e.length ? e.reduce((s, x) => s + x, 0) / e.length : 0, median: median(e), top: [...ranking].sort((a, b) => b.lifeEarned - a.lifeEarned).slice(0, 10) };
    })(),
    atRisk,
  };
}
export type Dashboard = ReturnType<typeof dashboard>;
