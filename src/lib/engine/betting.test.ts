import { describe, expect, it } from "vitest";
import { betDamp, betReturn, quoteOdds, settleBets, type BettingParams, type PlacedBet } from "./betting";
import { shiaiStake } from "./stake";
import { SHINSEI_RULES } from "./defaults";
import { replay } from "./replay";

const P: BettingParams = { enabled: true, winTax: 0.16, minStake: 1, maxStake: 100, maxOdds: 10 };
const B = (id: string, side: "red" | "white" | "draw", amount: number, odds = 2): PlacedBet => ({ id, member: id, side, amount, odds });

describe("betting", () => {
  it("quotes fair odds from the win probability, capped", () => {
    expect(quoteOdds(0.5, P)).toBe(2);
    expect(quoteOdds(0.25, P)).toBe(4);
    expect(quoteOdds(0.01, P)).toBe(10);
    expect(quoteOdds(0.995, P)).toBe(1.01);
  });
  it("pays stake + winnings minus 16% tax on the winnings", () => {
    expect(betReturn(20, 3.5, 0.16)).toEqual({ winnings: 50, tax: 8, payout: 62 });
  });
  it("settles every bet against the house at its own odds", () => {
    const s = settleBets([B("a", "red", 30, 1.5), B("b", "red", 10, 1.5), B("c", "white", 20, 3)], "red", 0.16);
    expect(s.find((x) => x.id === "a")).toMatchObject({ payout: 43, tax: 2, status: "won" }); // 30 + 15 - 2
    expect(s.find((x) => x.id === "b")).toMatchObject({ payout: 14, tax: 1, status: "won" }); // 10 + 5 - 1
    expect(s.find((x) => x.id === "c")).toMatchObject({ payout: 0, status: "lost" });
  });
  it("a draw refunds side bets and pays draw bets; a decision loses draw bets", () => {
    const s = settleBets([B("a", "red", 20), B("b", "white", 5), B("c", "draw", 10, 4)], "draw", 0.16);
    expect(s.map((x) => x.payout)).toEqual([20, 5, 35]); // 10 + 30 − 5 tax
    expect(s[2].status).toBe("won");
    expect(settleBets([B("c", "draw", 10, 4)], "red", 0.16)[0]).toMatchObject({ payout: 0, status: "lost" });
  });
  it("voids refund everyone", () => {
    expect(settleBets([B("a", "red", 20)], "void", 0.16)[0].status).toBe("refunded");
  });
});

describe("fighters' stake", () => {
  const shc = SHINSEI_RULES.shc;
  it("is a flat bet with 8% win tax from the switch date", () => {
    expect(shiaiStake(shc, 50, "2026-12-05", 1, 0.8, 1.5)).toEqual({ red: 46, white: -50, tax: 4 });
    expect(shiaiStake(shc, 50, "2026-12-05", 0, 0.8, 1.5)).toEqual({ red: -50, white: 46, tax: 4 });
    expect(shiaiStake(shc, 50, "2026-12-05", 0.5, 0.8, 1.5)).toEqual({ red: 0, white: 0, tax: 0 });
  });
  it("keeps the old Elo-scaled rule for earlier bouts", () => {
    expect(shiaiStake(shc, 10, "2026-06-12", 1, 0.5, 1)).toEqual({ red: 10, white: -10, tax: 0 });
  });
});

describe("rating adjustments in replay", () => {
  it("applies a correction at its point in time", async () => {
    const { replay } = await import("./replay");
    const players = [{ id: "a", name: "A", startShc: 0 }, { id: "b", name: "B", startShc: 0 }];
    const base = replay(players, [], SHINSEI_RULES);
    const t = replay(players, [], SHINSEI_RULES, [{ id: "x", member: "a", delta: 150, playedOn: "2026-12-03", seq: 1 }]);
    expect(t.get("a")!.rating - base.get("a")!.rating).toBe(150);
  });
});

describe("new-player damper (Sò 2026-12-17)", () => {
  const n = { newcomer: { minBouts: 15, factor: 0.25 } };
  it("cuts the winnings part of the odds", () => {
    expect(quoteOdds(0.25, { maxOdds: 10 }, 0.25)).toBe(1.75); // ×4 → 1 + 3 × 0.25
    expect(quoteOdds(0.05, { maxOdds: 10 }, 0.25)).toBe(3.25); // cap ×10 first
    expect(quoteOdds(0.99, { maxOdds: 10 }, 0.25)).toBe(1.01);
    expect(quoteOdds(0.25, { maxOdds: 10 })).toBe(4);
  });
  it("applies when any fighter has under 15 ranked bouts", () => {
    const bouts: Record<string, number> = { a: 30, b: 14, c: 15 };
    const f = (id: string) => bouts[id] ?? 0;
    expect(betDamp(["a", "c"], f, n)).toBe(1);
    expect(betDamp(["a", "b"], f, n)).toBe(0.25);
    expect(betDamp(["a", "x"], f, n)).toBe(0.25);
    expect(betDamp(["a", "b"], f, {})).toBe(1);
  });
  it("counts only ranked bouts in replay", () => {
    const m = (id: string, ranked: boolean) => ({ id, playedOn: "2026-12-10", seq: Number(id.slice(1)), red: "a", white: "b", redMarks: ["M"], whiteMarks: [], durationSec: 60, encho: false, bet: 0, ranked });
    const t = replay([{ id: "a", name: "A", startShc: 0 }, { id: "b", name: "B", startShc: 0 }], [m("m1", true), m("m2", false), m("m3", true)] as never, SHINSEI_RULES);
    expect(t.get("a")!.matches).toBe(3);
    expect(t.get("a")!.rankedMatches).toBe(2);
  });
});
