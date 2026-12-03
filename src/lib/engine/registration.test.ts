import { describe, expect, it } from "vitest";
import { SHINSEI_RULES } from "./defaults";
import { feeFor, isRmitEmail, makeReferralCode, nextMembershipNo, normaliseCode, referralCredits, statusAfterApply } from "./registration";

const reg = SHINSEI_RULES.registration;

describe("registration", () => {
  it("defaults to three member types with no fee", () => {
    expect(reg.memberTypes.map((t) => t.key)).toEqual(["rmit", "alumni", "other"]);
    expect(reg.memberTypes.every((t) => t.fee === 0)).toBe(true);
  });

  it("free memberships skip the payment step", () => {
    expect(statusAfterApply(0, null)).toBe("payment_submitted");
    expect(statusAfterApply(300000, null)).toBe("pending_payment");
    expect(statusAfterApply(300000, "  ")).toBe("pending_payment");
    expect(statusAfterApply(300000, "FT2612031234")).toBe("payment_submitted");
  });

  it("looks up fees by member type", () => {
    const p = { ...reg, memberTypes: [{ key: "other" as const, label: "O", fee: 300000 }, { key: "rmit" as const, label: "R", fee: 0 }] };
    expect(feeFor(p, "other")).toBe(300000);
    expect(feeFor(p, "rmit")).toBe(0);
    expect(feeFor(p, "unknown")).toBe(0);
  });

  it("makes readable, unique referral codes", () => {
    let i = 0;
    const seq = [0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5];
    const rand = () => seq[i++ % seq.length];
    expect(makeReferralCode("Đặng Khoa", [], () => 0)).toBe("DANGKH-2222");
    const code = makeReferralCode("Mizuki", ["MIZUKI-2222"], rand);
    expect(code).not.toBe("MIZUKI-2222");
    expect(code).toMatch(/^MIZUKI-[2-9A-Z]{4}$/);
    expect(code.split("-")[1]).not.toMatch(/[01OIL]/);
    expect(normaliseCode(" mizuki-7q3m ")).toBe("MIZUKI-7Q3M");
  });

  it("recognises RMIT emails", () => {
    expect(isRmitEmail(reg, "s3912345@RMIT.edu.vn ")).toBe(true);
    expect(isRmitEmail(reg, "someone@gmail.com")).toBe(false);
    expect(isRmitEmail(reg, "x@fake-rmit.edu.vn")).toBe(false);
  });

  it("numbers members in order", () => {
    expect(nextMembershipNo([])).toBe(1);
    expect(nextMembershipNo([3, null, 7])).toBe(8);
  });

  it("pays the referrer, and the newcomer only if a bonus is set", () => {
    expect(referralCredits(reg, "ref", "new")).toEqual([{ to: "ref", amount: 50, memo: "Referral reward" }]);
    expect(referralCredits({ ...reg, newcomerBonus: 20 }, "ref", "new")).toHaveLength(2);
    expect(referralCredits(reg, null, "new")).toEqual([]);
    expect(referralCredits(reg, "same", "same")).toEqual([]);
  });
});
