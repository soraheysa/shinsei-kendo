import { describe, expect, it } from "vitest";
import { APP_TERMS_MD, CHARTER_MD, parseDoc } from "./charter";

describe("charter", () => {
  const blocks = parseDoc(CHARTER_MD);
  it("has all nine articles with anchors", () => {
    const arts = blocks.filter((b) => b.kind === "h2");
    expect(arts).toHaveLength(9);
    expect(arts[0]).toMatchObject({ id: "article-i" });
    expect(arts[8]).toMatchObject({ id: "article-ix" });
  });
  it("keeps sub-bullets under their bullet", () => {
    const ul = blocks.find((b) => b.kind === "ul" && b.items[0].text.startsWith("Executive Officers"));
    expect(ul && ul.kind === "ul" && ul.items[0].sub).toHaveLength(3);
  });
  it("has no ligature losses from the PDF export", () => {
    expect(CHARTER_MD).not.toMatch(/\b(Oicial|Oicer|maers?|etiquee|eective|eorts?)\b/);
  });
  it("parses the app terms as one list", () => {
    expect(parseDoc(APP_TERMS_MD)).toEqual([expect.objectContaining({ kind: "ul" })]);
  });
});
