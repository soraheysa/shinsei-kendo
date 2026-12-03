import { describe, expect, it } from "vitest";
import { SHINSEI_RULES } from "./defaults";
import { buyBackLevel, decayOwed, expiryStatus, openLots } from "./shc";

const p = { ...SHINSEI_RULES.shc, expiryDays: 180, decay: { percentPerDay: 1, graceDays: 14, wipeAfterDays: 120 } };
const L = (to: string | null, from: string | null, amount: number, d: string) => ({ to, from, amount, kind: "x", createdAt: d + "T00:00:00Z" });

describe("SHC policies", () => {
  it("spends oldest credit first", () => {
    const ledger = [L("a", null, 100, "2026-01-01"), L("a", null, 50, "2026-03-01"), L(null, "a", 120, "2026-04-01")];
    expect(openLots(ledger, "a")).toEqual([{ amount: 30, earnedAt: "2026-03-01T00:00:00Z" }]);
  });
  it("expires credit 180 days after it was earned", () => {
    const ledger = [L("a", null, 100, "2026-01-01"), L("a", null, 50, "2026-06-01")];
    const s = expiryStatus(ledger, "a", new Date("2026-07-15"), p);
    expect(s.expired).toBe(100);
    expect(s.expiringSoon).toBe(0);
  });
  it("decays 1% per inactive day after a 14-day grace period, compounding", () => {
    // 200 SHC, 30 days past grace → 200 × 0.99^30 ≈ 147.9 → keeps 148, loses 52
    expect(decayOwed("2026-10-01", null, new Date("2026-11-14"), 200, p)).toEqual({ days: 30, amount: 52 });
    expect(decayOwed("2026-11-01", null, new Date("2026-11-10"), 200, p).amount).toBe(0); // inside grace
    expect(decayOwed("2026-11-01", null, new Date("2026-11-25"), 4, p).amount).toBe(0); // small balances round up, never wiped
    expect(decayOwed("2026-11-01", "2026-11-20T00:00:00Z", new Date("2026-11-25"), 500, p).days).toBe(5);
  });
  it("counts inactivity from the launch date, not old sheet bouts", () => {
    const d = SHINSEI_RULES.shc; // startsOn 2026-12-03
    expect(decayOwed("2026-06-17", null, new Date("2026-12-10"), 100, d).amount).toBe(0);
  });
  it("a whole semester (120 days) inactive wipes the balance", () => {
    expect(decayOwed("2026-08-01", null, new Date("2026-11-29"), 900, p).amount).toBe(900);
  });
  it("default club curve: 3%/day after 14 days", () => {
    const d = { ...SHINSEI_RULES.shc, decay: { ...SHINSEI_RULES.shc.decay!, startsOn: undefined } };
    const left = (days: number) => 1000 - decayOwed("2026-01-01", null, new Date(Date.UTC(2026, 0, 1 + days)), 1000, d).amount;
    expect([left(14), left(30), left(60), left(90), left(120)]).toEqual([1000, 615, 247, 99, 0]);
  });
  it("buy-back challenges escalate within the window", () => {
    const now = new Date("2026-12-01");
    expect(buyBackLevel([], now, p).level).toBe(1);
    expect(buyBackLevel(["2026-11-01", "2026-11-20"], now, p).challenge).toBe(p.buyBack.levels[2].challenge);
    expect(buyBackLevel(["2025-01-01"], now, p).level).toBe(1); // outside window
  });
});
