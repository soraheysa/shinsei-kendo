import { describe, expect, it } from "vitest";
import { describeTitle, ratingAt, seasonLine, seasonTitles, shownTitle, tierBonus, titleValue, titleWinners, DEFAULT_TITLES, type SeasonLine } from "./season";
import { computeAchievements, DEFAULT_ACHIEVEMENTS } from "./achievements";
import { SHINSEI_RULES } from "./defaults";
import type { BoutLine, Standing } from "./replay";

const tiers = SHINSEI_RULES.tiers;
const bout = (playedOn: string, result: "W" | "L", before: number, after: number, men = 0): BoutLine => ({
  matchId: playedOn + before, playedOn, side: "red", opponent: "x", result, ipponsFor: result === "W" ? 2 : 0, ipponsAgainst: result === "W" ? 0 : 2,
  ratingBefore: before, ratingAfter: after, expected: 0.5, k: 20, multiplier: 1, shcDelta: 0, tierBefore: "Gold", strikes: { men },
});
const player = (id: string, history: BoutLine[], rating: number): Standing => ({
  id, name: id, rating, peakRating: rating, tier: tiers[3], matches: history.length, rankedMatches: history.length, wins: 0, draws: 0, losses: 0, ipponsFor: 0, ipponsAgainst: 0,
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

describe("title criteria", () => {
  const b = (o: Partial<BoutLine>): BoutLine => ({ matchId: "m", playedOn: "2026-08-01", side: "red", opponent: "x", result: "W", ipponsFor: 1, ipponsAgainst: 0, ratingBefore: 1300, ratingAfter: 1310, expected: 0.5, k: 20, multiplier: 1, shcDelta: 0, tierBefore: "", ...o });
  const line = (history: BoutLine[]): SeasonLine => ({ id: "a", name: "A", bouts: history.length, wins: 0, ippons: history.reduce((n, x) => n + x.ipponsFor, 0), upsets: 0, ratingStart: 1300, ratingEnd: 1280, gain: -20, tier: SHINSEI_RULES.tiers[0], bonus: 0, history });
  const l = line([
    b({ result: "W", expected: 0.3, strikes: { men: 1 }, ratingAfter: 1350 }),
    b({ result: "W", expected: 0.6, strikes: { kote: 1 }, fullTime: true }),
    b({ result: "D", expected: 0.2, ipponsFor: 0, fullTime: true }),
    b({ result: "L", expected: 0.7, ipponsFor: 0 }),
  ]);
  it("filters W/D/L by win chance", () => {
    expect(titleValue({ key: "x", name: "x", metric: "wins" }, l)).toBe(2);
    expect(titleValue({ key: "x", name: "x", metric: "wins", chance: { op: "under", pct: 35 } }, l)).toBe(1);
    expect(titleValue({ key: "x", name: "x", metric: "losses", chance: { op: "over", pct: 65 } }, l)).toBe(1);
    expect(titleValue({ key: "x", name: "x", metric: "draws" }, l)).toBe(1);
  });
  it("covers Elo, ippon by type and drawn-out bouts", () => {
    expect(titleValue({ key: "x", name: "x", metric: "peak" }, l)).toBe(1350);
    expect(titleValue({ key: "x", name: "x", metric: "loss" }, l)).toBe(20);
    expect(titleValue({ key: "x", name: "x", metric: "ippons", target: "kote" }, l)).toBe(1);
    expect(titleValue({ key: "x", name: "x", metric: "ippons" }, l)).toBe(2);
    expect(titleValue({ key: "x", name: "x", metric: "fulltime" }, l)).toBe(2);
    expect(describeTitle({ key: "x", name: "x", metric: "wins", chance: { op: "under", pct: 35 } })).toBe("Most wins with under 35% win chance");
  });
});

describe("title thresholds", () => {
  const mk = (id: string, gain: number): SeasonLine => ({ id, name: id, bouts: 3, wins: 0, ippons: 0, upsets: 0, ratingStart: 1300, ratingEnd: 1300 + gain, gain, tier: SHINSEI_RULES.tiers[0], bonus: 0, history: [] });
  const lines = [mk("a", 120), mk("b", 80), mk("c", -60), mk("d", 150)];
  it("gives the title to everyone reaching the amount", () => {
    const w = titleWinners([{ key: "g", name: "Climber", metric: "gain", min: 100 }, { key: "l", name: "Slide", metric: "loss", min: 50 }, { key: "top", name: "Top", metric: "gain" }], lines);
    expect(w.g.sort()).toEqual(["a", "d"]);
    expect(w.l).toEqual(["c"]);
    expect(w.top).toEqual(["d"]);
    expect(describeTitle({ key: "g", name: "x", metric: "gain", min: 100 })).toBe("Elo gained over the season: 100 or more");
  });
});
