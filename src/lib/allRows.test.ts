import { describe, expect, it } from "vitest";
import { allRows } from "./allRows";

const table = (n: number) => Array.from({ length: n }, (_, i) => i);
const fake = (rows: number[], calls: [number, number][] = []) => (from: number, to: number) => {
  calls.push([from, to]);
  return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
};

describe("allRows", () => {
  it("returns every row past the page size", async () => {
    const calls: [number, number][] = [];
    const { data } = await allRows(fake(table(2500), calls), 1000);
    expect(data).toHaveLength(2500);
    expect(data?.[2499]).toBe(2499);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("stops after one request for a small table", async () => {
    const calls: [number, number][] = [];
    const { data } = await allRows(fake(table(12), calls));
    expect(data).toHaveLength(12);
    expect(calls).toHaveLength(1);
  });

  it("asks once more when the table is an exact multiple of the page size", async () => {
    const calls: [number, number][] = [];
    const { data } = await allRows(fake(table(2000), calls), 1000);
    expect(data).toHaveLength(2000);
    expect(calls).toHaveLength(3);
  });

  it("passes a first-page error through with no data (missing table)", async () => {
    const { data, error } = await allRows(() => Promise.resolve({ data: null, error: { code: "42P01" } }));
    expect(data).toBeNull();
    expect(error).toEqual({ code: "42P01" });
  });
});
