/**
 * SHC facts for titles and achievements (Sò, 2026-12-04): balance, earned, spent, bet winnings,
 * SHC sent to other members, SHC given to board quest funds, and market purchases.
 * Everything comes from the ledger (and won bets), so nothing new is stored.
 */
export interface ShcMove {
  on: string;
  amount: number;
  kind: string;
  /** "in" = to this member, "out" = from this member. */
  dir: "in" | "out";
  /** The other side is a board quest fund. */
  board?: boolean;
  /** The other side is another member (not the club bank or a board fund). */
  member?: boolean;
}
export interface ShcBetWin { on: string; profit: number }

export interface ShcStats {
  /** Balance at the end of the window (counts everything before it too). */
  balance: number;
  /** Highest balance reached by the end of the window. */
  peak: number;
  earned: number;
  spent: number;
  given: number;
  donated: number;
  purchases: number;
  betBest: number;
  betTotal: number;
}

/** Stats over [from, to] (YYYY-MM-DD, inclusive; either may be open). Moves must be in date order. */
export function shcStats(moves: ShcMove[], bets: ShcBetWin[], from?: string | null, to?: string | null): ShcStats {
  const inside = (on: string) => (!from || on >= from) && (!to || on <= to);
  const s: ShcStats = { balance: 0, peak: 0, earned: 0, spent: 0, given: 0, donated: 0, purchases: 0, betBest: 0, betTotal: 0 };
  for (const m of moves) {
    if (to && m.on > to) break;
    s.balance += m.dir === "in" ? m.amount : -m.amount;
    s.peak = Math.max(s.peak, s.balance);
    if (!inside(m.on)) continue;
    if (m.dir === "in") s.earned += m.amount;
    else {
      s.spent += m.amount;
      if (m.board) s.donated += m.amount;
      else if (m.member && m.kind === "transfer") s.given += m.amount;
      if (m.kind === "purchase") s.purchases += 1;
    }
  }
  for (const b of bets) if (inside(b.on) && b.profit > 0) { s.betBest = Math.max(s.betBest, b.profit); s.betTotal += b.profit; }
  return s;
}

/** Running series for achievements: [date, value] each time a value changes. */
export function shcSeries(moves: ShcMove[], bets: ShcBetWin[], since?: string | null): Record<string, [string, number][]> {
  const out: Record<string, [string, number][]> = {};
  const push = (k: string, d: string, v: number) => (out[k] ??= []).push([d, v]);
  let bal = 0, earned = 0, spent = 0, given = 0, donated = 0, purchases = 0;
  for (const m of moves) {
    bal += m.dir === "in" ? m.amount : -m.amount;
    push("shc_peak", m.on, bal);
    if (since && m.on < since) continue;
    if (m.dir === "in") push("shc_earned", m.on, (earned += m.amount));
    else {
      push("shc_spent", m.on, (spent += m.amount));
      if (m.board) push("shc_donated", m.on, (donated += m.amount));
      else if (m.member && m.kind === "transfer") push("shc_given", m.on, (given += m.amount));
      if (m.kind === "purchase") push("shc_purchases", m.on, (purchases += 1));
    }
  }
  let total = 0;
  for (const b of bets) if ((!since || b.on >= since) && b.profit > 0) { push("shc_bet_best", b.on, b.profit); push("shc_bet_total", b.on, (total += b.profit)); }
  return out;
}

/** Default SHC achievements and titles, added to clubs that saved their own lists before these existed. */
export const SHC_DEFAULT_KEYS = ["shc_peak", "shc_earned", "shc_spent", "shc_bet_best", "shc_bet_total", "shc_given", "shc_donated", "shc_purchases",
  "t_richest", "t_earner", "t_spender", "t_jackpot", "t_bookie", "t_giver", "t_patron", "t_shopper"];
