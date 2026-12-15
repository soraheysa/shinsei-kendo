/**
 * Exam grading sheets (Sò, 2026-12-15; SQL 33). Examiners (verified 3 dan and above, picked by BoT per exam)
 * score each candidate 1 to 10 on every item of the sheet for their test, plus a free comment. The page averages
 * the examiners and suggests a result; BoT still picks the final result, and the Head of BoT approves it as before.
 *
 * Sheets: the bogu & 9-3 kyu test, and 2 kyu (the club can host it). 1 kyu and above the club can't host, so
 * those exams have no sheet here and need an outside venue on the event.
 */
import { GRADES } from "./access";

export interface Criterion { key: string; label: string; /** Assessed throughout the test rather than as one exercise. */ throughout?: boolean; group?: string }
export type SheetKey = "kyu" | "2kyu";

const THROUGHOUT: Criterion[] = [
  { key: "reigi", label: "Reigi & chakuso", throughout: true },
  { key: "kamae", label: "Kamae", throughout: true },
  { key: "ashisabaki", label: "Ashisabaki", throughout: true },
  { key: "zanshin", label: "Zanshin", throughout: true },
];
export const DEFAULT_SHEETS: Record<SheetKey, Criterion[]> = {
  kyu: [
    ...THROUGHOUT,
    { key: "kirikaeshi", label: "Kirikaeshi" },
    { key: "oki_men", label: "Oki Men-uchi", group: "Waza" },
    { key: "chisai_men", label: "Chisai Men", group: "Waza" },
    { key: "oki_kote", label: "Oki Kote", group: "Waza" },
    { key: "chisai_kote", label: "Chisai Kote", group: "Waza" },
    { key: "dou", label: "Dou", group: "Waza" },
  ],
  // 2 kyu: Jigeiko and Kendo Kihon Waza Keiko Ho come in, the Waza items go (Sò, 2026-12-15).
  "2kyu": [
    ...THROUGHOUT,
    { key: "kirikaeshi", label: "Kirikaeshi" },
    { key: "kihon", label: "Kendo Kihon Waza Keiko Ho" },
    { key: "jigeiko", label: "Jigeiko" },
  ],
};
export const SHEET_LABEL: Record<SheetKey, string> = { kyu: "Bogu & 9–3 kyu", "2kyu": "2 kyu" };

export const SCORE_MIN = 1, SCORE_MAX = 10;

/** Score → suggestion. Placeholders until Sò sets them (Admin › Event types › Grading). */
export interface GradingRules {
  sheets: Record<SheetKey, Criterion[]>;
  /** Examiners must hold at least this verified grade. */
  examinerFrom: string;
  /** Bogu & kyu test: average at or above this suggests bogu. */
  boguFrom: number;
  /** Bogu & kyu test: lowest average for each kyu, best first. Below the last band: no kyu. */
  kyuBands: { grade: string; min: number }[];
  /** 2 kyu: average at or above this suggests pass. */
  passFrom: Record<string, number>;
}
export const DEFAULT_GRADING: GradingRules = {
  sheets: DEFAULT_SHEETS,
  examinerFrom: "3dan",
  boguFrom: 7,
  kyuBands: [
    { grade: "3kyu", min: 8.5 }, { grade: "4kyu", min: 7.5 }, { grade: "5kyu", min: 6.5 }, { grade: "6kyu", min: 5.5 },
    { grade: "7kyu", min: 4.5 }, { grade: "8kyu", min: 3.5 }, { grade: "9kyu", min: 2.5 },
  ],
  passFrom: { "2kyu": 6 },
};
export function gradingRules(raw?: Partial<GradingRules> | null): GradingRules {
  return {
    sheets: { kyu: raw?.sheets?.kyu?.length ? raw.sheets.kyu : DEFAULT_SHEETS.kyu, "2kyu": raw?.sheets?.["2kyu"]?.length ? raw.sheets["2kyu"] : DEFAULT_SHEETS["2kyu"] },
    examinerFrom: raw?.examinerFrom ?? DEFAULT_GRADING.examinerFrom,
    boguFrom: raw?.boguFrom ?? DEFAULT_GRADING.boguFrom,
    kyuBands: raw?.kyuBands?.length ? [...raw.kyuBands].sort((a, b) => b.min - a.min) : DEFAULT_GRADING.kyuBands,
    passFrom: { ...DEFAULT_GRADING.passFrom, ...(raw?.passFrom ?? {}) },
  };
}

/** Which sheet an exam target uses; null = no sheet (1 kyu and up are graded outside the club). */
export function sheetFor(target: string | null | undefined): SheetKey | null {
  if (!target) return null;
  if (target === "kyu" || target === "bogu") return "kyu";
  if (target === "2kyu") return "2kyu";
  if (target.endsWith("kyu") && Number(target.replace("kyu", "")) >= 3) return "kyu";
  return null;
}
/** Grades the club can't host (1 kyu and up): such an exam needs an outside venue. */
export const needsVenue = (grades: string[]) => grades.some((g) => GRADES.indexOf(g) >= GRADES.indexOf("1kyu"));

export const canExamine = (grade: string | null | undefined, verified: boolean, from = DEFAULT_GRADING.examinerFrom) =>
  !!grade && verified && GRADES.indexOf(grade) >= GRADES.indexOf(from);

export interface ScoreSheet { examiner: string; scores: Record<string, number>; comment: string | null; updatedAt: string }

/** Clean one examiner's scores against a sheet: every item must be a whole number 1–10. */
export function cleanScores(sheet: Criterion[], raw: Record<string, unknown>): { scores: Record<string, number> } | { error: string } {
  const scores: Record<string, number> = {};
  for (const c of sheet) {
    const v = Number(raw[c.key]);
    if (!Number.isInteger(v) || v < SCORE_MIN || v > SCORE_MAX) return { error: `Score ${c.label} from ${SCORE_MIN} to ${SCORE_MAX}.` };
    scores[c.key] = v;
  }
  return { scores };
}

export interface Tally { examiners: number; byItem: Record<string, number>; average: number | null }
const round1 = (n: number) => Math.round(n * 10) / 10;
/** Average each item over the examiners who scored it, then the overall average of the item averages. */
export function tally(sheet: Criterion[], sheets: ScoreSheet[]): Tally {
  const byItem: Record<string, number> = {};
  for (const c of sheet) {
    const vals = sheets.map((s) => s.scores[c.key]).filter((v): v is number => typeof v === "number");
    if (vals.length) byItem[c.key] = round1(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const items = Object.values(byItem);
  return { examiners: sheets.length, byItem, average: items.length ? round1(items.reduce((a, b) => a + b, 0) / items.length) : null };
}

export type Suggestion = { kind: "kyu"; bogu: boolean; grade: string | null } | { kind: "pass"; pass: boolean };
export function suggest(r: GradingRules, target: string, average: number | null): Suggestion | null {
  const sheet = sheetFor(target);
  if (!sheet || average === null) return null;
  if (target === "kyu") {
    const band = r.kyuBands.find((b) => average >= b.min);
    return { kind: "kyu", bogu: average >= r.boguFrom, grade: band?.grade ?? null };
  }
  return { kind: "pass", pass: average >= (r.passFrom[target] ?? r.passFrom["2kyu"] ?? 6) };
}

/** Parse the sheet editor: one item per line, "*" in front = assessed throughout, "Group: Item" groups it. */
export function parseSheet(text: string, prev: Criterion[] = []): Criterion[] | string {
  const out: Criterion[] = [];
  for (const raw of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const throughout = raw.startsWith("*");
    const body = raw.replace(/^\*\s*/, "");
    const m = body.match(/^([^:]{1,30}):\s*(.+)$/);
    const label = (m ? m[2] : body).slice(0, 60);
    // Keep the old key when the label is unchanged, so scores already given still line up.
    const key = prev.find((c) => c.label.toLowerCase() === label.toLowerCase())?.key ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!key) return `“${raw}” needs letters or numbers.`;
    if (out.some((c) => c.key === key)) return `“${label}” is listed twice.`;
    out.push({ key, label, ...(throughout ? { throughout } : {}), ...(m ? { group: m[1].trim() } : {}) });
  }
  if (!out.length) return "A sheet needs at least one item.";
  if (out.length > 20) return "Keep a sheet to 20 items.";
  return out;
}
export const sheetText = (sheet: Criterion[]) => sheet.map((c) => `${c.throughout ? "* " : ""}${c.group ? `${c.group}: ` : ""}${c.label}`).join("\n");
