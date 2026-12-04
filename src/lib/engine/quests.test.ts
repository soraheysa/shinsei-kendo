import { describe, expect, it } from "vitest";
import { postingFee, abandonPenalty, questSubtype, questType, bountyCollector } from "./quests";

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

describe("bountyCollector", () => {
  const m = (o: Partial<Parameters<typeof bountyCollector>[1]>) => ({ red: "a", white: "t", redIppons: 0, whiteIppons: 0, outcome: "draw" as const, ...o });
  it("pays the target's opponent for a win", () => {
    expect(bountyCollector({ target: "t", on: "win", poster: "p" }, m({ outcome: "red", redIppons: 1 }))).toBe("a");
    expect(bountyCollector({ target: "t", on: "win", poster: "p" }, m({ outcome: "white" }))).toBeNull();
    expect(bountyCollector({ target: "t", on: "win", poster: "p" }, m({ outcome: "draw", redIppons: 1, whiteIppons: 1 }))).toBeNull();
  });
  it("pays for any ippon on the target, even in a loss", () => {
    expect(bountyCollector({ target: "t", on: "ippon", poster: null }, m({ red: "t", white: "b", whiteIppons: 1, redIppons: 2, outcome: "red" }))).toBe("b");
    expect(bountyCollector({ target: "t", on: "ippon", poster: null }, m({ red: "t", white: "b", outcome: "draw" }))).toBeNull();
  });
  it("ignores bouts without the target, and the poster never collects", () => {
    expect(bountyCollector({ target: "t", on: "win", poster: null }, m({ white: "x", outcome: "red" }))).toBeNull();
    expect(bountyCollector({ target: "t", on: "win", poster: "a" }, m({ outcome: "red" }))).toBeNull();
  });
});
