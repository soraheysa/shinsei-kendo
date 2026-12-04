import { describe, expect, it } from "vitest";
import { signedInByEmailLink } from "./authMethod";

const tok = (amr: { method: string }[]) => `x.${btoa(JSON.stringify({ amr })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.y`;
describe("signedInByEmailLink", () => {
  it("flags magic-link sessions only", () => {
    expect(signedInByEmailLink(tok([{ method: "otp" }]))).toBe(true);
    expect(signedInByEmailLink(tok([{ method: "password" }]))).toBe(false);
    expect(signedInByEmailLink(tok([{ method: "recovery" }]))).toBe(false);
    expect(signedInByEmailLink(null)).toBe(false);
  });
});
