/**
 * Quests (Sò, 2026-12-04). A member picks up to 3 quests at a time, does them,
 * and a Level 3+ member confirms to pay the posted reward. Abandoning is free 3
 * times per semester; from the 4th, 10% of the quest's reward is charged.
 */
/** Each quest type has its own colour (Sò, 2026-12-04). */
export const QUEST_TYPES: { key: string; label: string; icon: string; color: string; band?: string; subtypes: { key: string; label: string; icon?: string }[] }[] = [
  { key: "stamina", label: "Stamina training", icon: "💪", color: "#C2410C", subtypes: [
    { key: "hayasuburi", label: "Hayasuburi", icon: "🗡️" }, { key: "running", label: "Laps running", icon: "🏃" }, { key: "frog", label: "Frog leap", icon: "🐸" }, { key: "other", label: "Other training", icon: "🏋️" },
  ] },
  { key: "chore", label: "Club chore", icon: "🧹", color: "#0F766E", subtypes: [] },
  { key: "donation", label: "Donation", icon: "🎁", color: "#9D174D", subtypes: [
    { key: "equipment", label: "Kendogi & equipment", icon: "🥋" }, { key: "creative", label: "Creative work", icon: "🎨" }, { key: "food", label: "Food & drink", icon: "🍱" }, { key: "other", label: "Others", icon: "📦" },
  ] },
  // A bounty on a player (Sò, 2026-12-04): settles itself from recorded bouts, nobody picks or confirms it.
  { key: "bounty", label: "Bounty", icon: "🎯", color: "#D7141F", band: "linear-gradient(120deg, #5C0610 0%, #B30F1C 40%, #E8202A 70%, #FF5A1F 100%)", subtypes: [
    { key: "win", label: "Win against", icon: "⚔️" }, { key: "ippon", label: "Ippon on", icon: "💥" },
  ] },
];
export const isBounty = (t: { category: string }) => t.category === "bounty";
export const questType = (k: string) => QUEST_TYPES.find((t) => t.key === k) ?? QUEST_TYPES[1];
export const questSubtype = (k: string, s: string | null | undefined) => (s ? questType(k).subtypes.find((x) => x.key === s)?.label ?? null : null);

/** Donation quests pay per unit donated (Sò, 2026-12-04): the reward is per unit and the confirmer sets how many count. */
export const perUnit = (t: { category: string }) => t.category === "donation";
export const unitName = (t: { unitLabel?: string | null }) => t.unitLabel || "item";
/** What a confirmed claim paid: reward x units for a donation quest, the reward otherwise. */
export const claimPay = (t: { category: string; reward: number }, c: { paidUnits?: number | null; units?: number | null }) =>
  perUnit(t) ? t.reward * (c.paidUnits ?? c.units ?? 1) : t.reward;

/** Chore quests run in weekly periods (Sò, 2026-12-04): a take covers 7 days, and Level 3+ confirm it once the week is over. */
export const isChore = (t: { category: string }) => t.category === "chore";
export const CHORE_WEEK_MS = 7 * 86_400_000;
export const choreWeekEnd = (takenAt: string) => new Date(new Date(takenAt).getTime() + CHORE_WEEK_MS);
export const choreWeekOver = (takenAt: string, now = new Date()) => now >= choreWeekEnd(takenAt);
/** The week's last day for display (Vietnam date). */
export const choreWeekLabel = (takenAt: string) => new Date(choreWeekEnd(takenAt).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

export const MAX_ACTIVE_QUESTS = 3;
export const FREE_ABANDONS = 3;
export const ABANDON_RATE = 0.1;

/** SHC charged for abandoning, given how many were already abandoned this semester. */
export const abandonPenalty = (reward: number, abandonedBefore: number, free = FREE_ABANDONS, rate = ABANDON_RATE) =>
  abandonedBefore < free ? 0 : Math.max(1, Math.ceil(reward * rate - 1e-9));

/** Statuses that hold one of the 3 quest slots. */
export const holdsSlot = (status: string) => status === "active" || status === "pending";

/** Fee for posting a personal quest: 5% of the reward, rounded up, at least 1 (Sò, 2026-12-04). */
export const POSTING_FEE = 0.05;
export const postingFee = (reward: number, rate = POSTING_FEE) => (reward > 0 ? Math.max(1, Math.ceil(reward * rate - 1e-9)) : 0);

export type PostedAs = "self" | "emb" | "boa" | "bot" | "club";
export const POSTED_AS_LABEL: Record<PostedAs, string> = { self: "Personal", emb: "EMB", boa: "BoA", bot: "BoT", club: "Club" };

/**
 * Who collects a bounty from this bout, if anyone: the target's opponent, when they beat the target ("win")
 * or score at least one ippon on them ("ippon"). The poster of the bounty never collects it.
 */
export function bountyCollector(
  b: { target: string; on: string; poster: string | null },
  m: { red: string; white: string; redIppons: number; whiteIppons: number; outcome: "red" | "white" | "draw" },
): string | null {
  const side = m.red === b.target ? "red" : m.white === b.target ? "white" : null;
  if (!side) return null;
  const opp = side === "red" ? m.white : m.red;
  if (opp === b.poster) return null;
  const oppSide = side === "red" ? "white" : "red";
  const hit = b.on === "ippon" ? (oppSide === "red" ? m.redIppons : m.whiteIppons) > 0 : m.outcome === oppSide;
  return hit ? opp : null;
}
