import { describe, expect, it } from "vitest";
import { frameFor, materialFor, zodiacOf } from "./plates";

describe("plates", () => {
  it("material follows the grade", () => {
    expect(materialFor(null)).toBe("wood");
    expect(materialFor("3kyu")).toBe("wood");
    expect(materialFor("2kyu")).toBe("ceramic");
    expect(materialFor("1kyu")).toBe("ceramic");
    expect(materialFor("1dan")).toBe("bronze");
    expect(materialFor("2dan")).toBe("silver");
    expect(materialFor("3dan")).toBe("gold");
    expect(materialFor("4dan")).toBe("platinum");
    expect(materialFor("7dan")).toBe("celestial");
    expect(materialFor(null, 2)).toBe("silver");
  });
  it("border comes from the highest seat", () => {
    expect(frameFor([])).toBeNull();
    expect(frameFor([{ board: "bot", position: "deputy" }, { board: "boa", position: "member" }])).toMatchObject({ board: "bot", rank: 2 });
    expect(frameFor([{ board: "emb", position: "cfo" }])).toMatchObject({ board: "emb", rank: 2, label: "CFO · EMB" });
    expect(frameFor([{ board: "boa", position: "head" }])).toMatchObject({ rank: 3 });
  });
  it("star signs", () => {
    expect(zodiacOf("1994-11-19")).toBe("scorpio");
    expect(zodiacOf("2000-12-25")).toBe("capricorn");
    expect(zodiacOf("2000-01-05")).toBe("capricorn");
    expect(zodiacOf("2000-01-20")).toBe("aquarius");
    expect(zodiacOf("2000-03-21")).toBe("aries");
    expect(zodiacOf("")).toBeNull();
  });
});
