import type { DojoData } from "./data";
import { computeAchievements, type EarnedAchievement } from "./engine/achievements";
import type { Standing } from "./engine/replay";

export function achievementsFor(d: DojoData, st: Standing): EarnedAchievement[] {
  return computeAchievements(st, d.rules.tiers, {
    challengesSent: d.challenges.filter((c) => c.challenger === st.id).map((c) => c.createdAt.slice(0, 10)).sort(),
    betsWon: d.bets.filter((b) => b.memberId === st.id && b.status === "won").map((b) => ({ on: b.createdAt.slice(0, 10), odds: Number(b.odds) })).sort((a, b) => a.on.localeCompare(b.on)),
  });
}
