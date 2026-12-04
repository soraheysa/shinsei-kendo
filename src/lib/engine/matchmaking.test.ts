import { describe, expect, it } from "vitest";
import { balanceTeams, closestOpponent, poolProblem, teamGroup } from "./matchmaking";

describe("matchmaking", () => {
  it("pairs the closest Elo", () => {
    expect(closestOpponent({ id: "a", rating: 1000 }, [{ id: "b", rating: 1200 }, { id: "c", rating: 950 }, { id: "a", rating: 1000 }])?.id).toBe("c");
  });
  it("waits until a team match can be filled, then balances it", () => {
    const me = { id: "a", rating: 1000 };
    expect(teamGroup(me, [{ id: "b", rating: 1000 }], 2)).toBeNull();
    const g = teamGroup(me, [{ id: "b", rating: 1100 }, { id: "c", rating: 900 }, { id: "d", rating: 1500 }], 2)!;
    expect(g.map((x) => x.id).sort()).toEqual(["a", "b", "c", "d"]);
    const t = balanceTeams(g);
    expect(t.red.map((x) => x.id)).toEqual(["d", "c"]);
    expect(t.white.map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("checks team pools", () => {
    expect(poolProblem(["a", "b"], ["c", "d"], { a: 10, b: 20, c: 15, d: 15 }, true)).toBeNull();
    expect(poolProblem(["a", "b"], ["c", "d"], { a: 10, b: 20, c: 10, d: 15 }, true)).toMatch(/must match/);
    expect(poolProblem(["a"], ["c"], { a: 5, c: 5 }, true)).toMatch(/at least 10/);
    expect(poolProblem(["a"], ["c"], { a: 0, c: 0 }, false)).toBeNull();
  });
});

import { randomOpponent, randomTeams } from "./matchmaking";
describe("random pairing", () => {
  it("picks someone else and splits teams evenly", () => {
    const me = { id: "a", rating: 1500 }, w = [{ id: "b", rating: 900 }, { id: "c", rating: 2000 }, { id: "d", rating: 1500 }];
    expect(randomOpponent(me, w, () => 0)?.id).toBe("b");
    const t = randomTeams(me, w, 2, () => 0.5)!;
    expect(t.red).toHaveLength(2); expect(t.white).toHaveLength(2);
    expect(new Set([...t.red, ...t.white].map((x) => x.id)).size).toBe(4);
    expect(randomTeams(me, w, 3)).toBeNull();
  });
});

import { myShare, unevenShares, unevenTeams } from "./matchmaking";
describe("uneven teams", () => {
  it("1 vs 3: the solo fighter matches the whole pool", () => {
    expect(unevenShares(10, 1, 3)).toEqual([30]);
    expect(unevenShares(10, 2, 3)).toEqual([15, 15]);
    expect(unevenShares(11, 2, 3)).toEqual([17, 16]);
    expect(myShare(10, 3, 1)).toBe(10);
    expect(myShare(10, 1, 3)).toBe(30);
  });
  it("never puts a member on both sides or against themselves", () => {
    const me = { id: "a", rating: 1500 };
    const t = unevenTeams(me, [], [{ id: "a", rating: 1500 }, { id: "b", rating: 1400 }, { id: "c", rating: 1600 }, { id: "b", rating: 1400 }], 1, 2, "elo")!;
    expect(t.red.map((x) => x.id)).toEqual(["a"]);
    expect(t.white.map((x) => x.id).sort()).toEqual(["b", "c"]);
    expect(unevenTeams(me, [], [{ id: "b", rating: 1 }], 1, 2, "elo")).toBeNull();
  });
});
