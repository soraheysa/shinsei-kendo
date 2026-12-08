import { GRADES } from "./access";

/**
 * Entry rules for new members, by verified grade (Sò, 2026-12-08). Ratings are absolute
 * (no 1200 baseline): a new member's Elo starts at the value for their grade.
 */
export interface EntryParams {
  /** Lowest grade that is automatically bogu. */
  boguFrom: string;
  /** Lowest grade that can be shiaisha (L4: challenge + Ranked). */
  shiaishaFrom: string;
  /** Entry Elo by grade; a grade above the highest listed one takes the highest value (5 dan+). */
  ratings: Record<string, number>;
}

export const DEFAULT_ENTRY: EntryParams = {
  boguFrom: "4kyu",
  shiaishaFrom: "3kyu",
  ratings: { "3kyu": 100, "2kyu": 200, "1kyu": 400, "1dan": 700, "2dan": 1000, "3dan": 1400, "4dan": 1700, "5dan": 2000 },
};

/** Start rating stored for a new member who has no entry Elo yet (no grade, or below the lowest listed one). */
export const NO_ENTRY_RATING = 0;

/** Position of a grade from 9 kyu (0) to 8 dan (16); -1 for none or unknown. */
export const gradeRank = (g: string | null | undefined) => (g ? GRADES.indexOf(g) : -1);
export const atLeast = (g: string | null | undefined, min: string) => gradeRank(g) >= 0 && gradeRank(g) >= gradeRank(min);

/** Entry Elo for a grade, or null when the grade has none (below the lowest listed grade). */
export function entryRating(grade: string | null | undefined, p: EntryParams = DEFAULT_ENTRY): number | null {
  const r = gradeRank(grade);
  if (r < 0) return null;
  let best: { rank: number; value: number } | null = null;
  for (const [g, v] of Object.entries(p.ratings)) {
    const gr = gradeRank(g);
    if (gr >= 0 && gr <= r && (!best || gr > best.rank)) best = { rank: gr, value: v };
  }
  return best?.value ?? null;
}

/** What a new member's verified grade gives them. */
export function entryFor(grade: string | null | undefined, p: EntryParams = DEFAULT_ENTRY) {
  return { bogu: atLeast(grade, p.boguFrom), shiaisha: atLeast(grade, p.shiaishaFrom), rating: entryRating(grade, p) };
}

/** Grades a new member may declare at sign-up (the bogu grades and up). */
export const declarableGrades = (p: EntryParams = DEFAULT_ENTRY) => GRADES.filter((g) => atLeast(g, p.boguFrom));
