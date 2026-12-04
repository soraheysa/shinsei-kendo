import { describe, expect, it } from "vitest";
import { boguRentQuote, seatBonus, semesterPay, transferFee } from "./payouts";

const sems = [
  { id: "a", name: "Sem A", startsOn: "2026-02-01", endsOn: "2026-05-31" },
  { id: "b", name: "Sem B", startsOn: "2026-06-01", endsOn: "2026-09-30" },
  { id: "c", name: "Sem C", startsOn: "2026-10-01", endsOn: "2027-01-31" },
];

describe("semester pay", () => {
  it("pays base only to bogu members, plus the highest seat bonus", () => {
    expect(semesterPay(true, [], 100).total).toBe(100);
    expect(semesterPay(false, [], 100).total).toBe(0);
    expect(semesterPay(false, ["member"], 100).total).toBe(50);
    expect(semesterPay(true, ["cfo"], 100).total).toBe(175);
    expect(seatBonus(["member", "head"])).toBe(100);
    expect(seatBonus(["deputy"])).toBe(75);
  });
});

describe("transfer fee", () => {
  it("is 3% rounded up, at least 1", () => {
    expect(transferFee(100)).toBe(3);
    expect(transferFee(10)).toBe(1);
    expect(transferFee(250)).toBe(8);
    expect(transferFee(0)).toBe(0);
  });
});

describe("bogu rental", () => {
  const base = { bogu: true, boguSince: "2026-03-10", semesters: sems, rented: [] as string[] };
  it("costs 100 in the first semester and 300 in the second", () => {
    expect(boguRentQuote({ ...base, today: "2026-04-01" })).toMatchObject({ ok: true, fee: 100, period: "a" });
    expect(boguRentQuote({ ...base, today: "2026-07-01" })).toMatchObject({ ok: true, fee: 300, period: "b" });
  });
  it("closes after two semesters, and once per semester", () => {
    expect(boguRentQuote({ ...base, today: "2026-10-05" }).ok).toBe(false);
    expect(boguRentQuote({ ...base, today: "2026-04-01", rented: ["a"] }).ok).toBe(false);
    expect(boguRentQuote({ ...base, bogu: false, today: "2026-04-01" }).ok).toBe(false);
  });
  it("falls back to 4-month blocks without a calendar", () => {
    expect(boguRentQuote({ ...base, semesters: [], today: "2026-08-01" })).toMatchObject({ ok: true, fee: 300 });
    expect(boguRentQuote({ ...base, semesters: [], today: "2026-11-20" }).ok).toBe(false);
  });
});
