/**
 * Challenge types, each with its own colour (Sò, 2026-12-04).
 *  - stake: a Ranked match (moves Elo, at least 10 SHC). Older challenges with no flag count as Ranked.
 *  - friendly: a Normal match (no Elo, betting optional)
 *  - practice: a single bout a court admin added or opened in the recorder
 *  - team: a team match a court admin added
 */
export type ChallengeKind = "stake" | "friendly" | "practice" | "team";

export const CHALLENGE_KINDS: Record<ChallengeKind, { label: string; icon: string; color: string }> = {
  stake: { label: "Ranked match", icon: "⚔️", color: "#B52025" },
  friendly: { label: "Normal match", icon: "🤝", color: "#1D6FB8" },
  practice: { label: "Court bout", icon: "🎌", color: "#2E7D32" },
  team: { label: "Team match", icon: "🛡️", color: "#7B3FB8" },
};

/** `byAdmin`: the bout was added by a court admin rather than challenged by the fighter. */
export function challengeKind(c: { team?: unknown; stake: number; ranked?: boolean }, byAdmin: boolean): ChallengeKind {
  if (c.team) return "team";
  if (byAdmin) return "practice";
  if (c.ranked === undefined) return c.stake > 0 ? "stake" : "friendly";
  return c.ranked ? "stake" : "friendly";
}
