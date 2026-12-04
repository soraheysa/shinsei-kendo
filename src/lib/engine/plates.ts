/**
 * Guild plates (Sò, 2026-12-04). Each member's plate material follows their grade;
 * a board seat adds a border in that board's colour, more ornate for higher ranks.
 */
export type Material = "wood" | "ceramic" | "bronze" | "silver" | "gold" | "platinum" | "celestial";

export const MATERIALS: Record<Material, { label: string; grades: string }> = {
  wood: { label: "Wood", grades: "3 kyu and below" },
  ceramic: { label: "Ceramic", grades: "2 kyu and 1 kyu" },
  bronze: { label: "Bronze", grades: "Shodan" },
  silver: { label: "Silver", grades: "2 dan" },
  gold: { label: "Gold", grades: "3 dan" },
  platinum: { label: "Platinum", grades: "4 dan" },
  celestial: { label: "Celestial", grades: "5 dan and above" },
};

export function materialFor(grade: string | null | undefined, dan?: number | null): Material {
  const g = grade ?? (dan ? `${dan}dan` : null);
  if (!g) return "wood";
  if (g.endsWith("kyu")) return Number(g.replace("kyu", "")) <= 2 ? "ceramic" : "wood";
  const n = Number(g.replace("dan", ""));
  return n >= 5 ? "celestial" : n === 4 ? "platinum" : n === 3 ? "gold" : n === 2 ? "silver" : "bronze";
}

export type BoardKey = "emb" | "boa" | "bot";
export const BOARD_FRAME: Record<BoardKey, { label: string; color: string }> = {
  emb: { label: "EMB", color: "#c8102e" },
  bot: { label: "BoT", color: "#1f7a4d" },
  boa: { label: "BoA", color: "#2f4fb3" },
};
const POS_RANK: Record<string, number> = { head: 3, deputy: 2, cfo: 2, member: 1 };
const POS_LABEL: Record<string, string> = { head: "Head", deputy: "Deputy", cfo: "CFO", member: "Member" };

export interface Frame { board: BoardKey; position: string; rank: 1 | 2 | 3; label: string; color: string }

/** The border for the board where the member holds their highest seat (ties: BoT, then BoA, then EMB). */
export function frameFor(seats: { board: string; position: string }[]): Frame | null {
  const order = ["bot", "boa", "emb"];
  const best = [...seats].filter((s) => s.board in BOARD_FRAME)
    .sort((a, b) => (POS_RANK[b.position] ?? 0) - (POS_RANK[a.position] ?? 0) || order.indexOf(a.board) - order.indexOf(b.board))[0];
  if (!best) return null;
  const f = BOARD_FRAME[best.board as BoardKey];
  return { board: best.board as BoardKey, position: best.position, rank: (POS_RANK[best.position] ?? 1) as 1 | 2 | 3, label: `${POS_LABEL[best.position] ?? best.position} · ${f.label}`, color: f.color };
}

export const ZODIAC: { key: string; name: string; symbol: string; from: string }[] = [
  { key: "capricorn", name: "Capricorn", symbol: "♑", from: "1222" },
  { key: "aquarius", name: "Aquarius", symbol: "♒", from: "0120" },
  { key: "pisces", name: "Pisces", symbol: "♓", from: "0219" },
  { key: "aries", name: "Aries", symbol: "♈", from: "0321" },
  { key: "taurus", name: "Taurus", symbol: "♉", from: "0420" },
  { key: "gemini", name: "Gemini", symbol: "♊", from: "0521" },
  { key: "cancer", name: "Cancer", symbol: "♋", from: "0621" },
  { key: "leo", name: "Leo", symbol: "♌", from: "0723" },
  { key: "virgo", name: "Virgo", symbol: "♍", from: "0823" },
  { key: "libra", name: "Libra", symbol: "♎", from: "0923" },
  { key: "scorpio", name: "Scorpio", symbol: "♏", from: "1023" },
  { key: "sagittarius", name: "Sagittarius", symbol: "♐", from: "1122" },
];

/** Western star sign from a YYYY-MM-DD birth date. */
export function zodiacOf(date: string | null | undefined): string | null {
  const m = date?.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return null;
  const md = m[1] + m[2];
  const sorted = ZODIAC.filter((z) => z.key !== "capricorn").sort((a, b) => a.from.localeCompare(b.from));
  let sign = "capricorn";
  for (const z of sorted) if (md >= z.from) sign = z.key;
  return md >= "1222" ? "capricorn" : sign;
}
export const zodiacInfo = (key: string | null | undefined) => ZODIAC.find((z) => z.key === key) ?? null;
