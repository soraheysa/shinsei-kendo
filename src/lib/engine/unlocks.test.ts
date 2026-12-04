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

import { decreeMessage } from "./achievements";
describe("decreeMessage", () => {
  const vars = { member: "An", name: "Victor", medal: "Gold", feat: "30 wins", group: "Shiai", reward: "50", currency: "SHC" };
  it("uses medal, then achievement, then club default, then built-in", () => {
    expect(decreeMessage({ message: "Well done {member}", medalMessages: ["", "", "{medal} {name}!"] }, 3, vars)).toBe("Gold Victor!");
    expect(decreeMessage({ message: "Well done {member}" }, 1, vars)).toBe("Well done An");
    expect(decreeMessage({}, 1, vars, "{member}: +{reward} {currency} {unknown}")).toBe("An: +50 SHC {unknown}");
    expect(decreeMessage({}, 1, vars)).toContain("honoured for 30 wins");
  });
});
