import { describe, expect, it } from "vitest";
import { DEFAULT_SHEETS, canExamine, cleanScores, gradingRules, needsVenue, parseSheet, sheetFor, sheetText, suggest, tally } from "./grading";

describe("grading sheets", () => {
  it("2 kyu drops the waza and adds jigeiko and kihon", () => {
    const keys = DEFAULT_SHEETS["2kyu"].map((c) => c.key);
    expect(keys).toContain("jigeiko");
    expect(keys).toContain("kihon");
    expect(keys).not.toContain("oki_men");
    expect(DEFAULT_SHEETS.kyu.filter((c) => c.group === "Waza")).toHaveLength(5);
  });
  it("picks a sheet per target; 1 kyu+ has none and needs a venue", () => {
    expect(sheetFor("kyu")).toBe("kyu");
    expect(sheetFor("bogu")).toBe("kyu");
    expect(sheetFor("2kyu")).toBe("2kyu");
    expect(sheetFor("1kyu")).toBeNull();
    expect(needsVenue(["kyu", "2kyu"])).toBe(false);
    expect(needsVenue(["kyu", "1kyu"])).toBe(true);
  });
  it("examiners are verified 3 dan and above", () => {
    expect(canExamine("3dan", true)).toBe(true);
    expect(canExamine("5dan", true)).toBe(true);
    expect(canExamine("2dan", true)).toBe(false);
    expect(canExamine("4dan", false)).toBe(false);
  });
  it("cleans scores 1-10", () => {
    const sheet = DEFAULT_SHEETS["2kyu"];
    const all = Object.fromEntries(sheet.map((c) => [c.key, "7"]));
    expect(cleanScores(sheet, all)).toEqual({ scores: Object.fromEntries(sheet.map((c) => [c.key, 7])) });
    expect("error" in cleanScores(sheet, { ...all, kamae: "11" })).toBe(true);
    expect("error" in cleanScores(sheet, { ...all, kamae: "" })).toBe(true);
  });
  it("averages examiners and suggests a result", () => {
    const sheet = [{ key: "a", label: "A" }, { key: "b", label: "B" }];
    const t = tally(sheet, [
      { examiner: "x", scores: { a: 8, b: 6 }, comment: null, updatedAt: "" },
      { examiner: "y", scores: { a: 9, b: 7 }, comment: null, updatedAt: "" },
    ]);
    expect(t.byItem).toEqual({ a: 8.5, b: 6.5 });
    expect(t.average).toBe(7.5);
    const r = gradingRules();
    expect(suggest(r, "kyu", 7.5)).toEqual({ kind: "kyu", bogu: true, grade: "4kyu" });
    expect(suggest(r, "kyu", 2)).toEqual({ kind: "kyu", bogu: false, grade: null });
    expect(suggest(r, "2kyu", 6)).toEqual({ kind: "pass", pass: true });
    expect(suggest(r, "1kyu", 9)).toBeNull();
    expect(suggest(r, "kyu", null)).toBeNull();
  });
  it("round-trips the sheet editor and keeps old keys", () => {
    const text = sheetText(DEFAULT_SHEETS.kyu);
    expect(parseSheet(text, DEFAULT_SHEETS.kyu)).toEqual(DEFAULT_SHEETS.kyu);
    expect(parseSheet("")).toBe("A sheet needs at least one item.");
    expect(typeof parseSheet("A\na")).toBe("string");
  });
});
