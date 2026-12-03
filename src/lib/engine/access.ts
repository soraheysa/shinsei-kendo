/** Board rules (Sò, 2026-12-03). Mirrors the database trigger check_board_rules. */
export type BoardKey = "emb" | "boa" | "bot";
export type Position = "head" | "deputy" | "member";
export interface Seat { board: BoardKey; position: Position }

export function validateAccess(level: string, seats: Seat[]): string | null {
  const boards = seats.map((s) => s.board);
  if (new Set(boards).size !== boards.length) return "A person can hold one seat per board.";
  if ((level === "admin" || level === "board") && seats.length === 0) return "Admins and board members must belong to at least one board.";
  if ((level === "shiaisha" || level === "non_shiaisha") && seats.length > 0) return "Shiaisha and non-shiaisha can't sit on a board. Choose Board of Management or Admin.";
  if (boards.includes("emb") && seats.length > 1) return "EMB members can't join another board.";
  const bot = seats.find((s) => s.board === "bot"), boa = seats.find((s) => s.board === "boa");
  if (bot && boa && (bot.position !== "member" || boa.position !== "member"))
    return "A BoT member can't be Head or Deputy of BoA, and a BoA member can't be Head or Deputy of BoT.";
  return null;
}

/** Grades from 9 kyu up to 8 dan; 2 kyu and above need a certificate. */
export const GRADES = [...Array.from({ length: 9 }, (_, i) => `${9 - i}kyu`), ...Array.from({ length: 8 }, (_, i) => `${i + 1}dan`)];
export const gradeLabel = (g: string | null | undefined) => (!g ? "—" : g.endsWith("kyu") ? `${g.replace("kyu", "")} kyu` : g === "1dan" ? "Shodan" : `${g.replace("dan", "")} dan`);
export const needsCertificate = (g: string | null | undefined) => !!g && (g.endsWith("dan") || g === "2kyu" || g === "1kyu");
