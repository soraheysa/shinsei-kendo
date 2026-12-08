import { describe, expect, it } from "vitest";
import { declarableGrades, entryFor, entryRating } from "./entry";

describe("entry rules for new members", () => {
  it("gives Sò's absolute entry Elo by grade", () => {
    expect(["3kyu", "2kyu", "1kyu", "1dan", "2dan", "3dan", "4dan", "5dan"].map((g) => entryRating(g))).toEqual([100, 200, 400, 700, 1000, 1400, 1700, 2000]);
  });
  it("caps 5 dan and above at 2000", () => {
    expect(entryRating("6dan")).toBe(2000);
    expect(entryRating("8dan")).toBe(2000);
  });
  it("has no entry Elo below 3 kyu or without a grade", () => {
    expect(entryRating("4kyu")).toBeNull();
    expect(entryRating(null)).toBeNull();
  });
  it("makes 4 kyu+ bogu and 3 kyu+ shiaisha", () => {
    expect(entryFor("5kyu")).toEqual({ bogu: false, shiaisha: false, rating: null });
    expect(entryFor("4kyu")).toEqual({ bogu: true, shiaisha: false, rating: null });
    expect(entryFor("3kyu")).toEqual({ bogu: true, shiaisha: true, rating: 100 });
    expect(entryFor("1dan")).toEqual({ bogu: true, shiaisha: true, rating: 700 });
  });
  it("lets newcomers declare 4 kyu and up", () => {
    expect(declarableGrades()[0]).toBe("4kyu");
    expect(declarableGrades()).toContain("8dan");
    expect(declarableGrades()).not.toContain("5kyu");
  });
});
