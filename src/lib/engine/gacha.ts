/**
 * Gacha v2 (Sò, 2026-12-16; v1 2026-12-08). Pure rules, no I/O.
 *
 *  - One FREE pull per member per club day (Asia/Ho_Chi_Minh, resets at midnight), drawn from a lighter free table
 *    (my reading: a free pull on the paid table would print ~9 SHC a member a day). No punishments on the free pull.
 *  - Then unlimited PAID pulls: `cost` SHC each, or a bundle of `bundle.count` for `bundle.price`. A free pull
 *    ticket (won from the gacha) pays for one paid pull.
 *  - SHC prizes are GROSS amounts on top of the ticket. A curse takes more SHC, capped at what the member has left
 *    (like training fines), so a pull only needs its price in the wallet.
 *  - Prizes sit in tiers (punish < blank < common < uncommon < rare < epic < legend < mythic).
 *  - Two-step pity (Sò, 2026-12-16), counted over every pull (free and paid), carried across days:
 *      Rare: a Rare-or-better within every `rareEvery` pulls; when pity gives it, it is an ITEM (Sò: "rare -> item").
 *      Epic: normal odds until `epicSoftFrom` pulls since the last Epic+, then +`epicStep` a pull, certain at
 *      `epicHard`; when pity gives it, any Epic prize, item or SHC (Sò). Legendary and Mythic are never forced.
 *    Pity only lands on paid pulls (free pulls move the counters but draw from the free table).
 *  - Item prizes: buffs/nerfs go to shiaisha (bogu members); anyone else gets the SHC `value`. Other items
 *    (hayasuburi pass) go to everyone. Skins: a random published skin the member doesn't own, else `value` SHC.
 *    Tickets: free pull tickets. Duty: hayasuburi reps owed at the next practice (honor system).
 *  - Secret prize: a new shinai, paid for by Sò in person.
 *  - Pulling is NOT activity for SHC decay.
 */

export type GachaPrizeKind = "shc" | "item" | "secret" | "ticket" | "skin" | "duty";
export type GachaTier = "punish" | "blank" | "common" | "uncommon" | "rare" | "epic" | "legend" | "mythic";
export const TIERS: GachaTier[] = ["punish", "blank", "common", "uncommon", "rare", "epic", "legend", "mythic"];
export const TIER_LABEL: Record<GachaTier, string> = { punish: "Punishment", blank: "Blank", common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legend: "Legendary", mythic: "Mythic" };
export const tierRank = (t?: string | null) => Math.max(0, TIERS.indexOf((t ?? "blank") as GachaTier));
const atLeast = (t: string | null | undefined, min: GachaTier) => tierRank(t) >= TIERS.indexOf(min);

export interface GachaItem { name: string; category: string; shopItemId?: string | null }

export interface GachaPrize {
  key: string;
  label: string;
  icon: string;
  kind: GachaPrizeKind;
  tier?: GachaTier;
  /** Chance weight; read as percent when the table adds up to 100. */
  weight: number;
  /** SHC prize: amount paid after the ticket (negative = a curse takes that much more). */
  prize: number;
  /** Item prize: one of these goes into the wallet inventory (picked at random). */
  items?: GachaItem[];
  /** Items: how many; tickets: how many tickets. */
  qty?: number;
  /** Item/skin/ticket prize: SHC worth (paid instead when the member can't get the thing). */
  value?: number;
  /** Duty: hayasuburi reps owed. */
  reps?: number;
}

export interface GachaPity { enabled: boolean; rareEvery: number; epicSoftFrom: number; epicStep: number; epicHard: number; show: boolean }

export interface GachaRules {
  /** 2 = gacha v2 (tiers, free pull, bundles, pity). A stored v1 table is ignored. */
  version: number;
  enabled: boolean;
  /** Price of one paid pull in SHC. */
  cost: number;
  bundle: { count: number; price: number };
  /** The daily free pull and its table. */
  free: { enabled: boolean; table: GachaPrize[] };
  pity: GachaPity;
  /** Kept for old callers: the balance needed for one paid pull. */
  minBalance: number;
  launchOn: string;
  popupDays: number;
  table: GachaPrize[];
}

const buff = (name: string): GachaItem => ({ name, category: "buff" });
const nerf = (name: string): GachaItem => ({ name, category: "nerf" });

/** Paid table v4 (proposal 2026-12-16; amounts are placeholders Sò will set). */
export const GACHA_TABLE: GachaPrize[] = [
  { key: "curse", label: "Curse", icon: "💀", kind: "shc", tier: "punish", weight: 5, prize: -20 },
  { key: "curse2", label: "Big curse", icon: "☠️", kind: "shc", tier: "punish", weight: 1, prize: -40 },
  { key: "duty", label: "Hayasuburi duty", icon: "🥵", kind: "duty", tier: "punish", weight: 4, prize: 0, reps: 100 },
  { key: "blank", label: "Blank", icon: "🍂", kind: "shc", tier: "blank", weight: 24.98, prize: 0 },
  { key: "refund", label: "Half back", icon: "🪙", kind: "shc", tier: "common", weight: 18, prize: 5 },
  { key: "even", label: "Ticket back", icon: "⚖️", kind: "shc", tier: "common", weight: 12, prize: 10 },
  { key: "small", label: "Small win", icon: "🎋", kind: "shc", tier: "uncommon", weight: 8, prize: 15 },
  { key: "item_s", label: "Small scroll", icon: "📜", kind: "item", tier: "uncommon", weight: 5, prize: 0, qty: 1, value: 10, items: [buff("0.5 Ippon head start"), nerf("1 Hansoku"), nerf("No Tsuki count")] },
  { key: "ticket1", label: "Free pull ticket", icon: "🎟️", kind: "ticket", tier: "uncommon", weight: 4, prize: 0, qty: 1, value: 10 },
  { key: "good", label: "Good win", icon: "🎏", kind: "shc", tier: "rare", weight: 6, prize: 25 },
  { key: "item_m", label: "Scroll", icon: "📜", kind: "item", tier: "rare", weight: 4, prize: 0, qty: 1, value: 20, items: [buff("1 Ippon head start"), buff("Extra Life"), nerf("1 Toriketsu")] },
  { key: "haya_pass", label: "Hayasuburi pass", icon: "🧘", kind: "item", tier: "rare", weight: 3, prize: 0, qty: 5, value: 20, items: [{ name: "Skip hayasuburi", category: "haya_skip" }] },
  { key: "big", label: "Big win", icon: "🏮", kind: "shc", tier: "epic", weight: 2, prize: 50 },
  { key: "item_l", label: "Great scroll", icon: "🧧", kind: "item", tier: "epic", weight: 1.5, prize: 0, qty: 1, value: 30, items: [nerf("2 Hansoku"), nerf("No Dou count"), nerf("No Hiki count")] },
  { key: "skin", label: "Random skin", icon: "🎨", kind: "skin", tier: "epic", weight: 0.6, prize: 0, value: 60 },
  { key: "ticket3", label: "Lucky triple", icon: "🍀", kind: "ticket", tier: "epic", weight: 0.4, prize: 0, qty: 3, value: 30 },
  { key: "item_r", label: "Secret scroll", icon: "🐲", kind: "item", tier: "legend", weight: 0.4, prize: 0, qty: 1, value: 50, items: [nerf("No Men count"), nerf("No Kote count")] },
  { key: "huge", label: "Huge win", icon: "🐉", kind: "shc", tier: "legend", weight: 0.1, prize: 100 },
  { key: "jackpot", label: "Jackpot", icon: "🏆", kind: "shc", tier: "legend", weight: 0.02, prize: 200 },
  { key: "secret", label: "A new shinai", icon: "🌟", kind: "secret", tier: "mythic", weight: 0.000001, prize: 0 },
];

/** The daily free pull: lighter, no punishments, about 3.5 SHC a day on average. */
export const FREE_TABLE: GachaPrize[] = [
  { key: "f_blank", label: "Blank", icon: "🍂", kind: "shc", tier: "blank", weight: 60, prize: 0 },
  { key: "f_5", label: "Pocket coins", icon: "🪙", kind: "shc", tier: "common", weight: 20, prize: 5 },
  { key: "f_10", label: "Small purse", icon: "👛", kind: "shc", tier: "common", weight: 10, prize: 10 },
  { key: "f_scroll", label: "Small scroll", icon: "📜", kind: "item", tier: "uncommon", weight: 4, prize: 0, qty: 1, value: 10, items: [buff("0.5 Ippon head start"), nerf("1 Hansoku"), nerf("No Tsuki count")] },
  { key: "f_ticket", label: "Free pull ticket", icon: "🎟️", kind: "ticket", tier: "uncommon", weight: 4, prize: 0, qty: 1, value: 10 },
  { key: "f_25", label: "Good win", icon: "🎏", kind: "shc", tier: "rare", weight: 1.5, prize: 25 },
  { key: "f_50", label: "Big win", icon: "🏮", kind: "shc", tier: "epic", weight: 0.45, prize: 50 },
  { key: "f_jackpot", label: "Jackpot", icon: "🏆", kind: "shc", tier: "legend", weight: 0.05, prize: 200 },
];

export const PITY_DEFAULTS: GachaPity = { enabled: true, rareEvery: 10, epicSoftFrom: 35, epicStep: 0.05, epicHard: 50, show: true };

export const GACHA_DEFAULTS: GachaRules = {
  version: 2, enabled: true, cost: 10, bundle: { count: 5, price: 45 }, free: { enabled: true, table: FREE_TABLE }, pity: PITY_DEFAULTS,
  minBalance: 10, launchOn: "2026-12-08", popupDays: 10, table: GACHA_TABLE,
};

/** Rules from dojos.rules.gacha. A v1 table (no version) is replaced by the v2 defaults; on/off and launch carry over. */
export const gachaRules = (r?: Partial<GachaRules> | null): GachaRules => {
  const raw = r ?? {};
  if ((raw.version ?? 1) < 2) return { ...GACHA_DEFAULTS, enabled: raw.enabled ?? true, launchOn: raw.launchOn ?? GACHA_DEFAULTS.launchOn, popupDays: raw.popupDays ?? GACHA_DEFAULTS.popupDays };
  const m = { ...GACHA_DEFAULTS, ...raw };
  const table = m.table?.length ? m.table : GACHA_TABLE;
  return {
    ...m, table,
    bundle: { ...GACHA_DEFAULTS.bundle, ...(raw.bundle ?? {}) },
    free: { enabled: raw.free?.enabled ?? true, table: raw.free?.table?.length ? raw.free.table : FREE_TABLE },
    pity: { ...PITY_DEFAULTS, ...(raw.pity ?? {}) },
    minBalance: m.cost,
  };
};

const totalWeight = (t: GachaPrize[]) => t.reduce((s, p) => s + Math.max(0, p.weight), 0);

/** Chance of each prize, 0..1. */
export const chance = (t: GachaPrize[], p: GachaPrize) => {
  const w = totalWeight(t);
  return w > 0 ? Math.max(0, p.weight) / w : 0;
};

/** Item categories that only shiaisha (bogu members) can use. */
export const fighterOnly = (category: string) => category === "buff" || category === "nerf";

/** SHC paid after the ticket (negative = a curse). An item prize pays its value only to members who can't use it. */
export const payoutOf = (p: GachaPrize, usesItems = true) =>
  p.kind === "shc" ? p.prize : p.kind === "item" && !usesItems && (p.items ?? []).some((i) => fighterOnly(i.category)) ? (p.value ?? 0) : 0;

/** SHC worth of a prize before the ticket (items, skins and tickets at their value). Secret and duty count 0. */
export const grossValue = (p: GachaPrize) => (p.kind === "shc" ? p.prize : p.kind === "item" || p.kind === "skin" || p.kind === "ticket" ? (p.value ?? 0) : 0);

/** Net result after the ticket. */
export const netValue = (p: GachaPrize, cost: number) => grossValue(p) - cost;

/** Draw a prize from a uniform random number r in [0, 1). */
export function draw(t: GachaPrize[], r: number): GachaPrize {
  const w = totalWeight(t);
  let x = Math.min(Math.max(r, 0), 0.999999999) * w;
  for (const p of t) {
    const pw = Math.max(0, p.weight);
    if (x < pw) return p;
    x -= pw;
  }
  return t[t.length - 1];
}

/** Which item of an item prize, from a uniform r in [0, 1). */
export const pickItem = (p: GachaPrize, r: number): GachaItem | null => {
  const o = p.items ?? [];
  return o.length ? o[Math.min(o.length - 1, Math.floor(Math.max(0, r) * o.length))] : null;
};

// ---- Pity ----------------------------------------------------------------------------------------------------

export interface PityState { sinceRare: number; sinceEpic: number }

/** Pulls since the last Rare+ and Epic+, from a member's pull tiers, oldest first. */
export function pityState(tiers: (string | null | undefined)[]): PityState {
  let sinceRare = 0, sinceEpic = 0;
  for (const t of tiers) {
    sinceRare = atLeast(t, "rare") ? 0 : sinceRare + 1;
    sinceEpic = atLeast(t, "epic") ? 0 : sinceEpic + 1;
  }
  return { sinceRare, sinceEpic };
}

/** State after one more pull of tier t. */
export const stepPity = (s: PityState, t: string | null | undefined): PityState => ({
  sinceRare: atLeast(t, "rare") ? 0 : s.sinceRare + 1,
  sinceEpic: atLeast(t, "epic") ? 0 : s.sinceEpic + 1,
});

/** Chance of an Epic+ on the next pull, given the pity state. */
export function epicChance(t: GachaPrize[], p: GachaPity, s: PityState): number {
  const base = t.filter((x) => atLeast(x.tier, "epic")).reduce((a, x) => a + chance(t, x), 0);
  if (!p.enabled) return base;
  const n = s.sinceEpic + 1;
  if (n >= p.epicHard) return 1;
  return Math.min(1, base + Math.max(0, n - p.epicSoftFrom) * p.epicStep);
}

/** Pulls left until a guarantee (the next one counts as 1). */
export const pityLeft = (p: GachaPity, s: PityState) => ({ rare: Math.max(1, p.rareEvery - s.sinceRare), epic: Math.max(1, p.epicHard - s.sinceEpic) });

/**
 * One paid pull with pity, from two uniform random numbers.
 *  r1 < base Epic+ chance: a natural Epic-or-better (normal odds, Legendary and Mythic included).
 *  r1 < pity Epic chance: pity Epic (an Epic-tier prize, item or SHC).
 *  else, if the Rare guarantee is due: pity Rare (a Rare-tier item).
 *  else: a normal draw below Epic.
 */
export function drawWithPity(t: GachaPrize[], p: GachaPity, s: PityState, r1: number, r2: number): { prize: GachaPrize; pity: "rare" | "epic" | null } {
  if (!p.enabled) return { prize: draw(t, r1), pity: null };
  const high = t.filter((x) => atLeast(x.tier, "epic"));
  const base = high.reduce((a, x) => a + chance(t, x), 0);
  const pe = epicChance(t, p, s);
  if (r1 < base && high.length) return { prize: draw(high, r2), pity: null };
  if (r1 < pe) {
    const epics = t.filter((x) => x.tier === "epic" && x.weight > 0);
    if (epics.length) return { prize: draw(epics, r2), pity: "epic" };
  }
  const low = t.filter((x) => !atLeast(x.tier, "epic"));
  if (s.sinceRare + 1 >= p.rareEvery) {
    const rareItems = t.filter((x) => x.tier === "rare" && x.kind !== "shc" && x.weight > 0);
    const pool = rareItems.length ? rareItems : t.filter((x) => x.tier === "rare" && x.weight > 0);
    if (pool.length) return { prize: draw(pool, r2), pity: "rare" };
  }
  return { prize: draw(low.length ? low : t, r2), pity: null };
}

// ---- Stats -----------------------------------------------------------------------------------------------------

export interface GachaStats { ev: number; edge: number; winChance: number; evenChance: number; itemChance: number; sd: number; maxPayout: number }

/** Expected net per pull without pity, house edge (share of the ticket kept on average), chance to come out ahead. */
export function gachaStats(t: GachaPrize[], cost: number): GachaStats {
  const rows = t.filter((p) => p.kind !== "secret").map((p) => ({ c: chance(t, p), n: netValue(p, cost), g: grossValue(p), item: p.kind !== "shc" && p.kind !== "duty" }));
  const ev = rows.reduce((s, r) => s + r.c * r.n, 0);
  const sd = Math.sqrt(rows.reduce((s, r) => s + r.c * (r.n - ev) ** 2, 0));
  const sum = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((s, r) => s + r.c, 0);
  return {
    ev, edge: cost > 0 ? -ev / cost : 0, sd,
    winChance: sum((r) => r.n > 0), evenChance: sum((r) => r.n === 0), itemChance: sum((r) => r.item),
    maxPayout: Math.max(0, ...rows.map((r) => r.g)),
  };
}

/** Average SHC value back per paid pull with pity, and the share of pulls per tier (seeded simulation). */
export function simulatePity(t: GachaPrize[], p: GachaPity, n = 200_000, seed = 7): { avg: number; tiers: Partial<Record<GachaTier, number>>; pityRare: number; pityEpic: number } {
  let x = seed >>> 0;
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
  let s: PityState = { sinceRare: 0, sinceEpic: 0 }, tot = 0, pr = 0, pe = 0;
  const tiers: Partial<Record<GachaTier, number>> = {};
  for (let i = 0; i < n; i++) {
    const { prize, pity } = drawWithPity(t, p, s, rnd(), rnd());
    tot += grossValue(prize);
    const tier = prize.tier ?? "blank";
    tiers[tier] = (tiers[tier] ?? 0) + 1 / n;
    if (pity === "rare") pr++;
    if (pity === "epic") pe++;
    s = stepPity(s, tier);
  }
  return { avg: tot / n, tiers, pityRare: pr / n, pityEpic: pe / n };
}

/** Balance needed to pay for one paid pull (curses are capped at what is left). */
export const worstCase = (_t: GachaPrize[], cost: number) => cost;

/** Why a table can't be saved, or null. */
export function tableProblem(t: GachaPrize[], cost: number): string | null {
  if (!t.length) return "Add at least one prize.";
  if (!(cost > 0)) return "The ticket must cost more than 0.";
  const keys = new Set<string>();
  for (const p of t) {
    if (!p.key || keys.has(p.key)) return "Every prize needs its own key.";
    keys.add(p.key);
    if (!p.label.trim()) return "Every prize needs a name.";
    if (p.tier && !TIERS.includes(p.tier)) return `${p.label}: pick a tier.`;
    if (!(p.weight >= 0) || !Number.isFinite(p.weight)) return `${p.label}: the chance must be 0 or more.`;
    if (p.kind === "shc" && !Number.isInteger(p.prize)) return `${p.label}: the prize must be a whole number.`;
    if (p.kind === "item" && (!p.items?.length || p.items.some((i) => !i.name) || !((p.qty ?? 1) > 0))) return `${p.label}: name at least one item.`;
    if ((p.kind === "item" || p.kind === "skin" || p.kind === "ticket") && !(Number.isInteger(p.value ?? 0) && (p.value ?? 0) >= 0)) return `${p.label}: the SHC value must be a whole number.`;
    if (p.kind === "ticket" && !(Number.isInteger(p.qty ?? 1) && (p.qty ?? 1) > 0)) return `${p.label}: give at least one ticket.`;
    if (p.kind === "duty" && !((p.reps ?? 0) > 0)) return `${p.label}: set the hayasuburi reps.`;
  }
  if (totalWeight(t) <= 0) return "At least one prize needs a chance above 0.";
  return null;
}

/** Why pity settings can't be saved, or null. */
export function pityProblem(p: GachaPity): string | null {
  if (!p.enabled) return null;
  if (!(Number.isInteger(p.rareEvery) && p.rareEvery >= 2)) return "Rare pity must be 2 pulls or more.";
  if (!(Number.isInteger(p.epicHard) && p.epicHard >= 2)) return "Epic pity must be 2 pulls or more.";
  if (!(p.epicSoftFrom >= 0 && p.epicSoftFrom < p.epicHard)) return "Soft pity must start before the Epic guarantee.";
  if (!(p.epicStep >= 0 && p.epicStep <= 1)) return "The soft pity step must be between 0% and 100%.";
  return null;
}

const DAY = 86_400_000;
/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** Day number of the launch window (1-based) on `today`, or null outside it. */
export function popupDay(r: Pick<GachaRules, "enabled" | "launchOn" | "popupDays">, today: string): number | null {
  if (!r.enabled || !r.launchOn) return null;
  const n = daysBetween(r.launchOn, today);
  return n >= 0 && n < r.popupDays ? n + 1 : null;
}
