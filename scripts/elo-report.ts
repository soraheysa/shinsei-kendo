import { readFileSync } from "node:fs";
import { parseLegacyPsv, LEGACY_ROSTER, slugify } from "../src/lib/engine/legacyImport";
import { replay } from "../src/lib/engine/replay";
import { SHINSEI_RULES, seedRatingFromLegacy } from "../src/lib/engine/defaults";

const matches = parseLegacyPsv(readFileSync("data/legacy-shiai-2026.psv", "utf8"));
const mode = process.argv[2] ?? "flat";
const seeds = LEGACY_ROSTER.map((r) => ({
  id: slugify(r.name), name: r.name, startShc: r.startShc,
  startRating: mode === "seeded" ? seedRatingFromLegacy(r.startScore) : undefined,
}));
const t = replay(seeds, matches, SHINSEI_RULES);
const rows = [...t.values()].sort((a, b) => b.rating - a.rating);
console.log(`mode=${mode}`);
for (const s of rows) console.log([s.name.padEnd(13), s.rating.toFixed(0).padStart(5), s.tier.name.padEnd(10), `${s.wins}-${s.draws}-${s.losses}`.padEnd(8), `SHC ${s.shcFromMatches >= 0 ? "+" : ""}${s.shcFromMatches}`].join(" "));
