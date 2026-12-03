import type { MatchRecord } from "./types";

/** Roster from the sheet's Tier Ranking tab (season start values) and Set up tab. */
export const LEGACY_ROSTER = [
  { name: "Sò", startScore: 200, startShc: 100, dan: 3, since: "2015-06" },
  { name: "Dũng", startScore: 150, startShc: 100, dan: 2, since: "2017-09" },
  { name: "Thông", startScore: 150, startShc: 100, dan: 2, since: "2022-03" },
  { name: "Khoa (nitou)", startScore: 110, startShc: 100, dan: 2, since: "2019-03" },
  { name: "Bảo", startScore: 75, startShc: 100, dan: 1, since: "2017-09" },
  { name: "Khoa (itto)", startScore: 70, startShc: 100, dan: 2, since: "2019-03" },
  { name: "An", startScore: 61, startShc: 100, dan: 1, since: "2024-11" },
  { name: "Kevin", startScore: 25, startShc: 100, dan: 0, since: "2024-07" },
  { name: "Châu", startScore: 25, startShc: 100, dan: 0, since: "2021-11" },
  { name: "Trung", startScore: 10, startShc: 100, dan: 0, since: "2024-11" },
  { name: "Mizuki", startScore: 5, startShc: 100, dan: 0, since: "2025-07" },
  { name: "Phanh", startScore: 5, startShc: 100, dan: 1, since: "2022-11" },
  { name: "Thư", startScore: 0, startShc: 100, dan: 0, since: "2022-11" },
  { name: "Hiếu", startScore: 0, startShc: 100, dan: 0, since: "2024-03" },
  { name: "Duy", startScore: 10, startShc: 100, dan: 1, since: "2022-11" },
] as const;

export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Parse the pipe-separated export in data/legacy-shiai-2026.psv. */
export function parseLegacyPsv(text: string, year = 2026): MatchRecord[] {
  const out: MatchRecord[] = [];
  let seq = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [date, bet, rt, red, rm, wm, white, wt, dur] = line.split("|");
    const [dd, mm] = date.trim().split("/");
    const encho = /E$/i.test(dur ?? "");
    const d = (dur ?? "").replace(/E$/i, "").trim();
    out.push({
      id: `legacy-${String(++seq).padStart(3, "0")}`,
      playedOn: `${year}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`,
      seq,
      red: slugify(red),
      white: slugify(white),
      redMarks: rm ? rm.split(" ").filter(Boolean) : [],
      whiteMarks: wm ? wm.split(" ").filter(Boolean) : [],
      durationSec: d ? Number(d) : null,
      encho,
      bet: bet ? Number(bet) : 0,
      legacyRedTier: rt ? Number(rt) : null,
      legacyWhiteTier: wt ? Number(wt) : null,
    });
  }
  return out;
}
