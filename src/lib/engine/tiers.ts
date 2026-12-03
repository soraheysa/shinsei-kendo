import type { Tier } from "./types";

/** Highest tier whose lower bound the rating reaches. Below every band → lowest tier. */
export function tierFor(rating: number, tiers: Tier[]): Tier {
  const sorted = [...tiers].sort((a, b) => b.min - a.min);
  return sorted.find((t) => rating >= t.min) ?? sorted[sorted.length - 1];
}
