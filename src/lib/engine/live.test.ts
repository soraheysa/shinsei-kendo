import { describe, expect, it } from "vitest";
import { marksFromState, reduceLive, type LiveEvent } from "./live";

let n = 0;
const id = () => `e${++n}`;
const T0 = 1_000_000;

describe("live recorder", () => {
  it("clock runs only while running", () => {
    const ev: LiveEvent[] = [
      { id: id(), kind: "start", wall: T0 },
      { id: id(), kind: "pause", wall: T0 + 30_000 },
      { id: id(), kind: "resume", wall: T0 + 50_000 },
    ];
    expect(reduceLive(ev, T0 + 60_000).elapsedMs).toBe(40_000);
  });

  it("second hansoku gives the opponent an H ippon; first ippon is circled", () => {
    const ev: LiveEvent[] = [
      { id: id(), kind: "start", wall: T0 },
      { id: "m1", kind: "ippon", wall: T0, at: 10_000, side: "red", target: "M" },
      { id: id(), kind: "hansoku", wall: T0, at: 20_000, side: "red", reason: "Out of bounds" },
      { id: id(), kind: "hansoku", wall: T0, at: 40_000, side: "red", reason: "Dropped shinai" },
    ];
    const st = reduceLive(ev, T0);
    expect(st.score).toEqual({ red: 1, white: 1 });
    expect(marksFromState(st)).toEqual({ red: ["Ⓜ"], white: ["H"] });
  });

  it("simultaneous second hansoku at 1–1 offsets: noted, removed, no ippon", () => {
    const ev: LiveEvent[] = [
      { id: id(), kind: "start", wall: T0 },
      { id: id(), kind: "ippon", wall: T0, at: 5_000, side: "red", target: "K" },
      { id: id(), kind: "ippon", wall: T0, at: 9_000, side: "white", target: "M" },
      { id: id(), kind: "hansoku", wall: T0, at: 10_000, side: "red", reason: "Out of bounds" },
      { id: id(), kind: "hansoku", wall: T0, at: 11_000, side: "white", reason: "Out of bounds" },
      { id: id(), kind: "hansoku_both", wall: T0, at: 20_000, reasonRed: "Out of bounds", reasonWhite: "Out of bounds" },
    ];
    const st = reduceLive(ev, T0);
    expect(st.score).toEqual({ red: 1, white: 1 });
    expect(st.pendingHansoku).toEqual({ red: 0, white: 0 });
    expect(st.hansoku.every((h) => h.cleared === "offset")).toBe(true);
  });

  it("cancelled ippon does not count and keeps its reason", () => {
    const ev: LiveEvent[] = [
      { id: id(), kind: "start", wall: T0 },
      { id: "x", kind: "ippon", wall: T0, at: 5_000, side: "white", target: "D" },
      { id: id(), kind: "cancel", wall: T0, at: 7_000, ref: "x", reason: "Celebration (gattsu pose)" },
    ];
    const st = reduceLive(ev, T0);
    expect(st.score.white).toBe(0);
    expect(st.cancelled[0].reason).toMatch(/Celebration/);
  });

  it("two ippon ends the bout with a winner", () => {
    const ev: LiveEvent[] = [
      { id: id(), kind: "start", wall: T0 },
      { id: id(), kind: "ippon", wall: T0, at: 5_000, side: "white", target: "M", technique: "Debana men" },
      { id: id(), kind: "ippon", wall: T0, at: 50_000, side: "white", target: "D", technique: "Men kaeshi dō" },
    ];
    const st = reduceLive(ev, T0);
    expect(st.winner).toBe("white");
    expect(st.ippons.map((i) => i.technique)).toEqual(["Debana men", "Men kaeshi dō"]);
  });
});
