import { describe, expect, it } from "vitest";
import { GACHA_TABLE, chance, draw, gachaRules, gachaStats, payoutOf, pickItem, popupDay, tableProblem, worstCase } from "./gacha";

const by = (k: string) => GACHA_TABLE.find((p) => p.key === k)!;

describe("gacha", () => {
  it("table v3 adds up to 100% with about an 8.9% house edge", () => {
    expect(GACHA_TABLE.reduce((s, p) => s + p.weight, 0)).toBeCloseTo(100, 4);
    const s = gachaStats(GACHA_TABLE, 10);
    expect(s.ev).toBeCloseTo(-0.885, 3);
    expect(s.edge).toBeCloseTo(0.0885, 3);
    expect(s.winChance).toBeCloseTo(0.2891, 4);
    expect(s.maxPayout).toBe(150);
    expect(chance(GACHA_TABLE, by("jackpot"))).toBeCloseTo(0.0001, 8);
    expect(chance(GACHA_TABLE, by("huge"))).toBeCloseTo(0.001, 8);
    expect(chance(GACHA_TABLE, by("secret"))).toBeCloseTo(1e-8, 12);
  });

  it("the secret prize pays no SHC and sits at the very end", () => {
    expect(payoutOf(by("secret"), true)).toBe(0);
    expect(payoutOf(by("secret"), false)).toBe(0);
    expect(draw(GACHA_TABLE, 1 - 5e-9).key).toBe("secret");
    expect(draw(GACHA_TABLE, 1 - 2e-8).key).toBe("jackpot");
  });

  it("prizes run from -20 to +150 on top of the 10 SHC ticket (net -30 to +140)", () => {
    const shc = GACHA_TABLE.filter((p) => p.kind === "shc").map((p) => p.prize);
    expect(Math.min(...shc)).toBe(-20);
    expect(Math.max(...shc)).toBe(150);
    expect(payoutOf(by("curse"))).toBe(-20);
    expect(payoutOf(by("jackpot"))).toBe(150);
  });

  it("item prizes go to shiaisha; others get the SHC value", () => {
    expect(payoutOf(by("item_r"), true)).toBe(0);
    expect(payoutOf(by("item_r"), false)).toBe(50);
    expect(pickItem(by("item_r"), 0)?.name).toBe("No Men count");
    expect(pickItem(by("item_r"), 0.99)?.name).toBe("No Kote count");
  });

  it("draws by weight", () => {
    expect(draw(GACHA_TABLE, 0).key).toBe("curse");
    expect(draw(GACHA_TABLE, 0.0499).key).toBe("curse");
    expect(draw(GACHA_TABLE, 0.05).key).toBe("blank");
    expect(draw(GACHA_TABLE, 0.99995).key).toBe("jackpot");
    const n = 100_000;
    let jack = 0;
    for (let i = 0; i < n; i++) if (draw(GACHA_TABLE, (i + 0.5) / n).key === "jackpot") jack++;
    expect(jack / n).toBeCloseTo(chance(GACHA_TABLE, by("jackpot")), 3);
  });

  it("needs a balance that covers the ticket and the worst curse", () => {
    expect(worstCase(GACHA_TABLE, 10)).toBe(30);
    expect(gachaRules(null).minBalance).toBe(30);
  });

  it("validates tables", () => {
    expect(tableProblem(GACHA_TABLE, 10)).toBeNull();
    expect(tableProblem([], 10)).not.toBeNull();
    expect(tableProblem([{ ...GACHA_TABLE[0] }, { ...GACHA_TABLE[0] }], 10)).toMatch(/own key/);
    expect(tableProblem([{ ...by("item_s"), items: [] }], 10)).toMatch(/item/);
  });

  it("pop-up shows on the 10 days from launch", () => {
    const r = { enabled: true, launchOn: "2026-12-08", popupDays: 10 };
    expect(popupDay(r, "2026-12-07")).toBeNull();
    expect(popupDay(r, "2026-12-08")).toBe(1);
    expect(popupDay(r, "2026-12-17")).toBe(10);
    expect(popupDay(r, "2026-12-18")).toBeNull();
    expect(popupDay({ ...r, enabled: false }, "2026-12-08")).toBeNull();
  });
});
