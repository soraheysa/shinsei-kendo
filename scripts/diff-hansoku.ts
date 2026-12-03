import { readFileSync } from "node:fs";
import { parseLegacyPsv } from "../src/lib/engine/legacyImport";
import { countIppons, legacyCountIppons, decideOutcome } from "../src/lib/engine/ippon";
for (const m of parseLegacyPsv(readFileSync("data/legacy-shiai-2026.psv", "utf8"))) {
  const a = [legacyCountIppons(m.redMarks, "red"), legacyCountIppons(m.whiteMarks, "white")];
  const b = [countIppons(m.redMarks), countIppons(m.whiteMarks)];
  if (a[0] !== b[0] || a[1] !== b[1]) console.log(m.id, m.playedOn, m.red, m.redMarks.join(" "), "vs", m.whiteMarks.join(" "), m.white, "| sheet", a.join("-"), decideOutcome(a[0], a[1]), "→ now", b.join("-"), decideOutcome(b[0], b[1]));
}
