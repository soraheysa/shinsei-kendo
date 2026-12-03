import { describe, expect, it } from "vitest";
import { quoteOdds, settleBets, type BettingParams, type PlacedBet } from "./betting";

const P: BettingParams = { enabled: true, houseEdge: 0.05, minStake: 1, maxStake: 100, maxOdds: 10 };
const B = (id: string, side: "red" | "white", amount: number, odds = 2): PlacedBet => ({ id, member: id, side, amount, odds });

describe("betting", () => {
  it("quotes odds from probability with the house edge and caps", () => {
    expect(quoteOdds(0.5, P)).toBe(1.9);
    expect(quoteOdds(0.01, P)).toBe(10);
    expect(quoteOdds(0.99, P)).toBe(1.01);
  });
  it("pool: winners split the losing pot pro rata", () => {
    const s = settleBets([B("a", "red", 30), B("b", "red", 10), B("c", "white", 20)], "red");
    expect(s.find((x) => x.id === "a")!.payout).toBe(45);
    expect(s.find((x) => x.id === "b")!.payout).toBe(15);
    expect(s.find((x) => x.id === "c")).toMatchObject({ payout: 0, status: "lost" });
  });
  it("house covers when nobody backed the loser", () => {
    const s = settleBets([B("a", "white", 20, 3.4)], "white");
    expect(s[0]).toMatchObject({ payout: 68, status: "won" });
  });
  it("house keeps stakes when nobody backed the winner", () => {
    expect(settleBets([B("a", "red", 20)], "white")[0].payout).toBe(0);
  });
  it("draws refund everyone", () => {
    expect(settleBets([B("a", "red", 20), B("b", "white", 5)], "draw").map((x) => x.payout)).toEqual([20, 5]);
  });
});

describe("rating adjustments in replay", () => {
  it("applies a correction at its point in time", async () => {
    const { replay } = await import("./replay");
    const { SHINSEI_RULES } = await import("./defaults");
    const players = [{ id: "a", name: "A", startShc: 0 }, { id: "b", name: "B", startShc: 0 }];
    const base = replay(players, [], SHINSEI_RULES);
    const t = replay(players, [], SHINSEI_RULES, [{ id: "x", member: "a", delta: 150, playedOn: "2026-12-03", seq: 1 }]);
    expect(t.get("a")!.rating - base.get("a")!.rating).toBe(150);
  });
});
