import type { DojoData } from "./data";
import { activeAchievements, computeAchievements, type AchievementDef, type EarnedAchievement } from "./engine/achievements";
import type { Standing } from "./engine/replay";

export const catalogOf = (d: DojoData): AchievementDef[] => activeAchievements(d.rules.achievements as AchievementDef[] | undefined);

export function achievementsFor(d: DojoData, st: Standing): EarnedAchievement[] {
  const awards: Record<string, number> = {};
  for (const [key, byMember] of Object.entries(d.rules.achievementAwards ?? {})) if (byMember[st.id]) awards[key] = byMember[st.id];
  return computeAchievements(st, d.rules.tiers, {
    challengesSent: d.challenges.filter((c) => c.challenger === st.id).map((c) => c.createdAt.slice(0, 10)).sort(),
    betsWon: d.bets.filter((b) => b.memberId === st.id && b.status === "won").map((b) => ({ on: b.createdAt.slice(0, 10), odds: Number(b.odds) })).sort((a, b) => a.on.localeCompare(b.on)),
    awards,
  }, catalogOf(d));
}
