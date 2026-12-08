import { describe, expect, it } from "vitest";
import { checkInWindow, fineFor, outcomeOf, planningDays, reviewOpen, sessionProblem, streakBefore, tally, topCells, SLOT_HOURS } from "./training";

const s = { heldOn: "2026-12-12", startsAt: "18:00", endsAt: "20:00" }; // a Saturday

describe("special training", () => {
  it("offers 9 AM to 9 PM start cells (last ends 10 PM)", () => {
    expect(SLOT_HOURS[0]).toBe(9);
    expect(SLOT_HOURS.at(-1)).toBe(21);
  });
  it("lists only weekends", () => {
    expect(planningDays("2026-12-08", 2)).toEqual(["2026-12-12", "2026-12-13", "2026-12-19", "2026-12-20"]);
    expect(planningDays("2026-12-13", 1)).toEqual(["2026-12-13", "2026-12-19"]);
  });
  it("validates session times", () => {
    expect(sessionProblem("2026-12-12", "18:00", "20:00")).toBeNull();
    expect(sessionProblem("2026-12-11", "18:00", "20:00")).toMatch(/Saturdays/);
    expect(sessionProblem("2026-12-12", "08:30", "10:00")).toMatch(/9:00/);
    expect(sessionProblem("2026-12-12", "21:00", "22:30")).toMatch(/10:00/);
    expect(sessionProblem("2026-12-12", "20:00", "18:00")).toMatch(/after/);
    expect(sessionProblem("2026-12-12", "18:00", "20:00", "2026-12-13")).toMatch(/passed/);
  });
  it("marks late after 30 minutes, club time", () => {
    expect(outcomeOf(s, null)).toBe("absent");
    expect(outcomeOf(s, "2026-12-12T11:30:00Z")).toBe("on_time"); // 18:30 +07
    expect(outcomeOf(s, "2026-12-12T11:30:01Z")).toBe("late");
  });
  it("opens check-in an hour early and closes at the end; review after the day", () => {
    expect(checkInWindow(s, new Date("2026-12-12T09:59:00Z"))).toBe("early");
    expect(checkInWindow(s, new Date("2026-12-12T10:00:00Z"))).toBe("open");
    expect(checkInWindow(s, new Date("2026-12-12T13:01:00Z"))).toBe("closed");
    expect(reviewOpen(s, new Date("2026-12-12T16:59:00Z"))).toBe(false);
    expect(reviewOpen(s, new Date("2026-12-12T17:00:00Z"))).toBe(true);
  });
  it("compounds fines by 1.2 per consecutive miss", () => {
    expect(fineFor("absent", 0)).toBe(10);
    expect(fineFor("absent", 1)).toBe(12);
    expect(fineFor("absent", 2)).toBe(14);
    expect(fineFor("late", 0)).toBe(5);
    expect(fineFor("late", 3)).toBe(9);
    expect(fineFor("on_time", 4)).toBe(0);
    expect(fineFor("excused", 4)).toBe(0);
  });
  it("counts streaks: on time resets, excused is skipped", () => {
    expect(streakBefore([])).toBe(0);
    expect(streakBefore(["absent", "late"])).toBe(2);
    expect(streakBefore(["absent", "on_time", "late"])).toBe(1);
    expect(streakBefore(["absent", "excused", "late"])).toBe(2);
  });
  it("tallies votes", () => {
    const c = tally([{ slotOn: "2026-12-12", hour: 18 }, { slotOn: "2026-12-12", hour: 18 }, { slotOn: "2026-12-13", hour: 9 }]);
    expect(topCells(c, 1)).toEqual([{ slotOn: "2026-12-12", hour: 18, votes: 2 }]);
  });
});
