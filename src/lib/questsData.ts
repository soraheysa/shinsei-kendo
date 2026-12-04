import type { DojoData } from "./data";
import { seasonStartOf } from "./achievementsData";

/** Quests a member abandoned this semester (the free-abandon count resets every semester). */
export function abandonsThisSemester(d: DojoData, memberId: string) {
  const from = seasonStartOf(d) ?? "0000";
  return d.taskClaims.filter((c) => c.memberId === memberId && c.status === "abandoned" && (c.decidedAt ?? c.createdAt).slice(0, 10) >= from).length;
}
