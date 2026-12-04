/**
 * The tsuba outline from the club logo's outer frame (Sò, 2026-12-04): a rounded rectangle whose four
 * corners step inward, like a mokko tsuba. It is the union of two rounded rectangles: one full width
 * but inset by `n` top and bottom, one full height but inset by `n` left and right. Convex corners are
 * rounded with radius `r`; the inner step corners stay sharp, as in the logo (step ≈ 1/8 of the width,
 * radius ≈ 0.6 × the step).
 *
 * Returns a CSS clip-path polygon in px from each edge, so it holds its shape at any size.
 */
export function tsubaClip(n: number, r: number, seg = 5): string {
  type Pt = [boolean, number, boolean, number]; // [x from right?, x, y from bottom?, y]
  const pts: Pt[] = [];
  const arc = (cxEnd: boolean, cx: number, cyEnd: boolean, cy: number, from: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = ((from + (90 * i) / seg) * Math.PI) / 180;
      const dx = r * Math.cos(a), dy = r * Math.sin(a);
      pts.push([cxEnd, cxEnd ? cx - dx : cx + dx, cyEnd, cyEnd ? cy - dy : cy + dy]);
    }
  };
  arc(true, n + r, false, r, -90);       // top-right of the tall rectangle
  pts.push([true, n, false, n]);         // step
  arc(true, r, false, n + r, -90);       // top-right of the wide rectangle
  arc(true, r, true, n + r, 0);          // bottom-right of the wide rectangle
  pts.push([true, n, true, n]);
  arc(true, n + r, true, r, 0);          // bottom-right of the tall rectangle
  arc(false, n + r, true, r, 90);        // bottom-left of the tall rectangle
  pts.push([false, n, true, n]);
  arc(false, r, true, n + r, 90);        // bottom-left of the wide rectangle
  arc(false, r, false, n + r, 180);      // top-left of the wide rectangle
  pts.push([false, n, false, n]);
  arc(false, n + r, false, r, 180);      // top-left of the tall rectangle
  const c = (end: boolean, v: number) => { const x = Math.round(v * 100) / 100; return end ? `calc(100% - ${x}px)` : `${x}px`; };
  return `polygon(${pts.map(([xe, x, ye, y]) => `${c(xe, x)} ${c(ye, y)}`).join(", ")})`;
}
