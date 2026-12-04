import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expectedScore, kFactor, ipponFactor, timeFactor, eloUpdate } from "./elo";
import { legacyBout } from "./legacy";
import { LEGACY_ROSTER, parseLegacyPsv, slugify } from "./legacyImport";
import { SHINSEI_RULES } from "./defaults";
import { replay } from "./replay";

const p = { ...SHINSEI_RULES.elo, regulationSec: 180 };

describe("Kendo Elo spec", () => {
  it("K-factor calibration curve", () => {
    expect(kFactor(0, p)).toBe(50);
    expect(kFactor(30, p)).toBe(26);
    expect(kFactor(200, p)).toBeCloseTo(13.636, 3);
  });
  it("ippon factor table", () => {
    expect(ipponFactor(2, 0, false, p)).toBe(1.5);
    expect(ipponFactor(2, 1, false, p)).toBe(1.2);
    expect(ipponFactor(1, 0, false, p)).toBe(1.1);
    expect(ipponFactor(1, 1, true, p)).toBe(1.1);
    expect(ipponFactor(0, 0, true, p)).toBe(1.0);
  });
  it("time factor bounds", () => {
    expect(timeFactor(0, false, false, p)).toBe(1.5);
    expect(timeFactor(180, false, false, p)).toBe(1);
    expect(timeFactor(250, false, false, p)).toBe(1); // encho overrun clamps
    expect(timeFactor(30, true, false, p)).toBe(1); // draws
  });
  it("worked example from the spec (A 1500/N30 beats B 1600/N200, 2-1 at 150s)", () => {
    expect(expectedScore(1500, 1600)).toBeCloseTo(0.36, 2);
    const M = ipponFactor(2, 1, false, p) * timeFactor(150, false, false, p);
    expect(M).toBeCloseTo(1.3, 2);
    const a = eloUpdate(1500, 1600, 30, 1, M, p);
    const b = eloUpdate(1600, 1500, 200, 0, M, p);
    expect(a.after).toBeCloseTo(1521.6, 0);
    expect(b.after).toBeCloseTo(1588.7, 0);
  });
});

describe("legacy sheet parity", () => {
  const matches = parseLegacyPsv(readFileSync("data/legacy-shiai-2026.psv", "utf8"));
  it("parses all 142 bouts", () => expect(matches).toHaveLength(142));

  it("reproduces Tier Ranking current Rank Points and win/draw/loss", () => {
    const expected: Record<string, [number, number, number, number]> = {
      // name: [current score, W, D, L] from the sheet on 2026-12-03
      "Sò": [213, 50, 5, 1], "Dũng": [146, 1, 1, 3], "Thông": [147, 26, 7, 12],
      "Khoa (nitou)": [99, 10, 11, 15], "Bảo": [75, 2, 3, 5], "Khoa (itto)": [75, 5, 3, 5],
      "An": [63, 5, 8, 11], "Kevin": [25, 1, 2, 16], "Trung": [13, 1, 6, 3],
      "Mizuki": [27, 3, 8, 14], "Phanh": [8, 2, 2, 5], "Duy": [16, 4, 8, 20],
    };
    const tally = new Map<string, { score: number; w: number; d: number; l: number }>();
    for (const r of LEGACY_ROSTER) tally.set(slugify(r.name), { score: r.startScore, w: 0, d: 0, l: 0 });
    for (const m of matches) {
      const b = legacyBout(m);
      for (const side of ["red", "white"] as const) {
        const t = tally.get(m[side])!;
        t.score += b[side].score;
        if (b.outcome === side) t.w++; else if (b.outcome === "draw") t.d++; else t.l++;
      }
    }
    for (const [name, [score, w, d, l]] of Object.entries(expected)) {
      const t = tally.get(slugify(name))!;
      // The sheet displays Rank Points rounded to whole numbers.
      expect({ name, w: t.w, d: t.d, l: t.l }).toEqual({ name, w, d, l });
      expect(Math.abs(t.score - score), `${name} score ${t.score} vs sheet ${score}`).toBeLessThanOrEqual(0.5);
    }
  });

  it("Kendo Elo replay is zero-sum on SHC and deterministic", () => {
    const seeds = LEGACY_ROSTER.map((r) => ({ id: slugify(r.name), name: r.name, startShc: r.startShc }));
    const a = replay(seeds, matches, SHINSEI_RULES);
    const b = replay(seeds, matches, SHINSEI_RULES);
    let shc = 0;
    for (const s of a.values()) shc += s.shcFromMatches;
    expect(shc).toBe(0);
    expect([...a.values()].map((s) => s.rating)).toEqual([...b.values()].map((s) => s.rating));
  });
});

import { modifierForItem as _mfi } from "./modifiers";
describe("modifierForItem", () => {
  it("matches market items by name, ignoring case and spaces", () => {
    expect(_mfi("0.5 Ippon head start")?.key).toBe("half_head");
    expect(_mfi("  1 ippon HEAD start ")?.key).toBe("one_head");
    expect(_mfi("Bokuto")).toBeUndefined();
  });
});
