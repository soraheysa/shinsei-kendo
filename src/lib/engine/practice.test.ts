import { describe, expect, it } from "vitest";
import { cancelledDays, clubClock, isPracticeDay, nextPractice, practiceRules, practiceWindow } from "./practice";

// 2026-12-16 is a Wednesday. 10:30 UTC = 17:30 in Vietnam.
const at = (iso: string) => new Date(iso);
const rules = practiceRules(undefined);

describe("practice check-in window", () => {
  it("uses Mon/Wed/Fri 17:00-21:00 by default", () => {
    expect(rules).toMatchObject({ days: [1, 3, 5], start: "17:00", end: "21:00" });
  });

  it("reads the clock in Vietnam time", () => {
    expect(clubClock(at("2026-12-16T10:30:00Z"))).toEqual({ date: "2026-12-16", time: "17:30", dow: 3 });
    expect(clubClock(at("2026-12-16T18:00:00Z")).date).toBe("2026-12-17");
  });

  it("is open on Wednesday at 17:30 and closed before, after and on Tuesday", () => {
    expect(practiceWindow(rules, at("2026-12-16T10:30:00Z")).open).toBe(true);
    expect(practiceWindow(rules, at("2026-12-16T09:59:00Z"))).toMatchObject({ open: false, reason: "before" });
    expect(practiceWindow(rules, at("2026-12-16T14:00:00Z"))).toMatchObject({ open: false, reason: "after" });
    expect(practiceWindow(rules, at("2026-12-15T10:30:00Z"))).toMatchObject({ open: false, reason: "not_today" });
  });

  it("stays closed on an off day", () => {
    const r = practiceRules({ off: [{ from: "2026-12-14", to: "2026-12-20", reason: "Exam week" }] });
    expect(practiceWindow(r, at("2026-12-16T10:30:00Z"))).toMatchObject({ open: false, reason: "off", off: { reason: "Exam week" } });
    expect(isPracticeDay(r, "2026-12-18")).toBe(false);
    expect(nextPractice(r, "2026-12-16")).toBe("2026-12-21");
    expect(cancelledDays(r, "2026-12-14", 7).map((c) => c.date)).toEqual(["2026-12-14", "2026-12-16", "2026-12-18"]);
  });

  it("ignores bad saved values", () => {
    expect(practiceRules({ days: [9, 2, 2], start: "25:00", end: "08:00", off: [{ from: "x", to: "y", reason: "" }] }))
      .toEqual({ days: [2], start: "17:00", end: "21:00", off: [] });
  });
});
