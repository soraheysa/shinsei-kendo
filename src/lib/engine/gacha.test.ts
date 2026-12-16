import { describe, expect, it } from "vitest";
import {
  FREE_TABLE, GACHA_TABLE, PITY_DEFAULTS, chance, draw, drawWithPity, epicChance, gachaRules, gachaStats, payoutOf, pickItem,
  pityLeft, pityProblem, pityState, popupDay, simulatePity, stepPity, tableProblem, tierRank,
} from "./gacha";

const by = (k: string) => GACHA_TABLE.find((p) => p.key === k)!;
const sum = (t: { weight: number }[]) => t.reduce((s, p) => s + p.weight, 0);

describe("gacha v2", () => {
  it("paid and free tables add up to 100%", () => {
    expect(sum(GACHA_TABLE)).toBeCloseTo(100, 4);
    expect(sum(FREE_TABLE)).toBeCloseTo(100, 4);
  });

  it("paid table without pity returns about 7.97 of every 10 SHC; free pull about 3.5 SHC", () => {
    const s = gachaStats(GACHA_TABLE, 10);
    expect(10 + s.ev).toBeCloseTo(7.97, 2);
    expect(gachaStats(FREE_TABLE, 0).ev).toBeCloseTo(3.5, 3);
    expect(FREE_TABLE.some((p) => p.tier === "punish")).toBe(false);
  });

  it("with two-step pity a paid pull returns about 8.7 SHC", () => {
    const s = simulatePity(GACHA_TABLE, PITY_DEFAULTS);
    expect(s.avg).toBeGreaterThan(8.5);
    expect(s.avg).toBeLessThan(9);
    expect((s.tiers.rare ?? 0) + (s.tiers.epic ?? 0) + (s.tiers.legend ?? 0)).toBeGreaterThan(0.2);
  });

  it("a stored v1 table is replaced by the v2 defaults, keeping on/off and launch", () => {
    const r = gachaRules({ enabled: false, cost: 10, launchOn: "2026-12-09", table: [{ key: "x", label: "x", icon: "", kind: "shc", weight: 1, prize: 0 }] });
    expect(r.version).toBe(2);
    expect(r.enabled).toBe(false);
    expect(r.launchOn).toBe("2026-12-09");
    expect(r.table).toBe(GACHA_TABLE);
    expect(r.bundle).toEqual({ count: 5, price: 45 });
    expect(r.minBalance).toBe(10);
  });

  it("buffs and nerfs go to shiaisha, the hayasuburi pass to everyone", () => {
    expect(payoutOf(by("item_r"), true)).toBe(0);
    expect(payoutOf(by("item_r"), false)).toBe(50);
    expect(payoutOf(by("haya_pass"), false)).toBe(0);
    expect(pickItem(by("item_r"), 0.99)?.name).toBe("No Kote count");
    expect(payoutOf(by("curse2"))).toBe(-40);
  });

  it("counts pulls since the last Rare+ and Epic+", () => {
    expect(pityState([])).toEqual({ sinceRare: 0, sinceEpic: 0 });
    expect(pityState(["blank", "rare", "common", "common"])).toEqual({ sinceRare: 2, sinceEpic: 4 });
    expect(pityState(["epic", "blank", null])).toEqual({ sinceRare: 2, sinceEpic: 2 });
    expect(stepPity({ sinceRare: 3, sinceEpic: 3 }, "legend")).toEqual({ sinceRare: 0, sinceEpic: 0 });
    expect(tierRank("mythic")).toBeGreaterThan(tierRank("legend"));
  });

  it("the 10th pull without a Rare gives a Rare item", () => {
    for (let i = 0; i < 50; i++) {
      const { prize, pity } = drawWithPity(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 9, sinceEpic: 9 }, 0.5, i / 50);
      expect(pity).toBe("rare");
      expect(prize.tier).toBe("rare");
      expect(prize.kind).not.toBe("shc");
    }
    expect(drawWithPity(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 8, sinceEpic: 8 }, 0.5, 0).pity).toBeNull();
  });

  it("Epic odds rise from pull 36 and are certain at pull 50; pity Epic can be SHC or an item", () => {
    const base = epicChance(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 0 });
    expect(base).toBeCloseTo(0.0502, 4);
    expect(epicChance(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 34 })).toBeCloseTo(base, 6);
    expect(epicChance(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 36 })).toBeCloseTo(base + 0.1, 6);
    expect(epicChance(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 49 })).toBe(1);
    const kinds = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const { prize, pity } = drawWithPity(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 49 }, 0.99, i / 100);
      expect(pity).toBe("epic");
      expect(prize.tier).toBe("epic");
      kinds.add(prize.kind);
    }
    expect(kinds.has("shc")).toBe(true);
    expect(kinds.size).toBeGreaterThan(1);
    expect(pityLeft(PITY_DEFAULTS, { sinceRare: 3, sinceEpic: 40 })).toEqual({ rare: 7, epic: 10 });
  });

  it("a natural high roll can still be Legendary", () => {
    const { prize, pity } = drawWithPity(GACHA_TABLE, PITY_DEFAULTS, { sinceRare: 0, sinceEpic: 0 }, 0.001, 0.999);
    expect(pity).toBeNull();
    expect(["legend", "mythic"]).toContain(prize.tier);
  });

  it("draws by weight", () => {
    expect(draw(GACHA_TABLE, 0).key).toBe("curse");
    expect(draw(GACHA_TABLE, 1 - 5e-9).key).toBe("secret");
    expect(chance(GACHA_TABLE, by("jackpot"))).toBeCloseTo(0.0002, 8);
  });

  it("validates tables and pity", () => {
    expect(tableProblem(GACHA_TABLE, 10)).toBeNull();
    expect(tableProblem(FREE_TABLE, 10)).toBeNull();
    expect(tableProblem([], 10)).not.toBeNull();
    expect(tableProblem([{ ...by("duty"), reps: 0 }], 10)).toMatch(/reps/);
    expect(pityProblem(PITY_DEFAULTS)).toBeNull();
    expect(pityProblem({ ...PITY_DEFAULTS, epicSoftFrom: 60 })).toMatch(/Soft/);
  });

  it("pop-up shows on the 10 days from launch", () => {
    const r = { enabled: true, launchOn: "2026-12-08", popupDays: 10 };
    expect(popupDay(r, "2026-12-07")).toBeNull();
    expect(popupDay(r, "2026-12-08")).toBe(1);
    expect(popupDay(r, "2026-12-18")).toBeNull();
  });
});
