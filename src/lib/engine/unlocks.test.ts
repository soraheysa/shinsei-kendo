import { describe, expect, it } from "vitest";
import { METRICS, newUnlocks, type EarnedAchievement } from "./achievements";

const a = (medal: EarnedAchievement["medal"], dates: (string | null)[], rewards?: [number, number, number]): EarnedAchievement =>
  ({ def: { key: "wins", name: "Victor", group: "Shiai", metric: "wins", levels: [1, 2, 3], rewards }, metric: METRICS[1], medal, dates, value: 0, next: null });

describe("newUnlocks", () => {
  it("records old medals quietly and pays new ones", () => {
    const rows = newUnlocks([a("silver", ["2026-11-01", "2026-12-05", null])], new Set(), true, "2026-12-04");
    expect(rows).toEqual([
      { achievement: "wins", medal: 1, reward: 0, baseline: true },
      { achievement: "wins", medal: 2, reward: 25, baseline: false },
    ]);
  });
  it("skips recorded medals; undated medals pay after the first check", () => {
    expect(newUnlocks([a("gold", [null, null, null], [1, 2, 3])], new Set(["wins:1"]), false)).toEqual([
      { achievement: "wins", medal: 2, reward: 2, baseline: false },
      { achievement: "wins", medal: 3, reward: 3, baseline: false },
    ]);
    expect(newUnlocks([a("bronze", [null, null, null])], new Set(), true).map((r) => r.baseline)).toEqual([true]);
  });
});
