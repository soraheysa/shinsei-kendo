import { describe, expect, it } from "vitest";
import { groupProblem, modifierCatalog, resolveRules, validateModifierCatalog, withEffects } from "./modifiers";

describe("buff/nerf groups", () => {
  const { defs, groups } = modifierCatalog(undefined);
  it("allows at most 2 ippon bans on the same fighter", () => {
    expect(groupProblem([{ key: "no_men", by: "white" }, { key: "no_do", by: "white" }], defs, groups)).toBeNull();
    expect(groupProblem([{ key: "no_men", by: "white" }, { key: "no_do", by: "white" }, { key: "no_kote", by: "white" }], defs, groups)).toMatch(/Ippon bans/);
    // Bans on different fighters don't add up.
    expect(groupProblem([{ key: "no_men", by: "white" }, { key: "no_do", by: "white" }, { key: "no_kote", by: "red" }], defs, groups)).toBeNull();
  });
  it("OR groups allow only one", () => {
    expect(groupProblem([{ key: "half_head", by: "red" }, { key: "one_head", by: "red" }], defs, groups)).toMatch(/only one/);
  });
  it("saved effects win over the catalog", () => {
    const applied = withEffects([{ key: "need3", by: "white" }], defs);
    const edited = defs.map((d) => (d.key === "need3" ? { ...d, effect: { ipponToWin: 4 } } : d));
    expect(resolveRules(applied, edited).red.ipponToWin).toBe(3);
    expect(resolveRules([{ key: "need3", by: "white" }], edited).red.ipponToWin).toBe(4);
  });
  it("validates the catalog", () => {
    expect(validateModifierCatalog(defs, groups)).toBeNull();
    expect(validateModifierCatalog(defs, [...groups, { key: "x", name: "X", max: 0 }])).toMatch(/limit/);
  });
});
