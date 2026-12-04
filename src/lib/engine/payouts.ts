/**
 * SHC payouts and fees (Sò, 2026-12-04).
 *  - Semester income: only shiaisha (bogu) members get the base amount (100).
 *  - Board seats add a bonus: member +50, deputy or CFO +75, head +100.
 *    Someone with several seats gets the highest one, once.
 *  - Transfers between members cost a 3% fee paid to the house.
 *  - Bogu rental: 100 SHC in the first semester after getting bogu status, 300 in
 *    the second; after those two semesters (about 8 months) no more renting.
 */
import type { Semester } from "./semester";
import { sortSemesters } from "./semester";

export type SeatBonus = { member: number; deputy: number; cfo: number; head: number };
export const DEFAULT_SEAT_BONUS: SeatBonus = { member: 50, deputy: 75, cfo: 75, head: 100 };
export const DEFAULT_TRANSFER_FEE = 0.03;
export const DEFAULT_BOGU_RENT = [100, 300];

export function seatBonus(positions: string[], table: SeatBonus = DEFAULT_SEAT_BONUS): number {
  return Math.max(0, ...positions.map((p) => table[p as keyof SeatBonus] ?? 0));
}

export function semesterPay(bogu: boolean, positions: string[], base: number, table?: SeatBonus) {
  const b = bogu ? base : 0, s = seatBonus(positions, table);
  return { base: b, bonus: s, total: b + s };
}

/** Fee on a transfer, rounded up so every transfer pays at least 1. */
export const transferFee = (amount: number, rate = DEFAULT_TRANSFER_FEE) => (amount > 0 && rate > 0 ? Math.max(1, Math.ceil(amount * rate - 1e-9)) : 0);

const addMonths = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

export type RentQuote =
  | { ok: true; fee: number; period: string; periodName: string; index: number; until: string }
  | { ok: false; reason: string };

/**
 * Price of renting bogu today. The rental window is the semester the member got
 * bogu in plus the next one (fees.length semesters). One rental per semester.
 * Without a semester calendar, 4-month blocks from the bogu date are used.
 */
export function boguRentQuote(o: { bogu: boolean; boguSince: string | null; today: string; semesters: Semester[]; fees?: number[]; rented: string[] }): RentQuote {
  const fees = o.fees?.length ? o.fees : DEFAULT_BOGU_RENT;
  if (!o.bogu) return { ok: false, reason: "Bogu rental is for members with bogu status." };
  if (!o.boguSince) return { ok: false, reason: "Your bogu start date isn't set. Ask the board to set it on the Bogu page." };
  if (o.today < o.boguSince) return { ok: false, reason: "Your bogu status starts later." };
  const window = sortSemesters(o.semesters).filter((s) => s.endsOn >= o.boguSince!).slice(0, fees.length);
  let index: number, period: string, periodName: string, until: string;
  if (window.length === fees.length) {
    until = window[window.length - 1].endsOn;
    index = window.findIndex((s) => s.startsOn <= o.today && o.today <= s.endsOn);
    if (o.today > until) return { ok: false, reason: `Bogu rental ended on ${until}, ${fees.length} semesters after you got bogu.` };
    if (index < 0) return { ok: false, reason: "No semester covers today, so bogu can't be rented right now." };
    period = window[index].id; periodName = window[index].name;
  } else {
    until = addMonths(o.boguSince, 4 * fees.length);
    if (o.today >= until) return { ok: false, reason: `Bogu rental ended on ${until}, about ${4 * fees.length} months after you got bogu.` };
    index = 0;
    while (o.today >= addMonths(o.boguSince, 4 * (index + 1))) index++;
    period = `m${index}`; periodName = `bogu semester ${index + 1}`;
  }
  if (o.rented.includes(period)) return { ok: false, reason: `You already rented bogu for ${periodName}.` };
  return { ok: true, fee: fees[index], period, periodName, index, until };
}
