/**
 * Legacy "Rank Point" rules from the Shinsei's Challengers Google Sheet
 * (Set up / Shiai List / Tier Ranking tabs). Kept so imported history can be
 * reproduced exactly and shown as an archive next to the official Elo.
 */
import { legacyCountIppons, decideOutcome } from "./ippon";
import { roundHalfAway } from "./round";
import type { MatchRecord } from "./types";

/** Set up!C:F — tier gap (own tier# minus opponent tier#) → multipliers. */
export const LEGACY_GAP_TABLE: Record<number, { win: number; draw: number; lose: number }> = {
  6: { win: 0, draw: 0, lose: 0 },
  5: { win: 10, draw: 4, lose: 0 },
  4: { win: 5, draw: 2, lose: 0 },
  3: { win: 2, draw: 1, lose: 0.25 },
  2: { win: 1.5, draw: 0.5, lose: 0.5 },
  1: { win: 1.25, draw: 0, lose: 0.75 },
  0: { win: 1, draw: 0, lose: 1 },
  [-1]: { win: 0.75, draw: 0, lose: 1.25 },
  [-2]: { win: 0.5, draw: -0.5, lose: 1.5 },
  [-3]: { win: 0.25, draw: -1, lose: 2 },
  [-4]: { win: 0, draw: -2, lose: 5 },
  [-5]: { win: 0, draw: -4, lose: 10 },
};

/** Set up!H:L — tier bands on Rank Points (lower bound exclusive in the sheet). */
export const LEGACY_TIERS = [
  { rank: 1, name: "Challenger", role: "Dai Senpai", min: 180 },
  { rank: 2, name: "Diamond", role: "Senior Senpai", min: 140 },
  { rank: 3, name: "Platinum", role: "Junior Senpai", min: 100 },
  { rank: 4, name: "Gold", role: "Senior Kouhai", min: 60 },
  { rank: 5, name: "Silver", role: "Junior Kouhai", min: 20 },
  { rank: 6, name: "Bronze", role: "New Bogu", min: 0 },
];

export interface LegacySideResult {
  ippons: number;
  base: number;
  gap: number | null;
  multiplier: number;
  score: number;
  shc: number;
}

/** One bout under the legacy rules, using the tiers written on the sheet. */
export function legacyBout(m: MatchRecord): { outcome: ReturnType<typeof decideOutcome>; red: LegacySideResult; white: LegacySideResult } {
  const ri = legacyCountIppons(m.redMarks, "red");
  const wi = legacyCountIppons(m.whiteMarks, "white");
  const outcome = decideOutcome(ri, wi);
  const side = (me: "red" | "white"): LegacySideResult => {
    const myIppons = me === "red" ? ri : wi;
    const oppIppons = me === "red" ? wi : ri;
    const myTier = me === "red" ? m.legacyRedTier : m.legacyWhiteTier;
    const oppTier = me === "red" ? m.legacyWhiteTier : m.legacyRedTier;
    const won = outcome === me;
    const draw = outcome === "draw";
    const base = won ? 2 : draw ? 1 : -oppIppons;
    const gap = myTier != null && oppTier != null ? myTier - oppTier : null;
    const row = gap != null ? LEGACY_GAP_TABLE[gap] : undefined;
    // The sheet wraps the lookup in IFERROR → multiplier blank → score 0.
    const multiplier = row ? (won ? row.win : draw ? row.draw : row.lose) : 0;
    const lost = !won && !draw;
    const shc = roundHalfAway((lost ? -1 : 1) * m.bet * multiplier);
    return { ippons: myIppons, base, gap, multiplier, score: base * multiplier, shc };
  };
  return { outcome, red: side("red"), white: side("white") };
}
