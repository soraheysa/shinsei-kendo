import { skinSpec, type SkinType } from "./skins";

/**
 * Downloadable SVG templates per skin type (Sò, 2026-12-08): the exact canvas with guide layers for safe areas.
 * Open in Figma, Illustrator or Inkscape, draw on the "ARTWORK" layer, delete the "GUIDES" layer, export.
 */
export function skinTemplateSvg(type: SkinType): string | null {
  const spec = skinSpec(type);
  if (!spec || spec.input !== "file" || !spec.width || !spec.height) return null;
  const W = spec.width, H = spec.height;
  const f = Math.max(14, Math.round(Math.min(W, H) / 28));
  const guide = 'fill="none" stroke="#e11d48" stroke-width="2" stroke-dasharray="12 8"';
  const zone = 'fill="#e11d48" fill-opacity="0.12" stroke="#e11d48" stroke-width="2"';
  const label = (x: number, y: number, t: string, anchor = "middle") => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${f}" fill="#e11d48" text-anchor="${anchor}">${t}</text>`;
  const g: string[] = [];
  let bg = `<rect width="${W}" height="${H}" fill="#f2f2f2"/>`;
  if (type === "plate") {
    const m = 0.15;
    g.push(`<rect x="${W * m}" y="${H * m}" width="${W * (1 - 2 * m)}" height="${H * (1 - 2 * m)}" ${guide}/>`, label(W / 2, H * m - f * 0.6, "Keep the middle 70% calm: photo, name and stats sit here"));
    g.push(`<circle cx="${W / 2}" cy="${H * 0.25}" r="${W * 0.14}" ${zone}/>`, label(W / 2, H * 0.25 + f / 3, "photo"));
    g.push(`<rect x="${W * 0.12}" y="${H * 0.52}" width="${W * 0.76}" height="${H * 0.1}" ${zone}/>`, label(W / 2, H * 0.58, "name · pronouns · title"));
    g.push(`<rect x="${W * 0.08}" y="${H * 0.72}" width="${W * 0.84}" height="${H * 0.12}" ${zone}/>`, label(W / 2, H * 0.79, "grade · Elo · sign"));
    g.push(`<path d="M${W * 0.06} 0 V${H * 0.04} H0 M${W * 0.94} 0 V${H * 0.04} H${W} M0 ${H * 0.96} H${W * 0.06} V${H} M${W} ${H * 0.96} H${W * 0.94} V${H}" fill="none" stroke="#e11d48" stroke-width="2"/>`, label(W / 2, H - f, "Tsuba corners are cut by the app: fill edge to edge"));
  } else if (type === "badge" || type === "hanko") {
    const m = type === "badge" ? 16 : 24;
    bg = `<rect width="${W}" height="${H}" fill="none"/>`;
    g.push(`<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" ${guide}/>`, label(W / 2, m + f * 1.2, `${m} px margin`));
    g.push(label(W / 2, H - m - f * 0.5, "transparent background"));
  } else if (type === "banner") {
    g.push(`<rect x="150" y="50" width="1200" height="400" ${guide}/>`, label(W / 2, 50 + f * 1.4, "Key art inside the centre 1200 × 400 (phones crop the sides)"));
    g.push(`<rect x="0" y="${H - 160}" width="500" height="160" ${zone}/>`, label(250, H - 80, "no text: name sits here"));
  } else if (type === "koban") {
    bg = `<rect width="${W}" height="${H}" fill="none"/>`;
    g.push(`<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${W / 2}" ${guide}/>`, label(W / 2, f * 3, "coin outline: transparent outside"));
    g.push(`<rect x="${W * 0.1}" y="${H * 0.38}" width="${W * 0.8}" height="${H * 0.18}" ${zone}/>`, label(W / 2, H * 0.47 + f / 3, "keep plain: the balance goes here"));
  }
  const notes = spec.rules.map((r, i) => `  ${i + 1}. ${r}`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!--
  Shinsei Challengers skin template: ${spec.label}
  Canvas: ${W} x ${H} px. Export as ${spec.formats!.map((x) => x.toUpperCase()).join(" or ")}, max ${Math.round(spec.maxBytes! / 1024)} KB${spec.transparent ? ", transparent background" : ""}.
  File name: ${type}_skin-name_yourhandle_v1.${spec.formats![0]}
${notes}
  Draw on the ARTWORK layer, then delete (or hide) the GUIDES layer before you export.
-->
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <g id="ARTWORK">${bg}</g>
  <g id="GUIDES">${g.join("")}</g>
</svg>
`;
}
