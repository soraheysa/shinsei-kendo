import { describe, expect, it } from "vitest";
import { GRADES, gradeLabel, needsCertificate, validateAccess } from "./access";

describe("access rules", () => {
  it("board and admin need a board; owner doesn't", () => {
    expect(validateAccess("board", [])).toMatch(/at least one board/);
    expect(validateAccess("admin", [])).toMatch(/at least one board/);
    expect(validateAccess("owner", [])).toBeNull();
  });
  it("EMB is exclusive", () => {
    expect(validateAccess("board", [{ board: "emb", position: "head" }, { board: "boa", position: "member" }])).toMatch(/EMB/);
    expect(validateAccess("board", [{ board: "emb", position: "head" }])).toBeNull();
  });
  it("BoT and BoA can't lead each other", () => {
    expect(validateAccess("board", [{ board: "bot", position: "head" }, { board: "boa", position: "member" }])).toMatch(/Head or Deputy/);
    expect(validateAccess("board", [{ board: "bot", position: "member" }, { board: "boa", position: "deputy" }])).toMatch(/Head or Deputy/);
    expect(validateAccess("board", [{ board: "bot", position: "member" }, { board: "boa", position: "member" }])).toBeNull();
    expect(validateAccess("board", [{ board: "bot", position: "head" }])).toBeNull();
  });
  it("levels 4 and 5 can't sit on boards", () => {
    expect(validateAccess("shiaisha", [{ board: "bot", position: "member" }])).not.toBeNull();
  });
  it("grades", () => {
    expect(GRADES[0]).toBe("9kyu"); expect(GRADES.at(-1)).toBe("8dan");
    expect(needsCertificate("3kyu")).toBe(false); expect(needsCertificate("2kyu")).toBe(true); expect(needsCertificate("1dan")).toBe(true);
    expect(gradeLabel("1dan")).toBe("Shodan"); expect(gradeLabel("4kyu")).toBe("4 kyu");
  });
});
