import { describe, expect, it } from "vitest";
import { DEFAULT_PROMOTION_BONUS, isPromotion, promotionBonus, promotionMemo } from "./promotion";

describe("promotion bonus", () => {
  it("pays Sò's table", () => {
    expect(["bogu", "2kyu", "1kyu", "1dan"].map((k) => promotionBonus(undefined, k))).toEqual([20, 20, 20, 20]);
    expect(["2dan", "3dan", "4dan", "5dan", "6dan"].map((k) => promotionBonus(DEFAULT_PROMOTION_BONUS, k))).toEqual([25, 35, 50, 70, 100]);
  });
  it("6 dan+ uses the 6 dan amount, lower kyu pay nothing", () => {
    expect(promotionBonus(undefined, "7dan")).toBe(100);
    expect(promotionBonus(undefined, "8dan")).toBe(100);
    expect(promotionBonus({ "6dan": 120, "8dan": 200 }, "8dan")).toBe(200);
    expect(promotionBonus(undefined, "3kyu")).toBe(0);
    expect(promotionBonus(undefined, "9kyu")).toBe(0);
  });
  it("counts only a step up from a held grade", () => {
    expect(isPromotion("3kyu", "2kyu")).toBe(true);
    expect(isPromotion("1kyu", "1dan")).toBe(true);
    expect(isPromotion("2dan", "3dan")).toBe(true);
    expect(isPromotion(null, "3dan")).toBe(false);
    expect(isPromotion("3dan", "3dan")).toBe(false);
    expect(isPromotion("3dan", "2dan")).toBe(false);
    expect(isPromotion("2dan", null)).toBe(false);
  });
  it("memo names the step", () => {
    expect(promotionMemo("1dan")).toBe("Congratulations bonus · Shodan");
    expect(promotionMemo("bogu")).toBe("Congratulations bonus · bogu");
  });
});
