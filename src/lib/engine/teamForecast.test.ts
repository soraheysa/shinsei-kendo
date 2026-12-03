import { describe, expect, it } from "vitest";
import { teamForecast } from "./teamForecast";
import type { TeamPlan } from "./team";

const even = () => ({ red: 0.4, draw: 0.2, white: 0.4 });
const strongRed = () => ({ red: 0.7, draw: 0.2, white: 0.1 });
const plan = (format: TeamPlan["format"], daihyosen: boolean): TeamPlan => ({
  format, daihyosen, red: { name: "A", players: ["a1", "a2", "a3"] }, white: { name: "B", players: ["b1", "b2", "b3"] },
});
const sum = (f: { red: number; draw: number; white: number }) => f.red + f.draw + f.white;

describe("team forecast", () => {
  for (const format of ["positional", "kachinuki"] as const) {
    it(`${format}: chances add up to 1 and favour the stronger team`, () => {
      const f = teamForecast(plan(format, false), strongRed);
      expect(sum(f)).toBeCloseTo(1, 9);
      expect(f.red).toBeGreaterThan(f.white);
    });
    it(`${format}: even teams are symmetric, daihyosen removes the draw`, () => {
      const f = teamForecast(plan(format, false), even);
      expect(f.red).toBeCloseTo(f.white, 9);
      const d = teamForecast(plan(format, true), even);
      expect(d.draw).toBeCloseTo(0, 9);
      expect(sum(d)).toBeCloseTo(1, 9);
    });
  }
});
