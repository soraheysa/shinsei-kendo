/**
 * Quests (Sò, 2026-12-04). A member picks up to 3 quests at a time, does them,
 * and a Level 3+ member confirms to pay the posted reward. Abandoning is free 3
 * times per semester; from the 4th, 10% of the quest's reward is charged.
 */
export const QUEST_TYPES: { key: string; label: string; icon: string; subtypes: { key: string; label: string }[] }[] = [
  { key: "stamina", label: "Stamina training", icon: "💪", subtypes: [
    { key: "hayasuburi", label: "Hayasuburi" }, { key: "running", label: "Laps running" }, { key: "frog", label: "Frog leap" }, { key: "other", label: "Other training" },
  ] },
  { key: "chore", label: "Club chore", icon: "🧹", subtypes: [] },
  { key: "donation", label: "Donation", icon: "🎁", subtypes: [
    { key: "equipment", label: "Kendogi & equipment" }, { key: "creative", label: "Creative work" }, { key: "food", label: "Food & drink" }, { key: "other", label: "Others" },
  ] },
];
export const questType = (k: string) => QUEST_TYPES.find((t) => t.key === k) ?? QUEST_TYPES[1];
export const questSubtype = (k: string, s: string | null | undefined) => (s ? questType(k).subtypes.find((x) => x.key === s)?.label ?? null : null);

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
