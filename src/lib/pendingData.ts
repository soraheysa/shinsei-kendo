import { can, isAdmin, isEmb, orderDeciders, type DojoData } from "./data";
import { choreWeekOver, isChore } from "./engine/quests";
import { confirmsQuest } from "./questsData";

/**
 * Decisions that can be taken straight from an inbox notification (Sò, 2026-12-04).
 * A notification about something to decide carries `?ref=<kind>:<id>` in its link; the inbox shows
 * Approve / Deny while the item is still waiting and the viewer may decide it.
 */
export { REF_KINDS, refLink, refOf, type Ref, type RefKind } from "./engine/refs";
import type { Ref } from "./engine/refs";
import { canApprove, isExamApprover, type EventsData } from "./eventsData";

const heads = (d: DojoData, postedAs: string) => d.boards.filter((b) => b.position === "head" && (postedAs === "club" || b.board === postedAs)).map((b) => b.memberId);
const admins = (d: DojoData) => d.members.filter((m) => !m.isBank && (m.role === "owner" || m.role === "admin")).map((m) => m.id);
/** Who approves a proposed board or club quest: that board's Head (any Head for a club quest), the owner or an admin; never the poster. */
export const questApprovers = (d: DojoData, postedAs: string, poster: string | null) => [...new Set([...heads(d, postedAs), ...admins(d)])].filter((id) => id !== poster);

export type Decision =
  | { state: "open"; approve: string; deny: string; blocked?: string }
  | { state: "handled" }
  | { state: "none" };

/** Whether the signed-in viewer can decide this item now. */
export function decisionFor(d: DojoData, ref: Ref | null, ev?: EventsData | null): Decision {
  const me = d.me;
  if (!ref || !me?.memberId || d.mode !== "live") return { state: "none" };
  const none = { state: "none" } as const, handled = { state: "handled" } as const;
  switch (ref.kind) {
    case "grade": {
      if (!can(me, "grade")) return none;
      const c = d.gradeClaims.find((x) => x.id === ref.id);
      if (!c) return none;
      if (c.status !== "pending") return handled;
      if (!c.memberId) return { state: "open", approve: "Verify", deny: "Deny", blocked: "The applicant's registration is confirmed first." };
      return { state: "open", approve: "Verify", deny: "Deny" };
    }
    case "order": {
      const o = d.orders.find((x) => x.id === ref.id);
      if (!o) return none;
      if (o.status !== "pending") return handled;
      return orderDeciders(d, o).includes(me.memberId) ? { state: "open", approve: o.note?.startsWith("bogu_rent:") ? "Confirm" : "Approve", deny: "Deny" } : handled;
    }
    case "reg": {
      if (!isEmb(me)) return none;
      const r = d.registrations.find((x) => x.id === ref.id);
      if (!r) return none;
      if (r.status === "payment_submitted") return { state: "open", approve: "Confirm", deny: "Reject" };
      return r.status === "pending_payment" ? { state: "open", approve: "Confirm", deny: "Reject", blocked: "Waiting for the fee transfer." } : handled;
    }
    case "quest_post": {
      const t = d.tasks.find((x) => x.id === ref.id);
      if (!t) return none;
      if (t.approval !== "pending") return handled;
      return questApprovers(d, t.postedAs, t.posterMember).includes(me.memberId) ? { state: "open", approve: "Approve", deny: "Deny" } : none;
    }
    case "quest_claim": {
      const c = d.taskClaims.find((x) => x.id === ref.id);
      const t = c && d.tasks.find((x) => x.id === c.taskId);
      if (!c || !t) return none;
      if (c.status !== "pending") return handled;
      if (c.memberId === me.memberId || !confirmsQuest(d, t, me)) return none;
      if (isChore(t) && !choreWeekOver(c.createdAt)) return { state: "open", approve: "Confirm", deny: "Deny", blocked: "Confirm a chore after its week ends." };
      return { state: "open", approve: "Confirm", deny: "Deny" };
    }
    case "event": {
      const e = ev?.events.find((x) => x.id === ref.id);
      if (!e) return none;
      if (e.status !== "pending") return handled;
      return canApprove(d, e) ? { state: "open", approve: "Approve", deny: "Deny" } : none;
    }
    case "exam_results": {
      const e = ev?.events.find((x) => x.id === ref.id);
      if (!e) return none;
      if (e.resultsStatus !== "pending") return handled;
      return isExamApprover(d) ? { state: "open", approve: "Approve results", deny: "Send back" } : none;
    }
    case "elo": {
      if (!isAdmin(me) || !can(me, "adjust_elo")) return none;
      const ids = ref.id.split(".");
      return d.pendingAdjustments.some((a) => ids.includes(a.id)) ? { state: "open", approve: "Approve all", deny: "Reject all" } : handled;
    }
  }
}
