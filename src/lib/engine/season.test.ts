import { describe, expect, it } from "vitest";
import { ratingAt, seasonLine, seasonTitles, shownTitle, tierBonus, titleWinners, DEFAULT_TITLES } from "./season";
import { computeAchievements, DEFAULT_ACHIEVEMENTS } from "./achievements";
import { SHINSEI_RULES } from "./defaults";
import type { BoutLine, Standing } from "./replay";

const tiers = SHINSEI_RULES.tiers;
const bout = (playedOn: string, result: "W" | "L", before: number, after: number, men = 0): BoutLine => ({
  matchId: playedOn + before, playedOn, side: "red", opponent: "x", result, ipponsFor: result === "W" ? 2 : 0, ipponsAgainst: result === "W" ? 0 : 2,
  ratingBefore: before, ratingAfter: after, expected: 0.5, k: 20, multiplier: 1, shcDelta: 0, tierBefore: "Gold", strikes: { men },
});
const player = (id: string, history: BoutLine[], rating: number): Standing => ({
  id, name: id, rating, peakRating: rating, tier: tiers[3], matches: history.length, wins: 0, draws: 0, losses: 0, ipponsFor: 0, ipponsAgainst: 0,
  targets: { men: history.reduce((n, h) => n + (h.strikes?.men ?? 0), 0), kote: 0, do: 0, tsuki: 0, hansoku: 0 }, shcFromMatches: 0, history,
});

describe("season reset", () => {
  const a = player("a", [bout("2026-08-01", "W", 1300, 1330, 2), bout("2026-10-01", "W", 1330, 1360, 2), bout("2027-02-01", "L", 1360, 1340)], 1340);
  const b = player("b", [bout("2026-09-01", "L", 1500, 1490)], 1490);
  const c = player("c", [], 1250);
  it("uses the rating at season end, not today", () => {
    expect(ratingAt(a, "2026-12-31")).toBe(1360);
    const l = seasonLine(a, tiers, "2026-07-01", "2026-12-31");
    expect(l).toMatchObject({ bouts: 2, wins: 2, ratingStart: 1300, ratingEnd: 1360, gain: 60, bonus: 40 });
    expect(l.tier.name).toBe("Gold");
  });
  it("only pays the bonus to members who fought that season", () => {
    expect(seasonLine(c, tiers, "2026-07-01", "2026-12-31").bonus).toBe(0);
    expect(tierBonus({ rank: 2, name: "x", role: "", min: 0 })).toBe(80);
  });
  it("gives titles to the top member (no bouts, no title)", () => {
    const lines = [a, b, c].map((p) => seasonLine(p, tiers, "2026-07-01", "2026-12-31"));
    const w = titleWinners(DEFAULT_TITLES, lines);
    expect(w.champion).toEqual(["b"]);
    expect(w.rising).toEqual(["a"]);
    expect(w.warrior).toEqual(["a"]);
    expect(w.spirit).toBeUndefined();
  });
  it("seasonal achievements count only from the season start", () => {
    const facts = { challengesSent: [], betsWon: [] };
    const all = computeAchievements(a, tiers, facts, DEFAULT_ACHIEVEMENTS);
    const season = computeAchievements(a, tiers, facts, DEFAULT_ACHIEVEMENTS, "2027-01-01");
    expect(all.find((x) => x.def.key === "wins")!.value).toBe(2);
    expect(season.find((x) => x.def.key === "wins")!.value).toBe(0);
    // Permanent ones keep the whole history.
    expect(season.find((x) => x.def.key === "men")!.value).toBe(4);
  });
  it("shows a chosen title only while the member holds it; anytime titles skip the season reset", () => {
    const awards = [{ season: "s1", seasonName: "Sem 1", title: "champion", titleName: "Season Champion", member: "a" }];
    expect(shownTitle(awards, { a: "s1:champion" }, "a")).toBe("Season Champion");
    expect(shownTitle(awards, { b: "s1:champion" }, "b")).toBeNull();
    expect(shownTitle(awards, {}, "a")).toBeNull();
    expect(seasonTitles().some((t) => t.key === "taikai")).toBe(false);
  });
});
