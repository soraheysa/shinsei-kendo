/**
 * Challenge types, each with its own colour (Sò, 2026-12-04).
 *  - stake: a member's challenge with SHC on it
 *  - friendly: a member's challenge with no stake
 *  - practice: a single bout a court admin added
 *  - team: a team match a court admin added
 */
export type ChallengeKind = "stake" | "friendly" | "practice" | "team";

export const CHALLENGE_KINDS: Record<ChallengeKind, { label: string; icon: string; color: string }> = {
  stake: { label: "Stake challenge", icon: "⚔️", color: "#B52025" },
  friendly: { label: "Friendly challenge", icon: "🤝", color: "#1D6FB8" },
  practice: { label: "Practice bout", icon: "🎌", color: "#2E7D32" },
  team: { label: "Team match", icon: "🛡️", color: "#7B3FB8" },
};

/** `byAdmin`: the bout was added by a court admin rather than challenged by the fighter. */
export function challengeKind(c: { team?: unknown; stake: number }, byAdmin: boolean): ChallengeKind {
  if (c.team) return "team";
  if (byAdmin) return "practice";
  return c.stake > 0 ? "stake" : "friendly";
}
