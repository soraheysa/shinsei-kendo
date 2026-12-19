/**
 * Stamina log (Sò 2026-12-19, SQL 0035). A member, a recorder or BoT logs what was done at one session;
 * a BoT member who was at that training confirms it. "Sustainable" = what a member can do regularly at every
 * practice, scored as the average of the last N confirmed sessions of a test (Sò: average, for simplicity).
 */

/** How a test is entered.
 *  - reps: one count (hayasuburi, kirikaeshi, push-ups).
 *  - sets: number of reps and the duration of each rep in seconds (kakarigeiko, oikomi keiko).
 *  - burst: a continuous set of N strikes (50 / 100 / 200) and the seconds it took (quick men / kote / kote-men).
 *  - run: distance in km and pace in seconds per km. */
export type StaminaKind = "reps" | "sets" | "burst" | "run";

export interface StaminaTest {
  key: string;
  label: string;
  group: "core" | "basic";
  kind: StaminaKind;
  /** burst only: the set sizes offered. */
  setSizes?: number[];
  /** Turned off tests stay in history but are not offered on the form. */
  off?: boolean;
}

export const DEFAULT_STAMINA_TESTS: StaminaTest[] = [
  { key: "hayasuburi", label: "Hayasuburi", group: "core", kind: "reps" },
  { key: "kirikaeshi", label: "Kirikaeshi", group: "core", kind: "reps" },
  { key: "kakarigeiko", label: "Kakarigeiko", group: "core", kind: "sets" },
  { key: "oikomi", label: "Oikomi keiko", group: "core", kind: "sets" },
  { key: "quick_men", label: "Quick men", group: "core", kind: "burst", setSizes: [50, 100, 200] },
  { key: "quick_kote", label: "Quick kote", group: "core", kind: "burst", setSizes: [50, 100, 200] },
  { key: "quick_kotemen", label: "Quick kote-men", group: "core", kind: "burst", setSizes: [50, 100, 200] },
  { key: "pushups", label: "Push-ups", group: "basic", kind: "reps" },
  { key: "running", label: "Running", group: "basic", kind: "run" },
];

/** Old one-off body metrics the stamina log replaces (Sò 2026-12-19). Hidden from Physical stats. */
export const RETIRED_BODY_METRICS = ["pushups_1min", "haya_1min", "run_2400_s"];

export const DEFAULT_STAMINA_WINDOW = 5;

export type StaminaStatus = "pending" | "confirmed" | "rejected";

export interface StaminaLog {
  id: string;
  memberId: string;
  testKey: string;
  sessionOn: string;
  /** reps / sets: count; burst: set size. */
  reps: number | null;
  /** sets: seconds per rep; burst: seconds for the set; run: seconds per km. */
  seconds: number | null;
  /** run only. */
  distanceKm: number | null;
  note: string | null;
  status: StaminaStatus;
  loggedBy: string | null;
  confirmedBy: string | null;
  createdAt: string;
}

/** Checks one entry's numbers for its test kind; returns an error message or null. */
export function validateEntry(test: StaminaTest, e: { reps: number | null; seconds: number | null; distanceKm: number | null }): string | null {
  const pos = (x: number | null) => x != null && Number.isFinite(x) && x > 0;
  switch (test.kind) {
    case "reps": return pos(e.reps) ? null : "Enter the number of reps.";
    case "sets": return pos(e.reps) && pos(e.seconds) ? null : "Enter the number of reps and the seconds of each rep.";
    case "burst":
      if (!pos(e.reps) || !pos(e.seconds)) return "Pick the set size and enter the seconds it took.";
      return test.setSizes?.length && !test.setSizes.includes(e.reps!) ? `Set size must be one of ${test.setSizes.join(", ")}.` : null;
    case "run": return pos(e.distanceKm) && pos(e.seconds) ? null : "Enter the distance and the pace.";
  }
}

export interface StaminaSummary {
  testKey: string;
  /** Confirmed sessions counted (at most the window). */
  sessions: number;
  /** Average over the counted sessions; fields depend on the kind. */
  reps: number | null;
  seconds: number | null;
  distanceKm: number | null;
  /** Comparable score, higher is better: reps; sets = total seconds of work; burst = strikes per minute; run = km. */
  score: number | null;
  /** burst only: averages per set size, largest first. */
  bySet?: { size: number; seconds: number; sessions: number }[];
  lastOn: string | null;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Sustainable level for one member and one test: the average of the last `window` confirmed sessions. */
export function summarize(test: StaminaTest, logs: StaminaLog[], window = DEFAULT_STAMINA_WINDOW): StaminaSummary {
  const ok = logs
    .filter((l) => l.testKey === test.key && l.status === "confirmed")
    .sort((a, b) => (b.sessionOn + b.createdAt).localeCompare(a.sessionOn + a.createdAt));
  const base = { testKey: test.key, lastOn: ok[0]?.sessionOn ?? null };
  if (test.kind === "burst") {
    const sizes = [...new Set(ok.map((l) => l.reps!))].sort((a, b) => b - a);
    const bySet = sizes.map((size) => {
      const rows = ok.filter((l) => l.reps === size).slice(0, window);
      return { size, seconds: avg(rows.map((r) => r.seconds!))!, sessions: rows.length };
    });
    const top = bySet[0];
    return {
      ...base, sessions: Math.min(ok.length, window), reps: top?.size ?? null, seconds: top?.seconds ?? null, distanceKm: null,
      score: top && top.seconds > 0 ? (top.size / top.seconds) * 60 : null, bySet,
    };
  }
  const rows = ok.slice(0, window);
  const reps = avg(rows.map((r) => r.reps ?? 0)), seconds = avg(rows.map((r) => r.seconds ?? 0)), km = avg(rows.map((r) => r.distanceKm ?? 0));
  const score = !rows.length ? null
    : test.kind === "reps" ? reps
    : test.kind === "sets" ? avg(rows.map((r) => (r.reps ?? 0) * (r.seconds ?? 0)))
    : km;
  return {
    ...base, sessions: rows.length,
    reps: test.kind === "run" ? null : reps,
    seconds: test.kind === "reps" ? null : seconds,
    distanceKm: test.kind === "run" ? km : null,
    score,
  };
}

/** "5:30" for 330 seconds. */
export function mmss(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "5:30" or "330" (seconds) → seconds; null when unreadable. */
export function parseMmss(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const m = /^(\d+):([0-5]?\d)$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** One line for an entry or a summary, e.g. "120 reps", "6 × 30 s", "100 in 0:42", "5 km at 6:00/km". */
export function describe(test: StaminaTest, e: { reps: number | null; seconds: number | null; distanceKm: number | null }): string {
  const r = (x: number) => +x.toFixed(1);
  switch (test.kind) {
    case "reps": return e.reps == null ? "–" : `${r(e.reps)} reps`;
    case "sets": return e.reps == null || e.seconds == null ? "–" : `${r(e.reps)} × ${r(e.seconds)} s`;
    case "burst": return e.reps == null || e.seconds == null ? "–" : `${e.reps} in ${mmss(e.seconds)}`;
    case "run": return e.distanceKm == null || e.seconds == null ? "–" : `${r(e.distanceKm)} km at ${mmss(e.seconds)}/km`;
  }
}

/** Vietnam calendar day (YYYY-MM-DD) of a timestamp. */
export const vnDay = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * Who may confirm an entry (Sò: only the BoT available at that training): a BoT+ member, not the member logged,
 * with a practice or special training check-in on the session day. Owner and admin may confirm without one,
 * so an entry is never stuck when nobody checked in.
 */
export function canConfirm(opts: {
  confirmerMemberId: string | null;
  isBotPlus: boolean;
  isOwnerOrAdmin: boolean;
  entryMemberId: string;
  sessionOn: string;
  practiceDays: { memberId: string; on: string }[];
}): boolean {
  const { confirmerMemberId: me, isBotPlus, isOwnerOrAdmin, entryMemberId, sessionOn, practiceDays } = opts;
  if (!isBotPlus || !me || me === entryMemberId) return false;
  if (isOwnerOrAdmin) return true;
  return practiceDays.some((p) => p.memberId === me && p.on === sessionOn);
}
