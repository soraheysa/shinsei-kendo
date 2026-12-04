import { describe, expect, it } from "vitest";
import { postingFee, abandonPenalty, questSubtype, questType } from "./quests";

describe("quests", () => {
  it("abandoning is free 3 times, then 10% of the reward", () => {
    expect(abandonPenalty(50, 0)).toBe(0);
    expect(abandonPenalty(50, 2)).toBe(0);
    expect(abandonPenalty(50, 3)).toBe(5);
    expect(abandonPenalty(25, 5)).toBe(3);
    expect(abandonPenalty(5, 3)).toBe(1);
  });
  it("knows the types", () => {
    expect(questType("stamina").label).toBe("Stamina training");
    expect(questSubtype("donation", "food")).toBe("Food & drink");
    expect(questType("nope").key).toBe("chore");
  });
});

describe("posting fee", () => {
  it("is 5% rounded up, at least 1", () => {
    expect(postingFee(100)).toBe(5);
    expect(postingFee(30)).toBe(2);
    expect(postingFee(10)).toBe(1);
  });
});
