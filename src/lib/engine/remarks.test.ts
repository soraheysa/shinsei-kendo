import { describe, expect, it } from "vitest";
import { canEditRemark, canReadRemark, parseRemarkLink, remarkKind, remarkProblem, sortRemarks } from "./remarks";

const bot = { memberId: "m-bot", profileId: "p-bot", botPlus: true, admin: false };
const admin = { memberId: "m-adm", profileId: "p-adm", botPlus: true, admin: true };
const self = { memberId: "m1", profileId: "p1", botPlus: false, admin: false };
const other = { memberId: "m2", profileId: "p2", botPlus: false, admin: false };

describe("coach remarks", () => {
  it("parses the link choice", () => {
    expect(parseRemarkLink("general")).toEqual({ matchId: null, sessionId: null });
    expect(parseRemarkLink("")).toEqual({ matchId: null, sessionId: null });
    expect(parseRemarkLink("bout:abc")).toEqual({ matchId: "abc", sessionId: null });
    expect(parseRemarkLink("training:xyz")).toEqual({ matchId: null, sessionId: "xyz" });
    expect(parseRemarkLink("bout:")).toBeNull();
    expect(parseRemarkLink("quest:1")).toBeNull();
  });
  it("names the kind", () => {
    expect(remarkKind({ matchId: null, sessionId: null })).toBe("general");
    expect(remarkKind({ matchId: "a", sessionId: null })).toBe("bout");
    expect(remarkKind({ matchId: null, sessionId: "s" })).toBe("training");
  });
  it("checks the body", () => {
    expect(remarkProblem("  ")).toMatch(/Write/);
    expect(remarkProblem("x".repeat(4001))).toMatch(/4000/);
    expect(remarkProblem("Good seme")).toBeNull();
  });
  it("shows remarks to the member and BoT+, hides BoT-only ones from the member", () => {
    const r = { memberId: "m1", visibleToMember: true };
    expect(canReadRemark(r, self)).toBe(true);
    expect(canReadRemark(r, bot)).toBe(true);
    expect(canReadRemark(r, other)).toBe(false);
    expect(canReadRemark({ ...r, visibleToMember: false }, self)).toBe(false);
    expect(canReadRemark({ ...r, visibleToMember: false }, bot)).toBe(true);
  });
  it("lets the author or an admin edit", () => {
    expect(canEditRemark({ createdBy: "p-bot" }, bot)).toBe(true);
    expect(canEditRemark({ createdBy: "p-x" }, bot)).toBe(false);
    expect(canEditRemark({ createdBy: "p-x" }, admin)).toBe(true);
    expect(canEditRemark({ createdBy: "p1" }, self)).toBe(false);
  });
  it("sorts newest first", () => {
    expect(sortRemarks([{ createdAt: "2026-12-01" }, { createdAt: "2026-12-10" }]).map((x) => x.createdAt)).toEqual(["2026-12-10", "2026-12-01"]);
  });
});
