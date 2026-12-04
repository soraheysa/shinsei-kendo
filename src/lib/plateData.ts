import { frameOf, standings, titleOf, type DojoData } from "./data";
import { gradeLabel } from "./engine/access";
import { materialFor } from "./engine/plates";
import type { PlateData } from "@/components/GuildPlate";

/** Everything a member's guild plate shows. */
export function plateFor(d: DojoData, memberId: string, st = standings(d)): PlateData | null {
  const m = d.members.find((x) => x.id === memberId);
  if (!m || m.isBank) return null;
  const grade = m.grade ?? (m.dan ? `${m.dan}dan` : null);
  return {
    name: m.name, slug: m.slug, pronouns: m.pronouns, avatarUrl: m.avatarUrl, grade: gradeLabel(grade) === "—" ? "Ungraded" : gradeLabel(grade),
    elo: st.get(m.id)?.rating ?? null, zodiac: m.zodiac, material: materialFor(m.grade, m.dan), frame: frameOf(d, m.id), title: titleOf(d, m.id),
  };
}
