/** Whole numbers with thousands separators, e.g. Elo 1,250 (Sò, 2026-12-04). Safe in client components. */
export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
export const fmtElo = fmtInt;
