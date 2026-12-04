import { describe, expect, it } from "vitest";
import { refLink, refOf } from "./refs";

const id = "0b7e4c2a-1111-4222-8333-944455556666";
describe("notification refs", () => {
  it("puts the ref before the hash and reads it back", () => {
    const l = refLink("/d/shinsei/admin#orders", "order", id);
    expect(l).toBe(`/d/shinsei/admin?ref=order:${id}#orders`);
    expect(refOf(l)).toEqual({ kind: "order", id });
  });
  it("reads elo batches and old quest links", () => {
    expect(refOf(refLink("/d/x/admin", "elo", `${id}.${id}`))).toEqual({ kind: "elo", id: `${id}.${id}` });
    expect(refOf(`/d/x/quests#approve-${id}`)).toEqual({ kind: "quest_post", id });
    expect(refOf("/d/x/wallet")).toBeNull();
  });
});
