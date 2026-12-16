import { describe, expect, it } from "vitest";
import { archivePlan, checkArtwork, skinSpec, contrast, exampleFileName, imageInfo, nameColorProblems, royaltySplit, skinRules, svgProblem, themeCss, themeProblems, type ThemeMeta } from "./skins";

function png(w: number, h: number, colorType = 6, size = 100): Uint8Array {
  const b = new Uint8Array(Math.max(size, 45));
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w); dv.setUint32(20, h); b[24] = 8; b[25] = colorType;
  // IDAT chunk header after IHDR (8 + 25 = 33)
  dv.setUint32(33, 0); b.set([0x49, 0x44, 0x41, 0x54], 37);
  return b;
}
function webpX(w: number, h: number, alpha: boolean): Uint8Array {
  const b = new Uint8Array(40);
  const s = (o: number, t: string) => b.set([...t].map((c) => c.charCodeAt(0)), o);
  s(0, "RIFF"); s(8, "WEBP"); s(12, "VP8X");
  b[20] = alpha ? 0x10 : 0;
  const w1 = w - 1, h1 = h - 1;
  b.set([w1 & 255, (w1 >> 8) & 255, (w1 >> 16) & 255], 24);
  b.set([h1 & 255, (h1 >> 8) & 255, (h1 >> 16) & 255], 27);
  return b;
}
function jpeg(w: number, h: number): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0]);
}
const svg = (s: string) => new TextEncoder().encode(s);

describe("imageInfo", () => {
  it("reads PNG, WebP, JPEG and SVG sizes", () => {
    expect(imageInfo(png(900, 1200))).toEqual({ format: "png", width: 900, height: 1200, alpha: true });
    expect(imageInfo(png(10, 10, 2))?.alpha).toBe(false);
    expect(imageInfo(webpX(1500, 500, false))).toEqual({ format: "webp", width: 1500, height: 500, alpha: false });
    expect(imageInfo(jpeg(1500, 500))).toEqual({ format: "jpg", width: 1500, height: 500, alpha: false });
    expect(imageInfo(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"></svg>'))).toMatchObject({ format: "svg", width: 256, height: 256 });
    expect(imageInfo(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("checkArtwork", () => {
  it("accepts a plate that meets the spec", () => {
    expect(checkArtwork("plate", "plate_crimson-dawn_so_v1.png", png(900, 1200)).problems).toEqual([]);
  });
  it("rejects wrong size, name, format and missing transparency", () => {
    const p = checkArtwork("plate", "Crimson Dawn.png", png(800, 1200)).problems.join(" ");
    expect(p).toMatch(/Name the file/);
    expect(p).toMatch(/900 × 1200/);
    expect(checkArtwork("badge", "plate_x_so_v1.png", png(256, 256)).problems.join(" ")).toMatch(/start with "badge_"/);
    expect(checkArtwork("badge", "badge_x_so_v1.png", png(256, 256, 2)).problems.join(" ")).toMatch(/transparent/);
    expect(checkArtwork("banner", "banner_x_so_v1.png", jpeg(1500, 500)).problems.join(" ")).toMatch(/says \.png but it is a JPG/);
    expect(checkArtwork("plate", "plate_x_so_v1.jpg", jpeg(900, 1200)).problems.join(" ")).toMatch(/JPG isn't allowed/);
    expect(checkArtwork("plate", "plate_x_so_v1.png", png(900, 1200, 6, 2 * 1024 * 1024)).problems.join(" ")).toMatch(/limit is 1 MB/);
  });
  it("checks SVG shape and safety", () => {
    const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle r="40"/></svg>';
    expect(checkArtwork("badge", "badge_x_so_v1.svg", svg(ok)).problems).toEqual([]);
    expect(checkArtwork("badge", "badge_x_so_v1.svg", svg('<svg viewBox="0 0 200 100"></svg>')).problems.join(" ")).toMatch(/square/);
    expect(svgProblem('<svg><script>alert(1)</script></svg>')).toMatch(/scripts/);
    expect(svgProblem('<svg onload="x()"></svg>')).toMatch(/event handlers/);
    expect(svgProblem('<svg><image href="https://evil/x.png"/></svg>')).toMatch(/outside files/);
    expect(svgProblem('<svg><use href="#a"/><rect fill="url(#g)"/></svg>')).toBeNull();
  });
  it("refuses a file for colour-only types", () => {
    expect(checkArtwork("theme", "theme_x_so_v1.png", png(1, 1)).problems[0]).toMatch(/colours/);
  });
});

describe("royalties", () => {
  it("splits a sale 30/70 by default, rounding the creator down", () => {
    expect(royaltySplit(100, skinRules().creatorShare)).toEqual({ creator: 30, bank: 70 });
    expect(royaltySplit(55, 0.3)).toEqual({ creator: 16, bank: 39 });
    expect(royaltySplit(100, 0.3, true)).toEqual({ creator: 0, bank: 100 });
  });
  it("reads the share from rules", () => {
    expect(skinRules({ creatorShare: 0.25 }).creatorShare).toBe(0.25);
    expect(skinRules({ creatorShare: 2 }).creatorShare).toBe(0.3);
  });
});

describe("colours", () => {
  const theme: ThemeMeta = { mode: "light", colors: { brand: "#1f6feb", amber: "#58a6ff", ai: "#0b4fb3", shu: "#b52025", washi: "#f3f6fa", paper: "#ffffff", ink: "#111418", inkSoft: "#57606a", line: "#d0d7de" } };
  it("accepts a readable theme and writes CSS", () => {
    expect(themeProblems(theme)).toEqual([]);
    const css = themeCss(theme);
    expect(css).toContain("--ai:#0b4fb3");
    expect(css).toContain("--on-ai:#ffffff");
  });
  it("rejects unreadable text", () => {
    expect(themeProblems({ ...theme, colors: { ...theme.colors, ink: "#eeeeee" } }).join(" ")).toMatch(/Text on card/);
    expect(themeProblems({ mode: "light", colors: {} as ThemeMeta["colors"] }).length).toBeGreaterThan(5);
  });
  it("checks name colours", () => {
    expect(nameColorProblems(["#f2af43", "#ea4607"])).toEqual([]);
    expect(nameColorProblems(["#f2af43"])).toHaveLength(1);
    expect(nameColorProblems(["#f2af43", "red"])[0]).toMatch(/isn't a colour/);
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  });
  it("suggests file names", () => {
    expect(exampleFileName("plate", "Crimson Dawn", "Sò", "png")).toBe("plate_crimson-dawn_so_v1.png");
  });
});

import { skinTemplateSvg } from "./skinTemplates";
import { SKIN_SPECS } from "./skins";
describe("templates", () => {
  it("gives every file type an SVG at the exact canvas size", () => {
    for (const s of SKIN_SPECS) {
      const svgText = skinTemplateSvg(s.key);
      if (s.input !== "file") { expect(svgText).toBeNull(); continue; }
      const info = imageInfo(new TextEncoder().encode(svgText!.replace(/<!--[\s\S]*?-->/, "")));
      expect(info).toMatchObject({ width: s.width, height: s.height });
    }
  });
});

describe("archivePlan (Drive archive)", () => {
  const base = { status: "rejected", shop_item_id: null, file_path: "d/t/m-1.png", skin_type: "plate", name: "Tsuba Gold", created_at: "2026-12-16T10:00:00Z", file_info: { format: "png" } };
  it("files sent-back entries by status and skin type", () => {
    expect(archivePlan(base, "Sò Lê")).toEqual({ subfolders: ["Sent back", skinSpec("plate")!.label], name: "plate_tsuba-gold_so-le_2026-12-16.png" });
  });
  it("keeps pending, unpublished and already archived entries in Supabase", () => {
    expect(archivePlan({ ...base, status: "pending" }, "x")).toBeNull();
    expect(archivePlan({ ...base, status: "approved" }, "x")).toBeNull();
    expect(archivePlan({ ...base, status: "approved", shop_item_id: "s1" }, "x")?.subfolders[0]).toBe("Approved");
    expect(archivePlan({ ...base, file_info: { format: "png", drive: { id: "g" } } }, "x")).toBeNull();
    expect(archivePlan({ ...base, file_path: null }, "x")).toBeNull();
  });
});
