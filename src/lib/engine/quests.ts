import { SKIN_SPECS } from "./skins";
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
  // A tournament outside the club (Sò, 2026-12-05): the board picks which members it's for, and each one is paid once.
  { key: "taikai", label: "Taikai", icon: "🏆", color: "#A16207", band: "linear-gradient(120deg, #3B2A05 0%, #8A5A07 40%, #C9971A 75%, #F2C94C 100%)", subtypes: [
    { key: "enter", label: "Enter & fight", icon: "🎌" }, { key: "win", label: "Win a bout", icon: "⚔️" }, { key: "podium", label: "Reach the podium", icon: "🥇" }, { key: "spirit", label: "Fighting spirit award", icon: "🔥" }, { key: "other", label: "Other goal", icon: "🏯" },
  ] },
  // Artwork for the market (Sò, 2026-12-08): only the owner or an admin posts these, in the Creative studio.
  { key: "creative", label: "Creative", icon: "🎨", color: "#7C3AED", band: "linear-gradient(120deg, #4c1d95 0%, #7c3aed 45%, #db2777 80%, #f2af43 100%)", subtypes: SKIN_SPECS.map((t) => ({ key: t.key, label: t.label, icon: t.icon })) },
  // A bounty on a player (Sò, 2026-12-04): settles itself from recorded bouts, nobody picks or confirms it.
  { key: "bounty", label: "Bounty", icon: "🎯", color: "#D7141F", band: "linear-gradient(120deg, #5C0610 0%, #B30F1C 40%, #E8202A 70%, #FF5A1F 100%)", subtypes: [
    { key: "win", label: "Win against", icon: "⚔️" }, { key: "ippon", label: "Ippon on", icon: "💥" },
  ] },
];
/** Creative quests take artwork in the Creative studio, not the pick / report flow. */
export const isCreative = (t: { category: string }) => t.category === "creative";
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

/**
 * Taikai quests (Sò, 2026-12-05): member-specific quests for a tournament outside the club. Only the members
 * picked for it can hold it, they get it straight away (no picking), it doesn't take one of their 3 quest slots,
 * dropping it is free, and it can be reported from the tournament day on. It expires once that day is over
 * (Sò, 2026-12-16): it moves from the board to the Expired list, can't be taken or given, but can still be reported.
 */
export const isTaikai = (t: { category: string }) => t.category === "taikai";
/** Can this taikai quest be reported yet? (today and eventOn are Vietnam dates, YYYY-MM-DD) */
export const taikaiOpen = (t: { eventOn?: string | null }, today: string) => !t.eventOn || today >= t.eventOn;
/** Has this taikai quest expired (the tournament day is over)? No tournament day = never expires. */
export const taikaiExpired = (t: { category: string; eventOn?: string | null }, today: string) => isTaikai(t) && !!t.eventOn && today > t.eventOn;
/** An unreported claim on an expired taikai quest (shown in the Expired list, not My quests). */
export const claimExpired = (t: { category: string; eventOn?: string | null } | undefined, status: string, today: string) => !!t && status === "active" && taikaiExpired(t, today);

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

/** Who can give a new quest (Sò, 2026-12-17): a board only. "self" (personal) and "club" stay readable for old quests. */
export const BOARD_GIVERS = ["emb", "boa", "bot"] as const;
export type BoardGiver = (typeof BOARD_GIVERS)[number];
export const isBoardGiver = (as: string): as is BoardGiver => (BOARD_GIVERS as readonly string[]).includes(as);

/**
 * Which board gives a new quest of this type: chores always belong to EMB (Sò, 2026-12-17: chores are paid out of the
 * EMB fund), any other type keeps the board the poster picked.
 */
export const giverFor = (category: string, picked: BoardGiver): BoardGiver => (category === "chore" ? "emb" : picked);

/**
 * The board wallet that pays a quest: chores from EMB's (any board or the club posted it), a board quest from its board's,
 * nothing for an old personal quest (its reward was held from the poster) or an old club / creative quest (the house pays).
 */
export const payingBoard = (t: { postedAs: string; category: string }): BoardGiver | null =>
  t.postedAs === "self" ? null : t.category === "chore" ? "emb" : isBoardGiver(t.postedAs) ? t.postedAs : null;

/**
 * Who collects a bounty from this bout, if anyone: the target's opponent, when they beat the target ("win")
 * or score at least one ippon on them ("ippon"). The poster of the bounty never collects it.
 * Only a fighter rated below the target collects (Sò, 2026-12-16): pass both Elo ratings going into the bout.
 */
export function bountyCollector(
  b: { target: string; on: string; poster: string | null },
  m: { red: string; white: string; redIppons: number; whiteIppons: number; outcome: "red" | "white" | "draw"; redElo?: number; whiteElo?: number },
): string | null {
  const side = m.red === b.target ? "red" : m.white === b.target ? "white" : null;
  if (!side) return null;
  const opp = side === "red" ? m.white : m.red;
  if (opp === b.poster) return null;
  const oppSide = side === "red" ? "white" : "red";
  const hit = b.on === "ippon" ? (oppSide === "red" ? m.redIppons : m.whiteIppons) > 0 : m.outcome === oppSide;
  if (!hit) return null;
  const targetElo = side === "red" ? m.redElo : m.whiteElo, oppElo = side === "red" ? m.whiteElo : m.redElo;
  if (targetElo != null && oppElo != null && !bountyEligible(oppElo, targetElo)) return null;
  return opp;
}

/** Bounties are for the underdog (Sò, 2026-12-16): only a player with a lower Elo than the target can collect. */
export function bountyEligible(hunterElo: number, targetElo: number): boolean {
  return Math.round(hunterElo) < Math.round(targetElo);
}

/**
 * Quest posting history (Sò, 2026-12-16): where a posted quest stands now, and what it paid out.
 * Status: waiting (for board approval), rejected, open (on the board), expired (taikai day over),
 * done (a personal quest paid and closed itself), withdrawn (personal, taken off by the poster), removed (taken off by the board).
 */
export type PostedStatus = "waiting" | "rejected" | "open" | "expired" | "done" | "withdrawn" | "removed";
export const POSTED_STATUS_LABEL: Record<PostedStatus, string> = {
  waiting: "Waiting for approval", rejected: "Rejected", open: "On the board", expired: "Expired", done: "Completed", withdrawn: "Withdrawn", removed: "Taken off",
};
export interface PostedQuest { category: string; reward: number; active: boolean; approval: string; postedAs: string; escrow: number; eventOn?: string | null }
export interface QuestClaimLite { status: string; memberId: string; units?: number | null; paidUnits?: number | null }
export function postedStatus(t: PostedQuest, claims: QuestClaimLite[], today: string): PostedStatus {
  if (t.approval === "pending") return "waiting";
  if (t.approval === "rejected") return "rejected";
  if (t.active) return taikaiExpired(t, today) ? "expired" : "open";
  if (t.postedAs === "self") return claims.some((c) => c.status === "approved") && t.escrow === 0 ? "done" : "withdrawn";
  return "removed";
}
/** Takers (members who ever took it, abandoned included), confirmed completions, and SHC paid out. */
export function postedTally(t: PostedQuest, claims: QuestClaimLite[]) {
  const ok = claims.filter((c) => c.status === "approved");
  return {
    takers: new Set(claims.map((c) => c.memberId)).size,
    done: ok.length,
    working: claims.filter((c) => holdsSlot(c.status)).length,
    paid: ok.reduce((a, c) => a + claimPay(t, c), 0),
  };
}
