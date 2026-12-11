/**
 * Coach remarks (Sò, 2026-12-11; SQL 31). BoT and above write performance remarks about a member.
 * A remark is general, or tied to one bout, or to one special training session.
 * This is the first piece of the member assessment area; dimension ratings and records slot in beside it.
 */

export type RemarkKind = "general" | "bout" | "training";

export interface Remark {
  id: string;
  memberId: string;
  authorId: string | null;
  /** Profile that wrote it (for "my own remark" checks). */
  createdBy: string | null;
  matchId: string | null;
  sessionId: string | null;
  body: string;
  visibleToMember: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export const REMARK_MAX = 4000;

export const remarkKind = (r: Pick<Remark, "matchId" | "sessionId">): RemarkKind =>
  r.matchId ? "bout" : r.sessionId ? "training" : "general";

/** Parse the form's "link" value: "general", "bout:<id>" or "training:<id>". */
export function parseRemarkLink(v: string): { matchId: string | null; sessionId: string | null } | null {
  const s = v.trim();
  if (!s || s === "general") return { matchId: null, sessionId: null };
  const [kind, id] = [s.slice(0, s.indexOf(":")), s.slice(s.indexOf(":") + 1)];
  if (!id || s.indexOf(":") < 0) return null;
  if (kind === "bout") return { matchId: id, sessionId: null };
  if (kind === "training") return { matchId: null, sessionId: id };
  return null;
}

/** Trimmed body, or an error message. */
export function remarkProblem(body: string): string | null {
  const t = body.trim();
  if (!t) return "Write the remark first.";
  if (t.length > REMARK_MAX) return `Keep a remark under ${REMARK_MAX} characters.`;
  return null;
}

/** Viewer of a member's remarks. `botPlus` = owner, admin or a BoT seat. */
export interface RemarkViewer { memberId: string | null; profileId: string | null; botPlus: boolean; admin: boolean }

/** Who may read: BoT and above, or the member when the remark is not "BoT only". */
export const canReadRemark = (r: Pick<Remark, "memberId" | "visibleToMember">, v: RemarkViewer) =>
  v.botPlus || (v.memberId != null && v.memberId === r.memberId && r.visibleToMember);

/** Who may edit or delete: the author while BoT and above, or owner and admin. */
export const canEditRemark = (r: Pick<Remark, "createdBy">, v: RemarkViewer) =>
  v.botPlus && (v.admin || (v.profileId != null && r.createdBy === v.profileId));

/** Newest first. */
export const sortRemarks = <T extends { createdAt: string }>(rs: T[]) => [...rs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
