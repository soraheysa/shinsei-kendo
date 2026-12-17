import { describe, expect, it } from "vitest";
import { computeAchievements } from "./achievements";
import { SHINSEI_RULES } from "./defaults";
import type { BoutLine, Standing } from "./replay";

const bout = (i: number, result: "W" | "D" | "L", f: number, a: number, expected = 0.5, after = 1300): BoutLine => ({
  matchId: `m${i}`, playedOn: `2027-01-${String(1 + Math.floor(i / 3)).padStart(2, "0")}`, side: "red", opponent: "x", result,
  ipponsFor: f, ipponsAgainst: a, ratingBefore: 1290, ratingAfter: after, expected, k: 20, multiplier: 1, shcDelta: 0, tierBefore: "Silver",
});

describe("achievements", () => {
  const history = [bout(0, "W", 2, 0, 0.3), bout(1, "W", 2, 0), bout(2, "W", 1, 0, 0.5, 1490), bout(3, "L", 0, 1), bout(4, "W", 1, 1)];
  const st: Standing = {
    id: "a", name: "A", rating: 1400, peakRating: 1490, tier: SHINSEI_RULES.tiers[2], matches: 5, rankedMatches: 5, wins: 4, draws: 0, losses: 1,
    ipponsFor: 6, ipponsAgainst: 2, targets: { men: 5, kote: 1, do: 0, tsuki: 0, hansoku: 0 }, shcFromMatches: 0, history,
  };
  const a = Object.fromEntries(computeAchievements(st, SHINSEI_RULES.tiers, { challengesSent: ["2027-01-02"], betsWon: [{ on: "2027-01-03", odds: 5.2 }] }).map((x) => [x.def.key, x]));
  it("counts streaks, upsets and clean sheets", () => {
    expect(a.streak.value).toBe(3);
    expect(a.streak.medal).toBe("bronze");
    expect(a.upset.medal).toBe("bronze");
    expect(a.wall.medal).toBe("bronze");
    expect(a.marathon.medal).toBe("bronze");
    expect(a.nihon).toMatchObject({ value: 2, medal: "bronze" });
  });
  it("ranks the peak tier and records when it was reached", () => {
    expect(a.climber.medal).toBe("silver"); // peak 1490 = Diamond
    expect(a.climber.dates[1]).toBe("2027-01-01");
  });
  it("uses technique totals and community facts", () => {
    expect(a.men.medal).toBe("bronze");
    expect(a.challenger.medal).toBe("bronze");
    expect(a.longshot.medal).toBe("silver");
    expect(a.wins).toMatchObject({ value: 4, medal: null, next: 5 });
  });
  it("counts quests by type, bounties and quests posted", () => {
    const q = Object.fromEntries(computeAchievements(st, SHINSEI_RULES.tiers, {
      challengesSent: [], betsWon: [],
      questsDone: [{ on: "2027-01-01", category: "stamina" }, { on: "2027-01-02", category: "stamina" }, { on: "2027-01-03", category: "stamina" }, { on: "2027-01-04", category: "bounty" }],
      bountiesOn: ["2027-01-05"], questsPosted: ["2027-01-06"],
    }).map((x) => [x.def.key, x]));
    expect(q.quests).toMatchObject({ value: 4, medal: "bronze" });
    expect(q.quest_stamina).toMatchObject({ value: 3, medal: "bronze" });
    expect(q.quest_chore.value).toBe(0);
    expect(q.bounty_hunter.medal).toBe("bronze");
    expect(q.wanted.medal).toBe("bronze");
    expect(q.quest_giver.dates[0]).toBe("2027-01-06");
  });
});
