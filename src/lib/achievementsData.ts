import type { DojoData } from "./data";
import { activeAchievements, computeAchievements, type AchievementDef, type EarnedAchievement } from "./engine/achievements";
import type { Standing } from "./engine/replay";
import { clubToday, currentSemester } from "./engine/semester";
import { shcFactsFor } from "./shcData";

export const catalogOf = (d: DojoData): AchievementDef[] => activeAchievements(d.rules.achievements as AchievementDef[] | undefined);

export function achievementsFor(d: DojoData, st: Standing): EarnedAchievement[] {
  const awards: Record<string, number> = {};
  for (const [key, byMember] of Object.entries(d.rules.achievementAwards ?? {})) if (byMember[st.id]) awards[key] = byMember[st.id];
  return computeAchievements(st, d.rules.tiers, {
    challengesSent: d.challenges.filter((c) => c.challenger === st.id).map((c) => c.createdAt.slice(0, 10)).sort(),
    betsWon: d.bets.filter((b) => b.memberId === st.id && b.status === "won").map((b) => ({ on: b.createdAt.slice(0, 10), odds: Number(b.odds) })).sort((a, b) => a.on.localeCompare(b.on)),
    questsDone: d.taskClaims.filter((c) => c.memberId === st.id && c.status === "approved")
      .map((c) => ({ on: (c.decidedAt ?? c.createdAt).slice(0, 10), category: d.tasks.find((t) => t.id === c.taskId)?.category ?? "" })).sort((a, b) => a.on.localeCompare(b.on)),
    bountiesOn: d.tasks.filter((t) => t.category === "bounty" && t.target === st.id && t.approval === "approved").map((t) => t.createdAt.slice(0, 10)).sort(),
    questsPosted: d.tasks.filter((t) => t.posterMember === st.id && t.approval === "approved").map((t) => t.createdAt.slice(0, 10)).sort(),
    eventsAttended: [...new Map((d.eventCheckIns ?? []).filter((c) => c.memberId === st.id && c.achievement).map((c) => [c.eventId, clubToday(new Date(c.at))])).values()].sort(),
    shc: shcFactsFor(d, st.id),
    awards,
  }, catalogOf(d), seasonStartOf(d));
}

/** Start of the current season (semester); seasonal achievements count from here. */
export function seasonStartOf(d: DojoData): string | null {
  const today = clubToday(), sems = d.rules.semesters ?? [];
  const cur = currentSemester(sems, today);
  if (cur) return cur.startsOn;
  // Between semesters: the new season starts the day after the last one ended.
  const last = sems.filter((s) => s.endsOn < today).sort((a, b) => a.endsOn.localeCompare(b.endsOn)).pop();
  return last ? new Date(Date.parse(last.endsOn) + 86_400_000).toISOString().slice(0, 10) : null;
}
