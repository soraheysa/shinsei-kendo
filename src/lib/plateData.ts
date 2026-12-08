import { countedGrade, frameOf, standings, titleOf, type DojoData } from "./data";
import { gradeLabel } from "./engine/access";
import { materialFor } from "./engine/plates";
import type { PlateData } from "@/components/GuildPlate";
import { lookOf } from "./skinData";

/** Everything a member's guild plate shows. */
export function plateFor(d: DojoData, memberId: string, st = standings(d)): PlateData | null {
  const m = d.members.find((x) => x.id === memberId);
  if (!m || m.isBank) return null;
  // An unverified grade counts as none (Sò, 2026-12-04): plain material, shown as "Unverified".
  const g = countedGrade(m);
  return {
    name: m.name, slug: m.slug, pronouns: m.pronouns, avatarUrl: m.avatarUrl, grade: g.grade ? gradeLabel(g.grade) : m.grade ? "Unverified" : "Ungraded",
    elo: st.get(m.id)?.rating ?? null, zodiac: m.zodiac, material: materialFor(g.grade, g.dan), frame: frameOf(d, m.id), title: titleOf(d, m.id),
    look: lookOf(d, m.id),
  };
}
