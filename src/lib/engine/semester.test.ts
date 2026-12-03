import { describe, expect, it } from "vitest";
import { applySemester, currentSemester, semesterDays, validateSemesters, type Semester } from "./semester";
import { SHINSEI_RULES } from "./defaults";

const S1: Semester = { id: "a", name: "Sem 1", startsOn: "2027-02-22", endsOn: "2027-06-13" };
const S2: Semester = { id: "b", name: "Sem 2", startsOn: "2027-06-14", endsOn: "2027-10-03" };

describe("semesters", () => {
  it("finds the current one and its length", () => {
    expect(currentSemester([S2, S1], "2027-03-01")?.id).toBe("a");
    expect(currentSemester([S1, S2], "2027-12-01")).toBeNull();
    expect(semesterDays(S1)).toBe(112);
  });
  it("rejects overlaps, reversed dates and duplicate names", () => {
    expect(validateSemesters([S1, S2])).toBeNull();
    expect(validateSemesters([S1, { ...S2, startsOn: "2027-06-01" }])).toMatch(/overlap/);
    expect(validateSemesters([{ ...S1, endsOn: "2027-01-01" }])).toMatch(/before/);
    expect(validateSemesters([S1, { ...S2, name: "sem 1" }])).toMatch(/same name/);
  });
  it("applies the current semester's length to decay wipe and buy-back window", () => {
    const r = applySemester({ ...SHINSEI_RULES, semesters: [S1] }, "2027-03-01");
    expect(r.shc.decay?.wipeAfterDays).toBe(112);
    expect(r.shc.buyBack.windowDays).toBe(112);
    expect(applySemester({ ...SHINSEI_RULES, semesters: [S1] }, "2027-08-01").shc.decay?.wipeAfterDays).toBe(120);
  });
});
