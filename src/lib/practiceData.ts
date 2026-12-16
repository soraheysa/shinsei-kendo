import { can, isEmb, type DojoData } from "./data";
import { practiceRules, practiceWindow, type PracticeRules, type PracticeWindow } from "./engine/practice";

/** Who edits the practice schedule and off days: owner, admin, any EMB seat or any BoT seat (Sò 2026-12-16). */
export const canManagePractice = (d: DojoData) => isEmb(d.me) || can(d.me, "grade");

export const practiceRulesOf = (d: DojoData): PracticeRules => practiceRules((d.rules as { practice?: Partial<PracticeRules> }).practice);

/** The quick check-in state for the signed-in member right now. */
export function myPractice(d: DojoData, now = new Date()): { window: PracticeWindow; checkedIn: boolean; ready: boolean } {
  const window = practiceWindow(practiceRulesOf(d), now);
  const me = d.me?.memberId;
  const checkedIn = Boolean(me && (d.practiceCheckIns ?? []).some((c) => c.memberId === me && c.on === window.date));
  return { window, checkedIn, ready: d.practiceCheckIns !== undefined };
}
