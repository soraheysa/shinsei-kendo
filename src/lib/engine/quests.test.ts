import { describe, expect, it } from "vitest";
import { postingFee, abandonPenalty, questSubtype, questType, bountyCollector, isTaikai, taikaiOpen, taikaiExpired, claimExpired, postedStatus, postedTally, giverFor, payingBoard, isBoardGiver } from "./quests";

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
  it("only pays a hunter rated below the target", () => {
    expect(bountyCollector({ target: "t", on: "win", poster: "p" }, m({ outcome: "red", redElo: 1200, whiteElo: 1300 }))).toBe("a");
    expect(bountyCollector({ target: "t", on: "win", poster: "p" }, m({ outcome: "red", redElo: 1300, whiteElo: 1300 }))).toBeNull();
    expect(bountyCollector({ target: "t", on: "ippon", poster: "p" }, m({ red: "t", white: "b", whiteIppons: 1, redElo: 1250, whiteElo: 1400 }))).toBeNull();
    expect(bountyCollector({ target: "t", on: "ippon", poster: "p" }, m({ red: "t", white: "b", whiteIppons: 1, redElo: 1500, whiteElo: 1400 }))).toBe("b");
  });
});

describe("donation units and chore weeks", () => {
  it("pays donations per confirmed unit", async () => {
    const { claimPay } = await import("./quests");
    expect(claimPay({ category: "donation", reward: 20 }, { units: 5, paidUnits: 3 })).toBe(60);
    expect(claimPay({ category: "donation", reward: 20 }, { units: 4 })).toBe(80);
    expect(claimPay({ category: "chore", reward: 20 }, { paidUnits: 3 })).toBe(20);
  });
  it("opens a chore for confirmation after 7 days", async () => {
    const { choreWeekOver, choreWeekLabel } = await import("./quests");
    expect(choreWeekOver("2026-12-01T03:00:00Z", new Date("2026-12-08T02:59:00Z"))).toBe(false);
    expect(choreWeekOver("2026-12-01T03:00:00Z", new Date("2026-12-08T03:00:00Z"))).toBe(true);
    expect(choreWeekLabel("2026-12-01T03:00:00Z")).toBe("2026-12-08");
  });
});

describe("taikai quests", () => {
  it("is its own type with goals", () => {
    expect(questType("taikai").label).toBe("Taikai");
    expect(questSubtype("taikai", "podium")).toBe("Reach the podium");
    expect(isTaikai({ category: "taikai" })).toBe(true);
    expect(questType("nope").key).toBe("chore");
  });
  it("opens for reporting on the tournament day", () => {
    expect(taikaiOpen({ eventOn: "2027-01-10" }, "2027-01-09")).toBe(false);
    expect(taikaiOpen({ eventOn: "2027-01-10" }, "2027-01-10")).toBe(true);
    expect(taikaiOpen({ eventOn: null }, "2026-12-05")).toBe(true);
  });
  it("expires after the tournament day", () => {
    const t = { category: "taikai", eventOn: "2027-01-10" };
    expect(taikaiExpired(t, "2027-01-10")).toBe(false);
    expect(taikaiExpired(t, "2027-01-11")).toBe(true);
    expect(taikaiExpired({ category: "taikai", eventOn: null }, "2030-01-01")).toBe(false);
    expect(taikaiExpired({ category: "chore", eventOn: "2027-01-10" }, "2027-01-11")).toBe(false);
    expect(claimExpired(t, "active", "2027-01-11")).toBe(true);
    expect(claimExpired(t, "pending", "2027-01-11")).toBe(false);
  });
});

describe("quest posting history (Sò, 2026-12-16)", () => {
  const base = { category: "stamina", reward: 20, active: true, approval: "approved", postedAs: "club", escrow: 0, eventOn: null };
  it("reads the status of a posted quest", () => {
    expect(postedStatus({ ...base, approval: "pending" }, [], "2026-12-16")).toBe("waiting");
    expect(postedStatus({ ...base, approval: "rejected", active: false }, [], "2026-12-16")).toBe("rejected");
    expect(postedStatus(base, [], "2026-12-16")).toBe("open");
    expect(postedStatus({ ...base, category: "taikai", eventOn: "2026-12-15" }, [], "2026-12-16")).toBe("expired");
    expect(postedStatus({ ...base, active: false }, [], "2026-12-16")).toBe("removed");
    expect(postedStatus({ ...base, active: false, postedAs: "self" }, [{ status: "approved", memberId: "a" }], "2026-12-16")).toBe("done");
    expect(postedStatus({ ...base, active: false, postedAs: "self", escrow: 20 }, [], "2026-12-16")).toBe("withdrawn");
  });
  it("tallies takers, completions and payouts (donations per unit)", () => {
    const claims = [{ status: "approved", memberId: "a" }, { status: "approved", memberId: "a" }, { status: "abandoned", memberId: "b" }, { status: "active", memberId: "c" }];
    expect(postedTally(base, claims)).toEqual({ takers: 3, done: 2, working: 1, paid: 40 });
    expect(postedTally({ ...base, category: "donation", reward: 5 }, [{ status: "approved", memberId: "a", paidUnits: 3 }]).paid).toBe(15);
  });
});

describe("quests come from a board; chores paid by EMB (Sò, 2026-12-17)", () => {
  it("only the three boards give new quests", () => {
    expect(["emb", "boa", "bot"].every(isBoardGiver)).toBe(true);
    expect(isBoardGiver("self")).toBe(false);
    expect(isBoardGiver("club")).toBe(false);
  });
  it("a chore always goes to EMB, other types keep the picked board", () => {
    expect(giverFor("chore", "bot")).toBe("emb");
    expect(giverFor("stamina", "bot")).toBe("bot");
  });
  it("chores are paid from the EMB wallet, even old club or BoT ones", () => {
    expect(payingBoard({ postedAs: "club", category: "chore" })).toBe("emb");
    expect(payingBoard({ postedAs: "bot", category: "chore" })).toBe("emb");
    expect(payingBoard({ postedAs: "boa", category: "donation" })).toBe("boa");
    expect(payingBoard({ postedAs: "club", category: "creative" })).toBeNull();
    expect(payingBoard({ postedAs: "self", category: "chore" })).toBeNull();
  });
});
