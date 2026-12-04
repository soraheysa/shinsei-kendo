import { describe, expect, it } from "vitest";
import { shcSeries, shcStats } from "./shcStats";
describe("shc stats", () => {
  const moves = [
    { on: "2026-01-01", amount: 100, kind: "opening", dir: "in" as const },
    { on: "2026-08-01", amount: 30, kind: "purchase", dir: "out" as const },
    { on: "2026-08-02", amount: 20, kind: "transfer", dir: "out" as const, member: true },
    { on: "2026-08-03", amount: 10, kind: "transfer", dir: "out" as const, board: true },
    { on: "2026-08-04", amount: 50, kind: "bet", dir: "in" as const },
  ];
  const bets = [{ on: "2026-08-04", profit: 30 }, { on: "2026-05-01", profit: 90 }];
  it("counts the window but balances everything before it", () => {
    const s = shcStats(moves, bets, "2026-07-01", "2026-12-31");
    expect(s).toMatchObject({ balance: 90, peak: 100, earned: 50, spent: 60, given: 20, donated: 10, purchases: 1, betBest: 30, betTotal: 30 });
  });
  it("builds achievement series", () => {
    const r = shcSeries(moves, bets);
    expect(r.shc_peak.at(-1)).toEqual(["2026-08-04", 90]);
    expect(r.shc_bet_total.at(-1)?.[1]).toBe(120);
    expect(r.shc_purchases).toEqual([["2026-08-01", 1]]);
  });
});
