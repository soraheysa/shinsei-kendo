import { describe, expect, it } from "vitest";
import { adjustedExpected, forecast } from "./forecast";
import { reduceLive, type LiveEvent } from "./live";
import { resolveRules } from "./modifiers";

const plain = resolveRules([]);

describe("forecast", () => {
  it("is symmetric for equal players and sums to 1", () => {
    const f = forecast({ eloExpected: 0.5, rules: plain, secondsLeft: 90 });
    expect(f.red).toBeCloseTo(f.white, 6);
    expect(f.red + f.draw + f.white).toBeCloseTo(1, 6);
    expect(f.expected).toBeCloseTo(0.5, 6);
    expect(f.draw).toBeGreaterThan(0.2); // the club draws a lot in 90 s
  });

  it("favours the stronger player and updates after an ippon", () => {
    const pre = forecast({ eloExpected: 0.7, rules: plain, secondsLeft: 90 });
    expect(pre.red).toBeGreaterThan(pre.white);
    const afterWhiteIppon = forecast({ eloExpected: 0.7, rules: plain, score: { red: 0, white: 1 }, secondsLeft: 60 });
    expect(afterWhiteIppon.white).toBeGreaterThan(pre.white);
    const late = forecast({ eloExpected: 0.7, rules: plain, score: { red: 0, white: 1 }, secondsLeft: 5 });
    expect(late.white).toBeGreaterThan(afterWhiteIppon.white);
  });

  it("buffs raise and nerfs lower the odds", () => {
    const base = forecast({ eloExpected: 0.5, rules: plain, secondsLeft: 90 }).red;
    for (const key of ["half_head", "one_head", "double_ippon"]) {
      expect(forecast({ eloExpected: 0.5, rules: resolveRules([{ key, by: "red" }]), secondsLeft: 90 }).red).toBeGreaterThan(base);
    }
    for (const key of ["need3", "toriketsu", "no_men"]) {
      const r = resolveRules([{ key, by: "white" }]); // white's nerf lands on red
      expect(forecast({ eloExpected: 0.5, rules: r, secondsLeft: 90 }).red).toBeLessThan(base);
    }
  });

  it("½ ippon head start turns every level finish into a win", () => {
    const r = resolveRules([{ key: "half_head", by: "red" }]);
    const f = forecast({ eloExpected: 0.5, rules: r, secondsLeft: 90 });
    expect(f.draw).toBe(0);
  });

  it("leaves Elo untouched without modifiers and shrinks the buffed side's expectation gain", () => {
    expect(adjustedExpected(0.6, plain, 90)).toBeCloseTo(0.6, 6);
    expect(adjustedExpected(0.6, resolveRules([{ key: "one_head", by: "red" }]), 90)).toBeGreaterThan(0.6);
    expect(adjustedExpected(0.6, resolveRules([{ key: "need3", by: "white" }]), 90)).toBeLessThan(0.6);
  });
});

const ev = (e: Partial<LiveEvent> & { kind: LiveEvent["kind"] }, i: number) => ({ id: `e${i}`, wall: i * 1000, at: i * 1000, ...e }) as LiveEvent;
const run = (list: (Partial<LiveEvent> & { kind: LiveEvent["kind"] })[], rules = plain) => reduceLive(list.map(ev), 1e9, rules);

describe("modifiers on the scoreboard", () => {
  it("ippon ×2: one ippon wins", () => {
    const st = run([{ kind: "start" }, { kind: "ippon", side: "red", target: "M" } as never], resolveRules([{ key: "double_ippon", by: "red" }]));
    expect(st.score.red).toBe(2);
    expect(st.winner).toBe("red");
  });
  it("needs 3: two ippon don't win", () => {
    const r = resolveRules([{ key: "need3", by: "white" }]);
    const st = run([{ kind: "start" }, { kind: "ippon", side: "red", target: "M" } as never, { kind: "ippon", side: "red", target: "K" } as never], r);
    expect(st.score.red).toBe(2);
    expect(st.winner).toBeNull();
    const st3 = run([{ kind: "start" }, ...[0, 1, 2].map(() => ({ kind: "ippon", side: "red", target: "M" }) as never)], r);
    expect(st3.winner).toBe("red");
  });
  it("½ ippon wins a level bout at time-up, but 1 ippon still decides normally", () => {
    const r = resolveRules([{ key: "half_head", by: "white" }]);
    expect(run([{ kind: "start" }, { kind: "end" }], r).winner).toBe("white");
    expect(run([{ kind: "start" }, { kind: "ippon", side: "red", target: "M" } as never, { kind: "ippon", side: "white", target: "M" } as never, { kind: "end" }], r).winner).toBe("white");
    expect(run([{ kind: "start" }, { kind: "ippon", side: "red", target: "M" } as never, { kind: "end" }], r).winner).toBe("red");
  });
  it("head start, banned target and toriketsu", () => {
    expect(run([{ kind: "start" }], resolveRules([{ key: "one_head", by: "red" }])).score.red).toBe(1);
    const noMen = run([{ kind: "start" }, { kind: "ippon", side: "red", target: "M" } as never], resolveRules([{ key: "no_men", by: "white" }]));
    expect(noMen.score.red).toBe(0);
    expect(noMen.cancelled[0].reason).toMatch(/Men/);
    const tori = run([{ kind: "start" }, { kind: "ippon", side: "red", target: "K" } as never, { kind: "ippon", side: "red", target: "M" } as never], resolveRules([{ key: "toriketsu", by: "white" }]));
    expect(tori.score.red).toBe(1);
    expect(tori.cancelled[0].reason).toMatch(/Toriketsu/);
  });
  it("starting hansoku: two give the opponent an ippon at 0:00", () => {
    const st = run([{ kind: "start" }], resolveRules([{ key: "hansoku2", by: "white" }]));
    expect(st.score.white).toBe(1);
    expect(st.ippons[0].target).toBe("H");
    const one = run([{ kind: "start" }, { kind: "hansoku", side: "red", reason: "x" } as never], resolveRules([{ key: "hansoku1", by: "white" }]));
    expect(one.score.white).toBe(1);
  });
  it("encho is sudden death", () => {
    const st = run([{ kind: "start" }, { kind: "pause" }, { kind: "encho" }, { kind: "resume" }, { kind: "ippon", side: "white", target: "K" } as never]);
    expect(st.winner).toBe("white");
  });
});

import { replay } from "./replay";
import { SHINSEI_RULES } from "./defaults";
import type { MatchRecord } from "./types";

describe("Elo with modifiers", () => {
  const players = [{ id: "a", name: "A", startShc: 0 }, { id: "b", name: "B", startShc: 0 }];
  const bout = (extra: Partial<MatchRecord>): MatchRecord => ({ id: "m", playedOn: "2026-12-04", seq: 1, red: "a", white: "b", redMarks: ["Ⓜ"], whiteMarks: [], durationSec: 90, encho: false, bet: 0, ...extra });
  const gain = (m: MatchRecord) => { const st = replay(players, [m], SHINSEI_RULES).get("a")!; return st.rating - st.history[0].ratingBefore; };

  it("a buffed win earns less, a win against a nerf-free opponent while nerfed earns more", () => {
    const plain = gain(bout({}));
    expect(gain(bout({ modifiers: [{ key: "one_head", by: "red" }] }))).toBeLessThan(plain);
    expect(gain(bout({ modifiers: [{ key: "need3", by: "white" }] }))).toBeGreaterThan(plain);
  });

  it("uses the recorded outcome for a ½-ippon tiebreak win at 0–0", () => {
    const st = replay(players, [bout({ redMarks: [], outcome: "white", modifiers: [{ key: "half_head", by: "white" }] })], SHINSEI_RULES);
    expect(st.get("b")!.wins).toBe(1);
  });
});
