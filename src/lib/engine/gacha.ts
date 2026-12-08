/**
 * Daily gacha (Sò, 2026-12-08). Pure rules, no I/O.
 *
 *  - Once per member per club day (Asia/Ho_Chi_Minh, resets at midnight), in the Quests area.
 *  - A pull costs a `cost` SHC ticket (to the Central Bank), then draws one prize by weight.
 *  - SHC prizes are GROSS amounts on top of the ticket (Sò, 2026-12-08): from -20 (a curse takes 20 more,
 *    net -30) to +150 (jackpot, net +140). Net = prize - ticket.
 *  - Item prizes (Sò, 2026-12-08): market buffs/nerfs for shiaisha players (my reading: members with bogu,
 *    the ones who can challenge and use them). One item is picked at random from the prize's options.
 *    Anyone else who lands on an item prize gets its SHC `value` instead, so the odds are the same for all.
 *  - A member needs at least `minBalance` SHC to pull, so the worst outcome is always payable.
 *  - Secret prize (Sò, 2026-12-08): a new shinai at 0.000001%, paid for by Sò in person (no SHC, no item row).
 *    Kept secret: only the owner/admin rates page names it; the launch teaser only hints at "an extremely
 *    valuable prize". The winner and the owners are told when it lands.
 *  - Pulling is NOT activity for SHC decay (my reading: otherwise 10 SHC a day would switch decay off).
 *  - Launch pop-up: once per club day for each member, for `popupDays` days from `launchOn`.
 */

export type GachaPrizeKind = "shc" | "item" | "secret";
export interface GachaItem { name: string; category: string; shopItemId?: string | null }

export interface GachaPrize {
  key: string;
  label: string;
  icon: string;
  kind: GachaPrizeKind;
  /** Chance weight; read as percent when the table adds up to 100. */
  weight: number;
  /** SHC prize: amount paid after the ticket (negative = a curse takes that much more). */
  prize: number;
  /** Item prize: one of these goes into the wallet inventory (picked at random). */
  items?: GachaItem[];
  qty?: number;
  /** Item prize: SHC value (market price). Paid in SHC to members who can't use the item; used for the maths. */
  value?: number;
}

export interface GachaRules {
  enabled: boolean;
  /** Ticket price in SHC. */
  cost: number;
  /** Balance needed to pull (covers the ticket and the worst curse). */
  minBalance: number;
  /** Launch day (YYYY-MM-DD, club time) for the pop-up window. */
  launchOn: string;
  /** Days, from launchOn, on which the pop-up shows once a day. */
  popupDays: number;
  table: GachaPrize[];
}

const buff = (name: string): GachaItem => ({ name, category: "buff" });
const nerf = (name: string): GachaItem => ({ name, category: "nerf" });

/**
 * Table v3 (Sò, 2026-12-08: Jackpot 0.01%, Huge win 0.1%, secret shinai 0.000001%). The odds freed from the
 * Jackpot and Huge win went to Small win, Good win and Big win, keeping the edge near the v2 level:
 * average -0.885 SHC per pull (8.9% house edge). Item values = market prices.
 */
export const GACHA_TABLE: GachaPrize[] = [
  { key: "curse", label: "Curse", icon: "💀", kind: "shc", weight: 5, prize: -20 },
  { key: "blank", label: "Blank", icon: "🍂", kind: "shc", weight: 27.09, prize: 0 },
  { key: "refund", label: "Half back", icon: "🪙", kind: "shc", weight: 19, prize: 5 },
  { key: "even", label: "Ticket back", icon: "⚖️", kind: "shc", weight: 13, prize: 10 },
  { key: "item_s", label: "Small scroll", icon: "📜", kind: "item", weight: 7, prize: 0, qty: 1, value: 10, items: [buff("0.5 Ippon head start"), nerf("1 Hansoku"), nerf("No Tsuki count")] },
  { key: "small", label: "Small win", icon: "🎋", kind: "shc", weight: 10, prize: 15 },
  { key: "good", label: "Good win", icon: "🎏", kind: "shc", weight: 8, prize: 25 },
  { key: "item_m", label: "Scroll", icon: "📜", kind: "item", weight: 4.5, prize: 0, qty: 1, value: 20, items: [buff("1 Ippon head start"), buff("Extra Life"), nerf("1 Toriketsu")] },
  { key: "item_l", label: "Great scroll", icon: "🧧", kind: "item", weight: 2.5, prize: 0, qty: 1, value: 30, items: [nerf("2 Hansoku"), nerf("No Dou count"), nerf("No Hiki count")] },
  { key: "big", label: "Big win", icon: "🏮", kind: "shc", weight: 3, prize: 50 },
  { key: "item_r", label: "Secret scroll", icon: "🐲", kind: "item", weight: 0.8, prize: 0, qty: 1, value: 50, items: [nerf("No Men count"), nerf("No Kote count")] },
  { key: "huge", label: "Huge win", icon: "🐉", kind: "shc", weight: 0.1, prize: 100 },
  { key: "jackpot", label: "Jackpot", icon: "🏆", kind: "shc", weight: 0.01, prize: 150 },
  { key: "secret", label: "A new shinai", icon: "🌟", kind: "secret", weight: 0.000001, prize: 0 },
];

export const GACHA_DEFAULTS: GachaRules = { enabled: true, cost: 10, minBalance: 30, launchOn: "2026-12-08", popupDays: 10, table: GACHA_TABLE };

export const gachaRules = (r?: Partial<GachaRules> | null): GachaRules => {
  const m = { ...GACHA_DEFAULTS, ...(r ?? {}) };
  return { ...m, table: m.table?.length ? m.table : GACHA_TABLE };
};

const totalWeight = (t: GachaPrize[]) => t.reduce((s, p) => s + Math.max(0, p.weight), 0);

/** Chance of each prize, 0..1. */
export const chance = (t: GachaPrize[], p: GachaPrize) => {
  const w = totalWeight(t);
  return w > 0 ? Math.max(0, p.weight) / w : 0;
};

/** SHC paid after the ticket (negative = a curse). An item prize pays its value only to members who can't use it. */
export const payoutOf = (p: GachaPrize, usesItems = true) => (p.kind === "shc" ? p.prize : p.kind === "item" && !usesItems ? (p.value ?? 0) : 0);

/** SHC worth of a prize before the ticket (items at their value). */
/** The secret prize is paid by the owner in person, so it counts 0 for the bank's maths. */
export const grossValue = (p: GachaPrize) => (p.kind === "shc" ? p.prize : p.kind === "item" ? (p.value ?? 0) : 0);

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

export interface GachaStats { ev: number; edge: number; winChance: number; evenChance: number; itemChance: number; sd: number; maxPayout: number }

/** Expected net per pull, house edge (share of the ticket kept on average), chance to come out ahead. */
export function gachaStats(t: GachaPrize[], cost: number): GachaStats {
  const rows = t.filter((p) => p.kind !== "secret").map((p) => ({ c: chance(t, p), n: netValue(p, cost), g: grossValue(p), item: p.kind === "item" }));
  const ev = rows.reduce((s, r) => s + r.c * r.n, 0);
  const sd = Math.sqrt(rows.reduce((s, r) => s + r.c * (r.n - ev) ** 2, 0));
  const sum = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((s, r) => s + r.c, 0);
  return {
    ev, edge: cost > 0 ? -ev / cost : 0, sd,
    winChance: sum((r) => r.n > 0), evenChance: sum((r) => r.n === 0), itemChance: sum((r) => r.item),
    maxPayout: Math.max(0, ...rows.map((r) => r.g)),
  };
}

/** Smallest balance that covers the ticket plus the worst curse. */
export const worstCase = (t: GachaPrize[], cost: number) => cost + Math.max(0, ...t.filter((p) => p.kind === "shc").map((p) => -p.prize));

/** Why a table can't be saved, or null. */
export function tableProblem(t: GachaPrize[], cost: number): string | null {
  if (!t.length) return "Add at least one prize.";
  if (!(cost > 0)) return "The ticket must cost more than 0.";
  const keys = new Set<string>();
  for (const p of t) {
    if (!p.key || keys.has(p.key)) return "Every prize needs its own key.";
    keys.add(p.key);
    if (!p.label.trim()) return "Every prize needs a name.";
    if (!(p.weight >= 0) || !Number.isFinite(p.weight)) return `${p.label}: the chance must be 0 or more.`;
    if (p.kind === "shc" && !Number.isInteger(p.prize)) return `${p.label}: the prize must be a whole number.`;
    if (p.kind === "item" && (!p.items?.length || p.items.some((i) => !i.name) || !((p.qty ?? 1) > 0))) return `${p.label}: name at least one item.`;
    if (p.kind === "item" && !(Number.isInteger(p.value ?? 0) && (p.value ?? 0) >= 0)) return `${p.label}: the SHC value must be a whole number.`;
  }
  if (totalWeight(t) <= 0) return "At least one prize needs a chance above 0.";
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
