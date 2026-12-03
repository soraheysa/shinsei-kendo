import type { RuleSet } from "./types";

/**
 * Default rule set for Shinsei Kendo Club. Every dojo stores its own copy
 * (dojos.rules JSON) so a future club can tune it without code changes.
 * Elo parameters follow the club's Kendo Elo spec. Tier bands and the SHC
 * stake scale are PROPOSALS pending confirmation.
 */
export const SHINSEI_RULES: RuleSet = {
  elo: {
    defaultRating: 1200,
    scale: 400,
    kNumerator: 800,
    kOffset: 20,
    kFloor: 10,
    ipponFactor: { win20: 1.5, win21: 1.2, win10: 1.1, winOther: 1.0, draw11: 1.1, draw00: 1.0 },
    regulationSec: 90,
    timeWeight: 0.5,
  },
  shc: { mode: "elo-stake", stakeScale: 2 },
  // Legacy bands translated with rating = 1200 + 2 × Rank Points
  // (180 → 1560, 140 → 1480, 100 → 1400, 60 → 1320, 20 → 1240).
  tiers: [
    { rank: 1, name: "Challenger", role: "Dai Senpai", min: 1560 },
    { rank: 2, name: "Diamond", role: "Senior Senpai", min: 1480 },
    { rank: 3, name: "Platinum", role: "Junior Senpai", min: 1400 },
    { rank: 4, name: "Gold", role: "Senior Kouhai", min: 1320 },
    { rank: 5, name: "Silver", role: "Junior Kouhai", min: 1240 },
    { rank: 6, name: "Bronze", role: "New Bogu", min: 0 },
  ],
};

/** Seed a player's opening Elo from their legacy season-start Rank Points. */
export const seedRatingFromLegacy = (rankPoints: number) => 1200 + 2 * rankPoints;
