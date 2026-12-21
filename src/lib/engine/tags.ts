/**
 * Shiai tags for player proficiency (Sò 2026-12-19, phase 2): kamae, ippon detail, waza category and timing.
 * The recorder keeps M/K/D/T on its buttons; the detail lives on each ippon in the bout's event log.
 */
import type { IpponDetail, Kamae, Side, Strike } from "./live";

export const KAMAE: { key: Kamae; label: string; family: "itto" | "nito" }[] = [
  { key: "chudan", label: "Chūdan", family: "itto" },
  { key: "jodan", label: "Jōdan", family: "itto" },
  { key: "katate_jodan", label: "Katate jōdan", family: "itto" },
  { key: "sei_nito", label: "Sei-nitō", family: "nito" },
  { key: "gyaku_nito", label: "Gyaku-nitō", family: "nito" },
];
export const KAMAE_LABEL: Record<Kamae, string> = Object.fromEntries(KAMAE.map((k) => [k.key, k.label])) as Record<Kamae, string>;
export const familyOf = (k: Kamae) => KAMAE.find((x) => x.key === k)!.family;
export const isKamae = (x: unknown): x is Kamae => KAMAE.some((k) => k.key === x);

/** Kamae a player may switch to mid-bout: within their family (Sò: itto ↔ itto, nitō ↔ nitō). */
export const switchable = (k: Kamae) => KAMAE.filter((x) => x.family === familyOf(k)).map((x) => x.key);

/** Starting kamae from the profile's style (itto / nito / jodan). */
export function kamaeFromStyle(style: string | null | undefined): Kamae {
  const s = (style ?? "").toLowerCase();
  if (s.includes("gyaku")) return "gyaku_nito";
  if (s.includes("nito") || s.includes("nitō")) return "sei_nito";
  if (s.includes("katate")) return "katate_jodan";
  if (s.includes("jodan") || s.includes("jōdan")) return "jodan";
  return "chudan";
}

export const isJodan = (k: Kamae | null | undefined) => k === "jodan" || k === "katate_jodan";
export const isNito = (k: Kamae | null | undefined) => k === "sei_nito" || k === "gyaku_nito";

/** Which detail questions the recorder asks for one ippon. */
export function detailQuestions(target: Strike | "H", own: Kamae | null | undefined, opp: Kamae | null | undefined) {
  return {
    dou: target === "D",
    grip: isJodan(own) && target !== "H",
    hand: (isJodan(opp) || isNito(opp)) && target !== "H",
  };
}

/** Drop detail the ippon's situation does not call for. */
export function cleanDetail(raw: IpponDetail, q: ReturnType<typeof detailQuestions>): IpponDetail {
  const d: IpponDetail = {};
  if (q.dou && (raw.dou === "sei" || raw.dou === "gyaku")) d.dou = raw.dou;
  if (q.grip && (raw.grip === "morote" || raw.grip === "katate")) d.grip = raw.grip;
  if (q.hand && (raw.hand === "hidari" || raw.hand === "migi")) d.hand = raw.hand;
  return d;
}

export type Timing = "sen_sen_no_sen" | "sen_no_sen" | "go_no_sen";
export type Category = "shikake" | "oji";
export const TIMING_LABEL: Record<Timing, string> = { sen_sen_no_sen: "Sen sen no sen", sen_no_sen: "Sen no sen", go_no_sen: "Go no sen" };
export const CATEGORY_LABEL: Record<Category, string> = { shikake: "Shikake", oji: "Ōji" };

/**
 * Category and timing of a waza (Sò's table, 2026-12-19):
 *  - sen sen no sen (shikake): debana, ai-uchi
 *  - sen no sen (shikake): ippon-uchi, renzoku, harai, hari, osae, maki, katsugi (and any other own attack)
 *  - go no sen (ōji): suriage, kaeshi, nuki, uchiotoshi, hiki waza after a blocked strike
 * Hiki waza from tsubazeriai without a blocked strike counts as sen no sen (assumption, unconfirmed).
 * `overrides` (rules.recorder.wazaTags) maps an exact waza name to its tags.
 */
export function wazaTags(technique: string | null | undefined, overrides?: Record<string, { category: Category; timing: Timing }>): { category: Category; timing: Timing } | null {
  if (!technique) return null;
  const o = overrides?.[technique];
  if (o) return o;
  const t = technique.toLowerCase().replace(/[-_]/g, " ");
  if (/aiuchi|ai uchi|debana/.test(t)) return { category: "shikake", timing: "sen_sen_no_sen" };
  if (/suriage|kaeshi|nuki|uchiotoshi|uchi otoshi|after a block/.test(t)) return { category: "oji", timing: "go_no_sen" };
  return { category: "shikake", timing: "sen_no_sen" };
}

/** Plain words for an ippon's detail, e.g. "gyaku dō · katate · hidari". */
export function detailText(d: IpponDetail | undefined): string {
  if (!d) return "";
  return [d.dou && `${d.dou} dō`, d.grip, d.hand].filter(Boolean).join(" · ");
}

/** Side of an ippon's scorer seen from the other side. */
export const otherSide = (s: Side): Side => (s === "red" ? "white" : "red");
