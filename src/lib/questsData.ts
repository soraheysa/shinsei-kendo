import { isAdmin, isLevel3, type DojoData, type Role } from "./data";
import { seasonStartOf } from "./achievementsData";
import { isTaikai } from "./engine/quests";

/** Quests a member abandoned this semester (the free-abandon count resets every semester). Dropping a taikai quest is free and not counted. */
export function abandonsThisSemester(d: DojoData, memberId: string) {
  const from = seasonStartOf(d) ?? "0000";
  return d.taskClaims.filter((c) => c.memberId === memberId && c.status === "abandoned" && !isTaikai(d.tasks.find((t) => t.id === c.taskId) ?? { category: "" }) && (c.decidedAt ?? c.createdAt).slice(0, 10) >= from).length;
}

/**
 * Who confirms a quest's result: the quest giver (Sò, 2026-12-04). A personal quest: the member who posted it.
 * A board quest: anyone on that board, or owner/admin. A club quest: owner/admin. Bounties too: the bout creates the claim, the giver confirms it.
 * Nobody confirms a quest they completed (checked where the claim is known).
 */
export function confirmsQuest(d: DojoData, t: { postedAs: string; posterMember: string | null; category: string }, who: { role: Role | null; memberId: string | null } | null): boolean {
  if (!who?.memberId) return false;
  // Chore quests are confirmed week by week by any Level 3+ member (Sò, 2026-12-04), as well as by the giver.
  if (t.category === "chore" && isLevel3(who)) return true;
  if (t.postedAs === "self") return t.posterMember === who.memberId;
  if (isAdmin(who)) return true;
  return t.postedAs !== "club" && d.boards.some((b) => b.memberId === who.memberId && b.board === t.postedAs);
}
