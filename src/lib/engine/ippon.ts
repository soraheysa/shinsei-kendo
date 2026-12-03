import type { IpponMark, Outcome } from "./types";

/** Ippon marks: M K D T (men, kote, do, tsuki) and H (ippon awarded after two
 *  hansoku). Circled letters mark the first ippon of the bout. ▲ / △ are
 *  hansoku notes, not points. */
const IPPON_MARKS = new Set(["M", "K", "D", "T", "H", "Ⓜ", "Ⓚ", "Ⓓ", "Ⓣ", "Ⓗ"]);
export const HANSOKU_MARKS = new Set(["▲", "△"]);

export function isIppon(mark: IpponMark): boolean {
  return IPPON_MARKS.has(mark.trim());
}

/** Official count: only real ippon marks score. */
export function countIppons(marks: IpponMark[]): number {
  return marks.filter(isIppon).length;
}

/**
 * The legacy sheet's arithmetic (Shiai List!I and !U), kept only so that the
 * archive reproduces the old Rank Points exactly:
 *   red = non-empty marks − "△", white = non-empty marks − "▲".
 * Because ▲ is a hansoku note, the red-side formula counted it as an ippon.
 */
export function legacyCountIppons(marks: IpponMark[], side: "red" | "white"): number {
  const filled = marks.filter((m) => m && m.trim() !== "");
  const ignore = side === "red" ? "△" : "▲";
  return filled.length - filled.filter((m) => m === ignore).length;
}

export function decideOutcome(redIppons: number, whiteIppons: number): Outcome {
  if (redIppons > whiteIppons) return "red";
  if (whiteIppons > redIppons) return "white";
  return "draw";
}

export type Target = "men" | "kote" | "do" | "tsuki" | "hansoku";
const TARGETS: Record<string, Target> = {
  M: "men", "Ⓜ": "men", K: "kote", "Ⓚ": "kote", D: "do", "Ⓓ": "do",
  T: "tsuki", "Ⓣ": "tsuki", H: "hansoku", "Ⓗ": "hansoku",
};

/** Target an ippon mark scored on (null for hansoku notes). */
export function markTarget(mark: IpponMark): Target | null {
  return TARGETS[mark.trim()] ?? null;
}

export const CIRCLED: Record<string, string> = { M: "Ⓜ", K: "Ⓚ", D: "Ⓓ", T: "Ⓣ", H: "Ⓗ" };
