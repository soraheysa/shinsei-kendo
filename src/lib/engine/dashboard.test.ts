import { describe, expect, it } from "vitest";
import { dashboard, gini, median, topShare } from "./dashboard";

describe("dashboard helpers", () => {
  it("gini, median, top share", () => {
    expect(gini([10, 10, 10])).toBe(0);
    expect(gini([0, 0, 0, 100])).toBeCloseTo(0.75);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(topShare([100, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(1);
  });
});

describe("dashboard", () => {
  const bank = "bank";
  const people = [{ id: "a", name: "An" }, { id: "b", name: "Binh" }, { id: "c", name: "Cuong" }];
  const moves = [
    { from: null, to: bank, amount: 1000, kind: "opening", on: "2026-11-01" },
    { from: bank, to: "a", amount: 100, kind: "income", on: "2026-12-01" },
    { from: bank, to: "b", amount: 100, kind: "income", on: "2026-12-01" },
    { from: "a", to: "b", amount: 20, kind: "match", on: "2026-12-10" },
    { from: "b", to: bank, amount: 10, kind: "gacha", on: "2026-12-12" },
    { from: "a", to: null, amount: 5, kind: "decay", on: "2026-12-13" },
  ];
  const actions = [
    { memberId: "a", on: "2026-12-10", kind: "bout" as const },
    { memberId: "b", on: "2026-12-10", kind: "bout" as const },
    { memberId: "b", on: "2026-12-12", kind: "gacha" as const },
    { memberId: "c", on: "2026-11-20", kind: "practice" as const },
  ];
  const d = dashboard({ moves, wallets: new Set([bank]), people, actions, from: "2026-12-01", to: "2026-12-16", today: "2026-12-16" });

  it("sums volume, flows and kinds in the window", () => {
    expect(d.volume.total).toBe(235);
    expect(d.volume.count).toBe(5);
    expect(d.volume.prevTotal).toBe(0);
    expect(d.flows).toEqual({ minted: 0, burned: 5, faucet: 200, sink: 15, p2p: 20 });
    expect(d.byKind[0]).toEqual({ kind: "income", amount: 200, count: 2 });
  });

  it("balances, earnings and wealth", () => {
    expect(d.supply.circulating).toBe(75 + 110);
    expect(d.supply.wallets[0].balance).toBe(810);
    expect(d.earnings.avgPerMember).toBeCloseTo(220 / 3);
    expect(d.earnings.earners).toBe(2);
  });

  it("ranks activity and flags idle members", () => {
    expect(d.ranking.map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(d.ranking[0]).toMatchObject({ score: 4, activeDays: 2, last: "2026-12-12" });
    expect(d.activity).toMatchObject({ activeInWin: 2, active7: 2, active30: 3 });
    expect(d.atRisk.map((r) => r.id)).toEqual(["c"]);
    expect(d.series).toHaveLength(16);
  });

  it("lifetime value ignores the period", () => {
    const narrow = dashboard({ moves, wallets: new Set([bank]), people, actions, from: "2026-12-12", to: "2026-12-16", today: "2026-12-16" });
    const b = narrow.ranking.find((r) => r.id === "b")!;
    expect(b).toMatchObject({ earned: 0, lifeEarned: 120, lifeSpent: 10 });
    expect(narrow.lifetime.top[0].id).toBe("b");
    expect(narrow.lifetime.avg).toBeCloseTo(220 / 3);
  });
});
