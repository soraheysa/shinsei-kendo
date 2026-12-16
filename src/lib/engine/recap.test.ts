import { describe, expect, it } from "vitest";
import { semesterRecap } from "./recap";
import type { BoutLine } from "./replay";

const bout = (playedOn: string, opponent: string, result: "W" | "D" | "L", before: number, after: number, expected: number, men = 0, kote = 0): BoutLine => ({
  matchId: playedOn + opponent, playedOn, side: "red", opponent, result, ipponsFor: men + kote, ipponsAgainst: result === "L" ? 2 : 0,
  ratingBefore: before, ratingAfter: after, expected, k: 20, multiplier: 1, shcDelta: 0, tierBefore: "Gold", strikes: { men, kote },
});

const names = new Map([["a", "An"], ["b", "Bảo"]]);
const base = { from: "2026-09-01", to: "2026-12-31", ledger: [], checkIns: [], medals: [], startRating: 700, names };

describe("semesterRecap", () => {
  it("counts only the semester's bouts and tracks Elo from the last bout before it", () => {
    const r = semesterRecap({ ...base, history: [
      bout("2026-06-01", "a", "W", 700, 720, 0.5, 2),
      bout("2026-09-05", "a", "W", 720, 740, 0.3, 1, 1),
      bout("2026-09-12", "b", "W", 740, 755, 0.6, 2),
      bout("2026-10-01", "a", "L", 755, 745, 0.5),
      bout("2026-10-08", "a", "D", 745, 746, 0.5),
    ] });
    expect(r).toMatchObject({ bouts: 4, wins: 2, draws: 1, losses: 1, winRate: 50, eloStart: 720, eloEnd: 746, eloChange: 26, peak: 755, ippons: 4, longestStreak: 2 });
    expect(r.favourite).toEqual({ target: "men", count: 3 });
    expect(r.bestWin).toEqual({ opponent: "An", on: "2026-09-05", chance: 30 });
    expect(r.topRival).toEqual({ opponent: "An", bouts: 3, wins: 1 });
  });

  it("handles a semester with no bouts", () => {
    const r = semesterRecap({ ...base, history: [], ledger: [{ on: "2026-09-02", amount: 100, dir: "in" }, { on: "2026-08-01", amount: 50, dir: "in" }], checkIns: ["2026-09-02", "2026-09-02", "2026-09-04"] });
    expect(r).toMatchObject({ bouts: 0, winRate: null, eloStart: 700, eloEnd: 700, eloChange: 0, bestWin: null, topRival: null, shcIn: 100, checkIns: 2 });
  });
});
