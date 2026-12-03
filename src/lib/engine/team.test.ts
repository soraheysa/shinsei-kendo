import { describe, expect, it } from "vitest";
import { positionNames, positionalPairs, teamStatus, type TeamBoutResult, type TeamPlan } from "./team";

const R = (winner: "red" | "white" | "draw", ir = 0, iw = 0, daihyosen = false): TeamBoutResult => ({ red: "", white: "", label: "", winner, ippons: { red: ir, white: iw }, daihyosen });

describe("team matches", () => {
  it("names positions", () => {
    expect(positionNames(5)).toEqual(["Senpō", "Jihō", "Chūken", "Fukushō", "Taishō"]);
    expect(positionNames(3)).toEqual(["Senpō", "Chūken", "Taishō"]);
  });

  it("positional 1 vs 3: the solo player fights every position", () => {
    const plan: TeamPlan = { format: "positional", red: { name: "A", players: ["x"] }, white: { name: "B", players: ["p", "q", "r"] }, daihyosen: true };
    expect(positionalPairs(plan).map((p) => `${p.label}:${p.red}-${p.white}`)).toEqual(["Senpō:x-p", "Chūken:x-q", "Taishō:x-r"]);
  });

  it("positional: wins, then ippon, then daihyosen", () => {
    const plan: TeamPlan = { format: "positional", red: { name: "A", players: ["a", "b", "c"] }, white: { name: "B", players: ["d", "e", "f"] }, daihyosen: true };
    expect(teamStatus(plan, [R("red", 1, 0)]).next?.label).toBe("Chūken");
    expect(teamStatus(plan, [R("red", 1, 0), R("white", 0, 2), R("draw", 1, 1)]).winner).toBe("white"); // 1–1 wins, ippon 2–3
    const level = teamStatus(plan, [R("red", 1, 0), R("white", 0, 1), R("draw")]);
    expect(level.done).toBe(false);
    expect(level.next).toMatchObject({ label: "Daihyōsen", red: "c", white: "f", daihyosen: true });
    expect(teamStatus(plan, [R("red", 1, 0), R("white", 0, 1), R("draw"), R("white", 0, 1, true)]).winner).toBe("white");
    expect(teamStatus({ ...plan, daihyosen: false }, [R("red", 1, 0), R("white", 0, 1), R("draw")]).winner).toBe("draw");
  });

  it("kachinuki: winner stays, draw removes both", () => {
    const plan: TeamPlan = { format: "kachinuki", red: { name: "A", players: ["a", "b"] }, white: { name: "B", players: ["d", "e", "f"] }, daihyosen: false };
    expect(teamStatus(plan, []).next).toMatchObject({ red: "a", white: "d" });
    expect(teamStatus(plan, [R("red")]).next).toMatchObject({ red: "a", white: "e" }); // a stays
    expect(teamStatus(plan, [R("red"), R("draw")]).next).toMatchObject({ red: "b", white: "f" });
    const end = teamStatus(plan, [R("red"), R("draw"), R("red")]);
    expect(end).toMatchObject({ done: true, winner: "red" });
    expect(end.remaining.red).toEqual(["b"]);
  });

  it("kachinuki 1 vs all", () => {
    const plan: TeamPlan = { format: "kachinuki", red: { name: "Solo", players: ["x"] }, white: { name: "All", players: ["p", "q", "r"] }, daihyosen: false };
    expect(teamStatus(plan, [R("red"), R("red"), R("red")]).winner).toBe("red");
    expect(teamStatus(plan, [R("red"), R("white")]).winner).toBe("white");
  });
});

describe("daihyosen rules", () => {
  it("is ippon shobu: first point wins", async () => {
    const { teamBoutRules } = await import("./team");
    const r = teamBoutRules([], true);
    expect(r.red.ipponToWin).toBe(1);
    expect(r.white.ipponToWin).toBe(1);
    const n = teamBoutRules([{ key: "need3", by: "red" }], true);
    expect(n.white.ipponToWin).toBe(2);
    expect(teamBoutRules([], false).red.ipponToWin).toBe(2);
  });
});
