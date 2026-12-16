import { standings, type DojoData } from "./data";
import { achievementsFor } from "./achievementsData";
import { MEDALS } from "./engine/achievements";
import { semesterRecap, type Recap } from "./engine/recap";
import { clubToday, currentSemester, sortSemesters, type Semester } from "./engine/semester";

/** Semesters a recap can be shown for: started already, newest first. */
export function recapSemesters(d: DojoData, today = clubToday()): Semester[] {
  return sortSemesters(d.rules.semesters ?? []).filter((s) => s.startsOn <= today).reverse();
}

/** Default: the current semester, else the last one that ended. */
export function defaultRecapSemester(d: DojoData, today = clubToday()): Semester | null {
  return currentSemester(d.rules.semesters ?? [], today) ?? recapSemesters(d, today)[0] ?? null;
}

export function recapFor(d: DojoData, memberId: string, sem: Semester): Recap | null {
  const st = standings(d).get(memberId);
  const m = d.members.find((x) => x.id === memberId);
  if (!m) return null;
  const names = new Map(d.members.map((x) => [x.id, x.name]));
  const day = (iso: string) => clubToday(new Date(iso));
  const medals = st ? achievementsFor(d, st).flatMap((a) => a.dates.map((on, i) => (on ? { name: a.def.name, medal: MEDALS[i] as string, on } : null)).filter((x): x is { name: string; medal: string; on: string } => x !== null)) : [];
  return semesterRecap({
    from: sem.startsOn, to: sem.endsOn,
    history: st?.history ?? [],
    ledger: d.ledger.filter((l) => l.to === memberId || l.from === memberId).map((l) => ({ on: day(l.createdAt), amount: l.amount, dir: l.to === memberId ? "in" as const : "out" as const })),
    checkIns: [
      ...(d.practiceCheckIns ?? []).filter((c) => c.memberId === memberId).map((c) => c.on),
      ...(d.trainingCheckIns ?? []).filter((c) => c.memberId === memberId).map((c) => day(c.at)),
      ...(d.eventCheckIns ?? []).filter((c) => c.memberId === memberId).map((c) => day(c.at)),
    ],
    medals,
    // Rating before their first ever bout (their entry rating), or today's if they never fought.
    startRating: [...(st?.history ?? [])].sort((a, b) => a.playedOn.localeCompare(b.playedOn))[0]?.ratingBefore ?? st?.rating ?? m.startRating ?? d.rules.elo.defaultRating,
    names,
  });
}
