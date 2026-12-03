/**
 * SHC policies that run on top of the ledger: expiry (oldest credit spent
 * first, unspent credit expires N days after it was earned), inactivity decay,
 * and the buy-back ladder.
 */
import type { ShcParams } from "./types";

export interface LedgerLike { from: string | null; to: string | null; amount: number; kind: string; createdAt: string }

const DAY = 86_400_000;

/** FIFO lots still unspent for one member: [{amount, earnedAt}]. */
export function openLots(ledger: LedgerLike[], member: string) {
  const rows = [...ledger].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lots: { amount: number; earnedAt: string }[] = [];
  for (const r of rows) {
    if (r.to === member) lots.push({ amount: r.amount, earnedAt: r.createdAt });
    if (r.from === member) {
      let owe = r.amount;
      while (owe > 0 && lots.length) {
        const take = Math.min(owe, lots[0].amount);
        lots[0].amount -= take;
        owe -= take;
        if (lots[0].amount === 0) lots.shift();
      }
    }
  }
  return lots;
}

/** Amount that has expired by `now`, and amount expiring within `soonDays`. */
export function expiryStatus(ledger: LedgerLike[], member: string, now: Date, p: ShcParams, soonDays = 30) {
  if (!p.expiryDays) return { expired: 0, expiringSoon: 0, nextExpiry: null as string | null };
  let expired = 0, expiringSoon = 0;
  let nextExpiry: string | null = null;
  for (const lot of openLots(ledger, member)) {
    const exp = new Date(new Date(lot.earnedAt).getTime() + p.expiryDays * DAY);
    if (exp <= now) expired += lot.amount;
    else {
      if (exp.getTime() - now.getTime() <= soonDays * DAY) expiringSoon += lot.amount;
      if (!nextExpiry || exp.toISOString() < nextExpiry) nextExpiry = exp.toISOString();
    }
  }
  return { expired, expiringSoon, nextExpiry };
}

/** Decay owed for inactivity, not yet posted. `lastActive` = last bout date (or join date). */
export function decayOwed(lastActive: string | null, lastDecayPosted: string | null, now: Date, balance: number, p: ShcParams) {
  if (!p.decay || !lastActive || balance <= 0) return { days: 0, amount: 0 };
  if (p.decay.startsOn && lastActive < p.decay.startsOn) lastActive = p.decay.startsOn;
  const graceEnd = new Date(lastActive).getTime() + p.decay.graceDays * DAY;
  const from = Math.max(graceEnd, lastDecayPosted ? new Date(lastDecayPosted).getTime() : 0);
  const days = Math.max(0, Math.floor((now.getTime() - from) / DAY));
  const inactiveDays = Math.floor((now.getTime() - new Date(lastActive).getTime()) / DAY);
  if (p.decay.wipeAfterDays != null && inactiveDays >= p.decay.wipeAfterDays) return { days, amount: balance };
  const remaining = Math.ceil(balance * Math.pow(1 - p.decay.percentPerDay / 100, days));
  return { days, amount: balance - remaining };
}

/** Which buy-back level applies, given past completed buy-backs. Beyond the
 *  last defined level the last challenge repeats. */
export function buyBackLevel(completedAt: string[], now: Date, p: ShcParams) {
  const since = now.getTime() - p.buyBack.windowDays * DAY;
  const recent = completedAt.filter((d) => new Date(d).getTime() >= since).length;
  const idx = Math.min(recent, p.buyBack.levels.length - 1);
  return { level: recent + 1, ...p.buyBack.levels[idx] };
}
