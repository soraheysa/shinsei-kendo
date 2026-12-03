/**
 * Membership registration rules, kept pure so they can be unit-tested.
 *
 * Flow: apply → (pay the fee by bank transfer, submit the reference) → EMB confirms
 * → member activated with a membership number and a personal referral code.
 */
import type { MemberType, RegistrationParams } from "./types";

export type RegistrationStatus = "pending_payment" | "payment_submitted" | "approved" | "rejected" | "withdrawn";
export const OPEN_STATUSES: RegistrationStatus[] = ["pending_payment", "payment_submitted"];

export function feeFor(p: RegistrationParams, type: string): number {
  return p.memberTypes.find((t) => t.key === type)?.fee ?? 0;
}

export function isMemberType(p: RegistrationParams, type: string): type is MemberType {
  return p.memberTypes.some((t) => t.key === type);
}

export function isRmitEmail(p: RegistrationParams, email: string): boolean {
  const e = email.trim().toLowerCase();
  return p.studentDomains.some((dom) => e.endsWith("@" + dom.toLowerCase()));
}

/** Free memberships go straight to the EMB queue; paid ones wait for a transfer reference. */
export function statusAfterApply(fee: number, paymentReference: string | null): RegistrationStatus {
  return fee <= 0 || (paymentReference ?? "").trim() !== "" ? "payment_submitted" : "pending_payment";
}

/** Referral codes are typed by hand: no 0/O/1/I/L, case-insensitive. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

/**
 * A readable code like "KHOA-7Q3M": up to 6 letters of the name plus 4 random characters.
 * `rand` is injectable for tests.
 */
export function makeReferralCode(name: string, taken: Iterable<string>, rand: () => number = Math.random): string {
  const used = new Set([...taken].map((c) => c.toUpperCase()));
  const stem = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "D").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6) || "SHINSEI";
  for (let i = 0; i < 1000; i++) {
    let tail = "";
    for (let j = 0; j < 4; j++) tail += ALPHABET[Math.floor(rand() * ALPHABET.length) % ALPHABET.length];
    const code = `${stem}-${tail}`;
    if (!used.has(code)) return code;
  }
  throw new Error("Could not find a free referral code");
}

export function nextMembershipNo(existing: (number | null | undefined)[]): number {
  return Math.max(0, ...existing.map((n) => n ?? 0)) + 1;
}

/** SHC credits to post when EMB approves an application. */
export function referralCredits(p: RegistrationParams, referrerId: string | null, newcomerId: string) {
  const out: { to: string; amount: number; memo: string }[] = [];
  if (referrerId && referrerId !== newcomerId && p.referralReward > 0) out.push({ to: referrerId, amount: p.referralReward, memo: "Referral reward" });
  if (referrerId && p.newcomerBonus > 0) out.push({ to: newcomerId, amount: p.newcomerBonus, memo: "Joined with a referral code" });
  return out;
}
