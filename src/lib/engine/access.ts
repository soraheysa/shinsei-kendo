/** Board rules (Sò, 2026-12-03). Mirrors the database trigger check_board_rules. */
export type BoardKey = "emb" | "boa" | "bot";
export type Position = "head" | "deputy" | "member" | "cfo";
export interface Seat { board: BoardKey; position: Position }

export function validateAccess(level: string, seats: Seat[]): string | null {
  const boards = seats.map((s) => s.board);
  if (new Set(boards).size !== boards.length) return "A person can hold one seat per board.";
  if ((level === "admin" || level === "board") && seats.length === 0) return "Admins and board members must belong to at least one board.";
  if ((level === "shiaisha" || level === "non_shiaisha") && seats.length > 0) return "Shiaisha and non-shiaisha can't sit on a board. Choose Board of Management or Admin.";
  if (boards.includes("emb") && seats.length > 1) return "EMB members can't join another board.";
  if (seats.some((s) => s.position === "cfo" && s.board !== "emb")) return "CFO is an EMB seat only.";
  const bot = seats.find((s) => s.board === "bot"), boa = seats.find((s) => s.board === "boa");
  if (bot && boa && (bot.position !== "member" || boa.position !== "member"))
    return "A BoT member can't be Head or Deputy of BoA, and a BoA member can't be Head or Deputy of BoT.";
  return null;
}

/** Grades from 9 kyu up to 8 dan; 2 kyu and above need a certificate. */
export const GRADES = [...Array.from({ length: 9 }, (_, i) => `${9 - i}kyu`), ...Array.from({ length: 8 }, (_, i) => `${i + 1}dan`)];
export const gradeLabel = (g: string | null | undefined) => (!g ? "—" : g.endsWith("kyu") ? `${g.replace("kyu", "")} kyu` : g === "1dan" ? "Shodan" : `${g.replace("dan", "")} dan`);
export const needsCertificate = (g: string | null | undefined) => !!g && (g.endsWith("dan") || g === "2kyu" || g === "1kyu");

/** Grades a member may claim themselves, with a certificate: 2 kyu and above.
 *  9 kyu to 3 kyu are only assigned by BoT and above after an exam (Sò, 2026-12-03). */
export const CLAIMABLE_GRADES = GRADES.filter((g) => needsCertificate(g));
export const isClaimable = (g: string | null | undefined) => !!g && CLAIMABLE_GRADES.includes(g);
/** The dan number stored alongside the grade (0 for kyu or none). */
export const danOf = (g: string | null | undefined) => (g?.endsWith("dan") ? Number(g.replace("dan", "")) : 0);

/** Checks a self-filed grade claim. Returns an error message, or null when it's complete. */
export function validateClaim(c: { grade: string; issuedOn: string; issuedPlace: string; hasFile: boolean }): string | null {
  if (!isClaimable(c.grade)) return "Only 2 kyu and above can be claimed with a certificate. Lower kyu are given by the Board of Training after an exam.";
  if (!c.hasFile) return "Add a photo or PDF of your certificate.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.issuedOn)) return "Add the date the certificate was issued.";
  if (c.issuedOn > new Date().toISOString().slice(0, 10)) return "The issue date can't be in the future.";
  if (!c.issuedPlace.trim()) return "Add where the certificate was issued, e.g. VKF, Ho Chi Minh City.";
  return null;
}
