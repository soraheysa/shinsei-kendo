import { describe, expect, it } from "vitest";
import { CLAIMABLE_GRADES, danOf, isClaimable, validateClaim } from "./access";

describe("grade verification (Release 1)", () => {
  it("only 2 kyu and above can be claimed", () => {
    expect(CLAIMABLE_GRADES[0]).toBe("2kyu");
    expect(CLAIMABLE_GRADES).toContain("8dan");
    for (const g of ["9kyu", "5kyu", "3kyu"]) expect(isClaimable(g)).toBe(false);
    for (const g of ["2kyu", "1kyu", "1dan", "4dan"]) expect(isClaimable(g)).toBe(true);
  });
  it("a claim needs the certificate, issue date and place", () => {
    const ok = { grade: "1dan", issuedOn: "2024-05-01", issuedPlace: "VKF, Ho Chi Minh City", hasFile: true };
    expect(validateClaim(ok)).toBeNull();
    expect(validateClaim({ ...ok, grade: "3kyu" })).toMatch(/Board of Training/);
    expect(validateClaim({ ...ok, hasFile: false })).toMatch(/certificate/);
    expect(validateClaim({ ...ok, issuedOn: "" })).toMatch(/date/);
    expect(validateClaim({ ...ok, issuedOn: "2999-01-01" })).toMatch(/future/);
    expect(validateClaim({ ...ok, issuedPlace: " " })).toMatch(/where/);
  });
  it("dan number follows the grade", () => {
    expect(danOf("3dan")).toBe(3);
    expect(danOf("1kyu")).toBe(0);
    expect(danOf(null)).toBe(0);
  });
});
