import type { IpponMark, Outcome } from "./types";

/**
 * Count ippons on one side, replicating the legacy sheet:
 *   red  = count(non-empty marks) - count("△")
 *   white = count(non-empty marks) - count("▲")
 * The triangle semantics are still being confirmed with the club; keeping
 * the sheet's arithmetic means imported history reproduces exactly.
 */
export function countIppons(marks: IpponMark[], side: "red" | "white"): number {
  const filled = marks.filter((m) => m && m.trim() !== "");
  const ignore = side === "red" ? "△" : "▲";
  return filled.length - filled.filter((m) => m === ignore).length;
}

export function decideOutcome(redIppons: number, whiteIppons: number): Outcome {
  if (redIppons > whiteIppons) return "red";
  if (whiteIppons > redIppons) return "white";
  return "draw";
}

const TARGETS: Record<string, "men" | "kote" | "do" | "tsuki" | "hansoku"> = {
  M: "men", "Ⓜ": "men",
  K: "kote", "Ⓚ": "kote",
  D: "do", "Ⓓ": "do",
  T: "tsuki", "Ⓣ": "tsuki",
  H: "hansoku", "Ⓗ": "hansoku", "▲": "hansoku", "△": "hansoku",
};

/** Map a mark to the target it scored on (for profile stats). */
export function markTarget(mark: IpponMark) {
  return TARGETS[mark.trim()] ?? null;
}
