/**
 * Skins and creator royalties (Sò, 2026-12-08). Pure rules, no I/O.
 *
 * A skin is a market product (shop_items.category = "skin") that changes how a member looks in the app. Members
 * submit artwork through Creative quests (Owner/Admin post them), the owner or an admin approves it, then
 * publishes it to the market. Every sale pays the creator a share (default 30%) through the ledger.
 *
 * The product model is generic: shop_items.category is the product type ("skin" now, "card_pack" for the digital
 * TCG later), shop_items.meta holds the type's data, and creator_member_id / creator_share drive royalties for
 * any product type. Owned skins are inventory_moves rows (qty +1), so a skin works like any other holding.
 */

export type SkinType = "plate" | "badge" | "theme" | "name" | "banner" | "hanko" | "koban";

export interface SkinSpec {
  key: SkinType;
  label: string;
  icon: string;
  /** Where it shows. */
  shows: string;
  /** "file" = artwork upload; "colors" = hex colours entered in the form. */
  input: "file" | "colors";
  formats?: ("png" | "webp" | "jpg" | "svg")[];
  width?: number;
  height?: number;
  /** Bytes. */
  maxBytes?: number;
  /** Must the file have a transparent background? */
  transparent?: boolean;
  /** Plain-language rules shown in the spec and on the template. */
  rules: string[];
}

const KB = 1024, MB = 1024 * 1024;

/** The file spec per skin type (proposed to Sò 2026-12-08; editable here). */
export const SKIN_SPECS: SkinSpec[] = [
  {
    key: "plate", label: "Profile plate", icon: "🪪", shows: "The art inside your guild plate (Guild Hall, hovers, challenge cards).",
    input: "file", formats: ["png", "webp"], width: 900, height: 1200, maxBytes: 1 * MB,
    rules: [
      "3:4 portrait, exactly 900 × 1200 px, sRGB.",
      "The tsuba outline is cut by the app: fill the whole canvas, edge to edge.",
      "Keep the middle 70% calm (no faces or text): the photo, name and stats sit there.",
      "The plate's material label and badge stay on top, so the grade is still readable.",
    ],
  },
  {
    key: "badge", label: "Custom badge", icon: "🔰", shows: "A small icon after your name, beside the material badge.",
    input: "file", formats: ["svg", "png"], width: 256, height: 256, maxBytes: 200 * KB, transparent: true,
    rules: [
      "Square, 256 × 256 px (SVG: a square viewBox).",
      "Transparent background.",
      "Leave 16 px of empty margin on every side.",
      "Must still read at 20 px: bold shapes, no thin lines or small text.",
    ],
  },
  {
    key: "theme", label: "App theme", icon: "🎨", shows: "Your colours across the whole app, for you only.",
    input: "colors",
    rules: [
      "Nine hex colours: brand, accent, action (buttons and links), stamp red, page background, card background, text, soft text, lines.",
      "Text on card background needs a contrast of 4.5:1 or more; the app checks it.",
      "Pick light or dark: it sets how browser controls look.",
    ],
  },
  {
    key: "name", label: "Name colour", icon: "🌈", shows: "A colour gradient on your name: plates, ladder, profile.",
    input: "colors",
    rules: ["Two or three hex colours, left to right.", "Each colour needs 3:1 contrast on white or on near-black so the name stays readable."],
  },
  {
    key: "banner", label: "Profile banner", icon: "🏞️", shows: "A wide header image on your profile page.",
    input: "file", formats: ["png", "jpg", "webp"], width: 1500, height: 500, maxBytes: 1.5 * MB,
    rules: [
      "3:1 landscape, exactly 1500 × 500 px, sRGB.",
      "Keep key art inside the centre 1200 × 400 px: phones crop the sides.",
      "No text in the bottom-left 500 × 160 px: your name sits there.",
    ],
  },
  {
    key: "hanko", label: "Victory hanko", icon: "🔴", shows: "Your own stamp on your plate and next to your wins in bout history.",
    input: "file", formats: ["svg", "png"], width: 512, height: 512, maxBytes: 300 * KB, transparent: true,
    rules: [
      "Square, 512 × 512 px (SVG: a square viewBox).",
      "Transparent background, one or two colours (a seal look).",
      "Leave 24 px of margin; it is shown as small as 20 px.",
    ],
  },
  {
    key: "koban", label: "Koban skin", icon: "🪙", shows: "The face of your SHC coin on the Wallet page.",
    input: "file", formats: ["png", "webp"], width: 800, height: 1500, maxBytes: 1 * MB, transparent: true,
    rules: [
      "8:15 tall pill, exactly 800 × 1500 px, transparent outside the coin.",
      "Leave the middle band (from 38% to 56% of the height) plain: the balance is written there.",
      "No printed amount on the art.",
    ],
  },
];

export const SKIN_TYPES = SKIN_SPECS.map((s) => s.key);
export const isSkinType = (k: unknown): k is SkinType => typeof k === "string" && (SKIN_TYPES as string[]).includes(k);
export const skinSpec = (k: string) => SKIN_SPECS.find((s) => s.key === k) ?? null;

/** Default creator share of each sale (Sò to confirm). rules.skins.creatorShare overrides it. */
export const DEFAULT_CREATOR_SHARE = 0.3;

export interface SkinRules { creatorShare: number; enabled: boolean }
export const skinRules = (raw?: Partial<SkinRules> | null): SkinRules => ({
  creatorShare: typeof raw?.creatorShare === "number" && raw.creatorShare >= 0 && raw.creatorShare <= 1 ? raw.creatorShare : DEFAULT_CREATOR_SHARE,
  enabled: raw?.enabled !== false,
});

/**
 * How a sale splits: the buyer pays the price to the Central Bank, and the bank pays the creator their share
 * (rounded down to whole SHC). A creator buying their own product earns nothing (they get theirs free anyway).
 */
export function royaltySplit(price: number, share: number, buyerIsCreator = false): { creator: number; bank: number } {
  const p = Math.max(0, Math.floor(price));
  const creator = buyerIsCreator ? 0 : Math.floor(p * Math.min(1, Math.max(0, share)));
  return { creator, bank: p - creator };
}

// ───────────── file checks ─────────────

export const EXT_MIME: Record<string, string> = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", svg: "image/svg+xml" };

/** The required file name: type_skin-name_handle_vN.ext, all lower case. */
export const FILE_NAME_RE = /^([a-z]+)_([a-z0-9]+(?:-[a-z0-9]+)*)_([a-z0-9]+(?:-[a-z0-9]+)*)_v(\d{1,3})\.(png|webp|jpg|svg)$/;
export const slugPart = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "x";
export const exampleFileName = (type: SkinType, skinName: string, handle: string, ext: string, v = 1) => `${type}_${slugPart(skinName)}_${slugPart(handle)}_v${v}.${ext}`;

/** Reads width/height from PNG, JPEG, WebP or SVG bytes. Null if it can't tell. */
export function imageInfo(buf: Uint8Array): { format: "png" | "jpg" | "webp" | "svg"; width: number; height: number; alpha: boolean | null } | null {
  const u32be = (o: number) => ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0;
  const u16be = (o: number) => (buf[o] << 8) | buf[o + 1];
  const u24le = (o: number) => buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16);
  const ascii = (o: number, n: number) => String.fromCharCode(...buf.slice(o, o + n));
  if (buf.length >= 26 && buf[0] === 0x89 && ascii(1, 3) === "PNG") {
    const colorType = buf[25];
    // Alpha channel (4, 6) or a tRNS chunk before IDAT.
    let alpha = colorType === 4 || colorType === 6;
    if (!alpha) {
      let o = 8;
      while (o + 8 <= buf.length) {
        const len = u32be(o), type = ascii(o + 4, 4);
        if (type === "tRNS") { alpha = true; break; }
        if (type === "IDAT" || type === "IEND") break;
        o += 12 + len;
      }
    }
    return { format: "png", width: u32be(16), height: u32be(20), alpha };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2;
    while (o + 9 < buf.length) {
      if (buf[o] !== 0xff) { o++; continue; }
      const marker = buf[o + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { format: "jpg", width: u16be(o + 7), height: u16be(o + 5), alpha: false };
      o += 2 + u16be(o + 2);
    }
    return null;
  }
  if (buf.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X") return { format: "webp", width: u24le(24) + 1, height: u24le(27) + 1, alpha: (buf[20] & 0x10) !== 0 };
    if (chunk === "VP8L") {
      const b = buf.slice(21, 25);
      const width = 1 + (((b[1] & 0x3f) << 8) | b[0]);
      const height = 1 + (((b[3] & 0xf) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6));
      return { format: "webp", width, height, alpha: (b[3] & 0x10) !== 0 };
    }
    if (chunk === "VP8 ") return { format: "webp", width: (buf[26] | (buf[27] << 8)) & 0x3fff, height: (buf[28] | (buf[29] << 8)) & 0x3fff, alpha: false };
    return null;
  }
  const text = new TextDecoder().decode(buf.slice(0, Math.min(buf.length, 4096)));
  if (/<svg[\s>]/i.test(text)) {
    const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(text);
    const w = /<svg[^>]*\swidth\s*=\s*["']([\d.]+)(px)?["']/i.exec(text), h = /<svg[^>]*\sheight\s*=\s*["']([\d.]+)(px)?["']/i.exec(text);
    const width = vb ? Number(vb[1]) : w ? Number(w[1]) : 0, height = vb ? Number(vb[2]) : h ? Number(h[1]) : 0;
    return width && height ? { format: "svg", width, height, alpha: true } : null;
  }
  return null;
}

/** Why an SVG isn't safe to show (scripts, event handlers, outside links), or null. */
export function svgProblem(svg: string): string | null {
  if (/<script[\s>]/i.test(svg)) return "SVG files can't contain scripts.";
  if (/<foreignObject[\s>]/i.test(svg)) return "SVG files can't contain foreignObject.";
  if (/\son[a-z]+\s*=/i.test(svg)) return "SVG files can't contain event handlers (onclick, onload…).";
  if (/javascript:/i.test(svg)) return "SVG files can't contain javascript: links.";
  if (/(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/)/i.test(svg)) return "SVG files can't link to outside files; embed everything.";
  if (/@import|url\(\s*["']?\s*(?!#|data:image\/)/i.test(svg)) return "SVG styles can't load outside files.";
  if (/<!ENTITY/i.test(svg)) return "SVG files can't declare entities.";
  return null;
}

/**
 * Checks an uploaded artwork against its skin type's spec. Returns the problems (empty = OK).
 * `name` is the original file name, `bytes` the file content.
 */
export function checkArtwork(type: SkinType, name: string, bytes: Uint8Array): { problems: string[]; info: ReturnType<typeof imageInfo> } {
  const spec = skinSpec(type);
  const problems: string[] = [];
  if (!spec || spec.input !== "file") return { problems: ["This skin type takes colours, not a file."], info: null };
  const m = FILE_NAME_RE.exec(name);
  if (!m) problems.push(`Name the file like ${exampleFileName(type, "skin-name", "yourhandle", spec.formats![0])} (lower case, hyphens, no spaces).`);
  else if (m[1] !== type) problems.push(`The file name must start with "${type}_".`);
  if (spec.maxBytes && bytes.length > spec.maxBytes) problems.push(`The file is ${fmtBytes(bytes.length)}; the limit is ${fmtBytes(spec.maxBytes)}.`);
  const info = imageInfo(bytes);
  if (!info) { problems.push("Couldn't read the image. Use " + spec.formats!.map((f) => f.toUpperCase()).join(", ") + "."); return { problems, info }; }
  if (!spec.formats!.includes(info.format)) problems.push(`${info.format.toUpperCase()} isn't allowed here; use ${spec.formats!.map((f) => f.toUpperCase()).join(" or ")}.`);
  if (m && m[5] !== info.format) problems.push(`The file says .${m[5]} but it is a ${info.format.toUpperCase()}.`);
  if (info.format === "svg") {
    if (spec.width && spec.height && Math.abs(info.width / info.height - spec.width / spec.height) > 0.01) problems.push(`The SVG viewBox must be ${spec.width === spec.height ? "square" : `${spec.width}:${spec.height}`}.`);
    const bad = svgProblem(new TextDecoder().decode(bytes));
    if (bad) problems.push(bad);
  } else if (spec.width && spec.height && (info.width !== spec.width || info.height !== spec.height)) {
    problems.push(`The image is ${info.width} × ${info.height} px; it must be exactly ${spec.width} × ${spec.height} px.`);
  }
  if (spec.transparent && info.alpha === false) problems.push("The background must be transparent (PNG/WebP with an alpha channel).");
  return { problems, info };
}

export const fmtBytes = (n: number) => (n >= MB ? `${(n / MB).toFixed(n % MB ? 1 : 0)} MB` : `${Math.round(n / KB)} KB`);

// ───────────── colours ─────────────

export const HEX_RE = /^#[0-9a-f]{6}$/i;

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The colour tokens an app theme sets (CSS variables in globals.css). */
export const THEME_TOKENS = [
  { key: "brand", css: "--brand", label: "Brand" },
  { key: "amber", css: "--brand-amber", label: "Accent" },
  { key: "ai", css: "--ai", label: "Action (buttons, links)" },
  { key: "shu", css: "--shu", label: "Stamp red" },
  { key: "washi", css: "--washi", label: "Page background" },
  { key: "paper", css: "--paper", label: "Card background" },
  { key: "ink", css: "--ink", label: "Text" },
  { key: "inkSoft", css: "--ink-soft", label: "Soft text" },
  { key: "line", css: "--line", label: "Lines" },
] as const;
export type ThemeKey = (typeof THEME_TOKENS)[number]["key"];
export interface ThemeMeta { mode: "light" | "dark"; colors: Record<ThemeKey, string> }

export function themeProblems(t: Partial<ThemeMeta> | null | undefined): string[] {
  const out: string[] = [];
  const c = t?.colors as Partial<Record<ThemeKey, string>> | undefined;
  if (t?.mode !== "light" && t?.mode !== "dark") out.push("Pick light or dark.");
  for (const tok of THEME_TOKENS) if (!c?.[tok.key] || !HEX_RE.test(c[tok.key]!)) out.push(`${tok.label}: enter a colour like #ea4607.`);
  if (out.length) return out;
  const r = (a: ThemeKey, b: ThemeKey) => contrast(c![a]!, c![b]!);
  if (r("ink", "paper") < 4.5) out.push(`Text on card background is ${r("ink", "paper").toFixed(1)}:1; it needs 4.5:1.`);
  if (r("ink", "washi") < 4.5) out.push(`Text on page background is ${r("ink", "washi").toFixed(1)}:1; it needs 4.5:1.`);
  if (r("inkSoft", "paper") < 3) out.push(`Soft text on card background is ${r("inkSoft", "paper").toFixed(1)}:1; it needs 3:1.`);
  if (Math.max(contrast(c!.ai!, "#ffffff"), contrast(c!.ai!, "#16120e")) < 4.5) out.push("Action colour: button text can't reach 4.5:1 in white or black. Pick a darker or lighter shade.");
  if (r("ai", "paper") < 3) out.push(`Action colour on card background is ${r("ai", "paper").toFixed(1)}:1; links need 3:1.`);
  return out;
}

/** Text colour on the action colour (white or near-black, whichever reads better). */
export const onColor = (hex: string) => (contrast(hex, "#ffffff") >= contrast(hex, "#16120e") ? "#ffffff" : "#16120e");

/** CSS for an equipped theme. Specificity beats the light/dark rules in globals.css. */
export function themeCss(t: ThemeMeta): string {
  const vars = THEME_TOKENS.map((tok) => `${tok.css}:${t.colors[tok.key]}`);
  const hoverMix = t.mode === "dark" ? "white" : "black";
  vars.push(`--on-ai:${onColor(t.colors.ai)}`, `--ai-hover:color-mix(in srgb,${t.colors.ai} 85%,${hoverMix})`, `--ai-press:color-mix(in srgb,${t.colors.ai} 72%,${hoverMix})`,
    `--brand-gradient:linear-gradient(0deg,${t.colors.amber} 0%,${t.colors.brand} 100%)`, `color-scheme:${t.mode}`);
  return `:root:root:root{${vars.join(";")}}`;
}

export function nameColorProblems(colors: unknown): string[] {
  if (!Array.isArray(colors) || colors.length < 2 || colors.length > 3) return ["Pick two or three colours."];
  const out: string[] = [];
  for (const c of colors) {
    if (typeof c !== "string" || !HEX_RE.test(c)) { out.push(`"${String(c)}" isn't a colour like #ea4607.`); continue; }
    if (Math.max(contrast(c, "#ffffff"), contrast(c, "#121417")) < 3) out.push(`${c} is too faint on both light and dark backgrounds.`);
  }
  return out;
}
export const nameGradient = (colors: string[]) => `linear-gradient(90deg, ${colors.join(", ")})`;

// ───────────── Google Drive archive (Sò, 2026-12-16) ─────────────

/** Where a reviewed Creative entry goes on Drive. Pending and approved-but-unpublished entries stay in Supabase. */
export interface ArchivableEntry {
  status: string; shop_item_id: string | null; file_path: string | null; skin_type: string; name: string; created_at: string;
  file_info: { format?: string; drive?: { id: string } | null } | null;
}
export const ARCHIVE_FOLDERS: Record<string, string> = { approved: "Approved", rejected: "Sent back", withdrawn: "Withdrawn" };

export function archivePlan(s: ArchivableEntry, handle: string): { subfolders: string[]; name: string } | null {
  if (!s.file_path || s.file_info?.drive) return null;
  if (s.status === "approved" ? !s.shop_item_id : !(s.status in ARCHIVE_FOLDERS)) return null;
  const ext = String(s.file_info?.format ?? s.file_path.split(".").pop() ?? "png");
  const day = s.created_at.slice(0, 10);
  return {
    subfolders: [ARCHIVE_FOLDERS[s.status], skinSpec(s.skin_type)?.label ?? s.skin_type],
    name: `${s.skin_type}_${slugPart(s.name)}_${slugPart(handle)}_${day}.${ext}`,
  };
}
