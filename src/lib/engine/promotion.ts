/**
 * Congratulation bonus for a promotion (Sò, 2026-12-16): paid from the Central Bank when a member
 * gets bogu, or is promoted to 2 kyu, 1 kyu or a dan grade. Amounts live in rules.shc.promotionBonus.
 */
import { GRADES, danOf, gradeLabel } from "./access";

/** Key "bogu" or a grade ("2kyu", "1dan" ...). 6 dan and above all use the "6dan" amount unless set on their own. */
export type PromotionTable = Record<string, number>;

export const DEFAULT_PROMOTION_BONUS: PromotionTable = {
  bogu: 20, "2kyu": 20, "1kyu": 20, "1dan": 20, "2dan": 25, "3dan": 35, "4dan": 50, "5dan": 70, "6dan": 100,
};

/** SHC for reaching `key` (0 when that step has no bonus, e.g. 3 kyu). */
export function promotionBonus(table: PromotionTable | undefined, key: string): number {
  const t = table ?? DEFAULT_PROMOTION_BONUS;
  const v = t[key] ?? (danOf(key) >= 6 ? t["6dan"] : undefined);
  return Math.max(0, Math.round(Number(v) || 0));
}

/** A real promotion: the member already held a grade and the new one is higher.
 *  First grades (sign-up entry, old members recorded for the first time) and re-verifying the same grade don't count. */
export function isPromotion(before: string | null | undefined, after: string | null | undefined): boolean {
  if (!before || !after) return false;
  const a = GRADES.indexOf(before), b = GRADES.indexOf(after);
  return a >= 0 && b > a;
}

export const promotionLabel = (key: string) => (key === "bogu" ? "bogu" : gradeLabel(key));
/** Ledger memo; also the guard that pays each step once per member. */
export const promotionMemo = (key: string) => `Congratulations bonus · ${promotionLabel(key)}`;
