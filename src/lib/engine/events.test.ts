import { describe, expect, it } from "vitest";
import {
  activityKindOf, activitySpan, checkInState, cleanMapsUrl, directionsUrl, eventBudget, eventRules, eventSpan, examProblem, fullActivities,
  goingOrWaitlist, googleCalendarUrl, examTargetLabel, kyuOutcome, kyuResultLabel, KYU_AWARDS, EXAM_TARGETS, icsFile, myEstimate, perPerson, promotable, validateTypes, vietQrUrl, DEFAULT_EVENT_TYPES, type RsvpLite,
} from "./events";

const r = (memberId: string, status: RsvpLite["status"], whole: boolean, activities: string[] = [], guests = 0): RsvpLite => ({ memberId, status, whole, activities, guests });

describe("budget", () => {
  const acts = [
    { id: "dinner", cost: 150_000, costMode: "person" as const },
    { id: "karaoke", cost: 1_200_000, costMode: "shared" as const },
    { id: "walk", cost: 0, costMode: "person" as const },
  ];
  it("splits a shared cost across the people in it", () => {
    const rs = [r("a", "going", true), r("b", "going", false, ["karaoke"], 1), r("c", "maybe", true), r("d", "going", false, ["dinner"])];
    const b = eventBudget(acts, rs, null);
    // karaoke: a + b + b's guest = 3 heads
    expect(b.lines.find((l) => l.id === "karaoke")).toEqual({ id: "karaoke", heads: 3, perPerson: 400_000 });
    expect(b.perPax).toBe(550_000);
    expect(myEstimate(b, { whole: false, activities: ["karaoke"], guests: 1 })).toBe(800_000);
    expect(myEstimate(b, { whole: true, activities: [], guests: 0 })).toBe(550_000);
  });
  it("uses the expected head count before anyone joins", () => {
    expect(perPerson(acts[1], 0, 10)).toBe(120_000);
    expect(perPerson(acts[1], 0, null)).toBe(1_200_000);
    expect(eventBudget(acts, [], 10).perPax).toBe(270_000);
  });
});

describe("capacity", () => {
  const rs = [r("a", "going", true, [], 1), r("b", "going", true)];
  it("puts late comers on the waitlist", () => {
    expect(goingOrWaitlist(4, rs, "c", 0)).toBe("going");
    expect(goingOrWaitlist(4, rs, "c", 1)).toBe("waitlist");
    expect(goingOrWaitlist(null, rs, "c", 5)).toBe("going");
    // Changing my own RSVP doesn't count me twice.
    expect(goingOrWaitlist(3, rs, "a", 1)).toBe("going");
  });
  it("finds full activities", () => {
    expect(fullActivities(["x", "y"], [{ id: "x", capacity: 3 }, { id: "y", capacity: null }], rs, "c", 0)).toEqual(["x"]);
  });
  it("promotes from the waitlist in order while seats last", () => {
    const list = [
      { ...r("a", "going", true), createdAt: "1" },
      { ...r("w2", "waitlist", true, [], 1), createdAt: "3" },
      { ...r("w1", "waitlist", true), createdAt: "2" },
    ];
    expect(promotable(2, list)).toEqual(["w1"]);
    expect(promotable(4, list)).toEqual(["w1", "w2"]);
  });
});

describe("exam registration", () => {
  const offered = ["kyu", "2kyu", "1dan"];
  it("lets anyone take the bogu & kyu test", () => {
    expect(examProblem("kyu", offered, null, false)).toBeNull();
    expect(examTargetLabel("kyu")).toBe("Bogu & kyu test (9–3 kyu)");
  });
  it("needs the verified grade below for 2 kyu and up", () => {
    expect(examProblem("2kyu", offered, "3kyu", true)).toBeNull();
    expect(examProblem("2kyu", offered, "3kyu", false)).toMatch(/verified 3 kyu/);
    expect(examProblem("1dan", ["1dan"], "1kyu", true)).toBeNull();
    expect(examProblem("1dan", ["1dan"], "2kyu", true)).toMatch(/1 kyu/);
  });
  it("only takes grades the exam offers", () => {
    expect(examProblem("1kyu", offered, "2kyu", true)).toMatch(/doesn't test/);
  });
  it("scores the bogu & kyu test", () => {
    expect(KYU_AWARDS).toEqual(["9kyu", "8kyu", "7kyu", "6kyu", "5kyu", "4kyu", "3kyu"]);
    expect(EXAM_TARGETS.slice(0, 3)).toEqual(["kyu", "2kyu", "1kyu"]);
    expect(kyuOutcome({ bogu: true, grade: null })).toBe("pass");
    expect(kyuOutcome({ bogu: false, grade: "6kyu" })).toBe("pass");
    expect(kyuOutcome({ bogu: false, grade: null })).toBe("fail");
    expect(kyuResultLabel({ bogu: true, grade: "5kyu" })).toBe("Bogu ✓ · 5 kyu");
  });
});

describe("time", () => {
  it("places activities on their day in club time and runs past midnight", () => {
    const s = activitySpan("2026-12-19", { dayNo: 2, startsAt: "22:00", endsAt: "01:00" })!;
    expect(new Date(s.start).toISOString()).toBe("2026-12-20T15:00:00.000Z");
    expect(new Date(s.end).toISOString()).toBe("2026-12-20T18:00:00.000Z");
    expect(activitySpan(null, { dayNo: 1, startsAt: "10:00", endsAt: null })).toBeNull();
  });
  it("opens check-in an hour before the first activity, until the last day ends", () => {
    const span = eventSpan("2026-12-19", "2026-12-21", [{ dayNo: 1, startsAt: "09:00", endsAt: "11:00" }])!;
    const nine = Date.parse("2026-12-19T09:00:00+07:00");
    expect(checkInState(span, nine - 61 * 60_000)).toBe("early");
    expect(checkInState(span, nine - 30 * 60_000)).toBe("open");
    expect(checkInState(span, Date.parse("2026-12-21T23:59:00+07:00"))).toBe("open");
    expect(checkInState(span, Date.parse("2026-12-22T00:01:00+07:00"))).toBe("closed");
    expect(checkInState(null, nine)).toBe("undated");
  });
});

describe("links", () => {
  it("builds directions from the address, else the pasted link", () => {
    expect(directionsUrl({ address: "123 Lê Lợi, Q1" })).toBe("https://www.google.com/maps/dir/?api=1&destination=123%20L%C3%AA%20L%E1%BB%A3i%2C%20Q1");
    expect(directionsUrl({ mapsUrl: "https://maps.app.goo.gl/abc" })).toBe("https://maps.app.goo.gl/abc");
    expect(directionsUrl({})).toBeNull();
  });
  it("only accepts Google Maps links", () => {
    expect(cleanMapsUrl("https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(cleanMapsUrl("https://www.google.com/maps/place/x")).toBe("https://www.google.com/maps/place/x");
    expect(cleanMapsUrl("https://evil.example/maps")).toBe("bad");
    expect(cleanMapsUrl("javascript:alert(1)")).toBe("bad");
    expect(cleanMapsUrl("")).toBeNull();
  });
  it("makes calendar links and files", () => {
    const e = { title: "Year-end party", start: Date.parse("2026-12-19T18:00:00+07:00"), end: Date.parse("2026-12-19T21:00:00+07:00"), location: "Q1, HCMC" };
    expect(googleCalendarUrl(e)).toContain("dates=20261219T110000Z%2F20261219T140000Z");
    const ics = icsFile([{ uid: "x@shinsei", ...e }], 0);
    expect(ics).toContain("DTSTART:20261219T110000Z");
    expect(ics).toContain("LOCATION:Q1\\, HCMC");
  });
  it("builds a VietQR image link", () => {
    expect(vietQrUrl({ bank: "MB", account: "0123 456 789", amount: 200000, memo: "Trip deposit" }))
      .toBe("https://img.vietqr.io/image/MB-0123456789-compact2.png?amount=200000&addInfo=Trip+deposit");
    expect(vietQrUrl({ bank: "M B", account: "1" })).toBeNull();
  });
});

describe("activity types", () => {
  it("combines several types on one activity", () => {
    const r = eventRules(null);
    expect(activityKindOf(r, "food,drink,karaoke")).toEqual({ key: "food,drink,karaoke", label: "Food · Drink · Karaoke", emoji: "🍜🍺🎤" });
    expect(activityKindOf(r, "movie").label).toBe("Movie");
  });
});

describe("types", () => {
  it("falls back to the defaults and validates edits", () => {
    expect(eventRules(null).types).toBe(DEFAULT_EVENT_TYPES);
    expect(validateTypes(DEFAULT_EVENT_TYPES)).toBeNull();
    expect(validateTypes([...DEFAULT_EVENT_TYPES, DEFAULT_EVENT_TYPES[0]])).toMatch(/Two types/);
  });
});
