import { describe as group, expect, it } from "vitest";
import { DEFAULT_STAMINA_TESTS, canConfirm, describe, parseMmss, summarize, validateEntry, vnDay, type StaminaLog } from "./stamina";

const test = (key: string) => DEFAULT_STAMINA_TESTS.find((t) => t.key === key)!;
let n = 0;
const log = (p: Partial<StaminaLog>): StaminaLog => ({
  id: String(++n), memberId: "a", testKey: "hayasuburi", sessionOn: "2026-12-01", reps: null, seconds: null, distanceKm: null,
  note: null, status: "confirmed", loggedBy: null, confirmedBy: null, createdAt: `2026-12-01T10:00:0${n % 10}Z`, ...p,
});

group("stamina", () => {
  it("averages the last 5 confirmed sessions, ignoring pending and rejected", () => {
    const logs = [100, 110, 120, 130, 140, 150].map((reps, i) => log({ reps, sessionOn: `2026-12-0${i + 1}` }));
    logs.push(log({ reps: 999, sessionOn: "2026-12-09", status: "pending" }), log({ reps: 999, sessionOn: "2026-12-09", status: "rejected" }));
    const s = summarize(test("hayasuburi"), logs);
    expect(s.sessions).toBe(5);
    expect(s.reps).toBe(130); // 110..150
    expect(s.score).toBe(130);
    expect(s.lastOn).toBe("2026-12-06");
  });

  it("scores kakarigeiko as total seconds of work", () => {
    const s = summarize(test("kakarigeiko"), [
      log({ testKey: "kakarigeiko", reps: 6, seconds: 30 }),
      log({ testKey: "kakarigeiko", reps: 4, seconds: 45 }),
    ]);
    expect(s.score).toBe(180);
    expect(s.reps).toBe(5);
    expect(s.seconds).toBe(37.5);
  });

  it("keeps quick-strike sets apart by size and scores the largest", () => {
    const s = summarize(test("quick_men"), [
      log({ testKey: "quick_men", reps: 50, seconds: 20 }),
      log({ testKey: "quick_men", reps: 100, seconds: 50 }),
      log({ testKey: "quick_men", reps: 100, seconds: 40 }),
    ]);
    expect(s.bySet).toEqual([{ size: 100, seconds: 45, sessions: 2 }, { size: 50, seconds: 20, sessions: 1 }]);
    expect(s.score).toBeCloseTo((100 / 45) * 60);
  });

  it("averages running distance and pace", () => {
    const s = summarize(test("running"), [
      log({ testKey: "running", distanceKm: 5, seconds: 360 }),
      log({ testKey: "running", distanceKm: 3, seconds: 300 }),
    ]);
    expect(s.distanceKm).toBe(4);
    expect(s.seconds).toBe(330);
    expect(describe(test("running"), s)).toBe("4 km at 5:30/km");
  });

  it("validates entries by kind", () => {
    expect(validateEntry(test("hayasuburi"), { reps: 0, seconds: null, distanceKm: null })).toMatch(/reps/);
    expect(validateEntry(test("quick_kote"), { reps: 75, seconds: 30, distanceKm: null })).toMatch(/50, 100, 200/);
    expect(validateEntry(test("quick_kote"), { reps: 100, seconds: 30, distanceKm: null })).toBeNull();
    expect(validateEntry(test("running"), { reps: null, seconds: 330, distanceKm: 5 })).toBeNull();
  });

  it("parses pace and converts to Vietnam day", () => {
    expect(parseMmss("5:30")).toBe(330);
    expect(parseMmss("42")).toBe(42);
    expect(parseMmss("x")).toBeNull();
    expect(vnDay("2026-12-19T18:30:00Z")).toBe("2026-12-20");
  });

  it("lets only a BoT+ member present that day confirm, never their own entry", () => {
    const base = { entryMemberId: "a", sessionOn: "2026-12-19", practiceDays: [{ memberId: "bot", on: "2026-12-19" }], isOwnerOrAdmin: false };
    expect(canConfirm({ ...base, confirmerMemberId: "bot", isBotPlus: true })).toBe(true);
    expect(canConfirm({ ...base, confirmerMemberId: "bot2", isBotPlus: true })).toBe(false);
    expect(canConfirm({ ...base, confirmerMemberId: "bot", isBotPlus: false })).toBe(false);
    expect(canConfirm({ ...base, confirmerMemberId: "a", isBotPlus: true, isOwnerOrAdmin: true })).toBe(false);
    expect(canConfirm({ ...base, confirmerMemberId: "owner", isBotPlus: true, isOwnerOrAdmin: true })).toBe(true);
  });
});
