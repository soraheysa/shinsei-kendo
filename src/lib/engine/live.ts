/**
 * Live shiai event log → score. The recorder appends events; everything shown
 * (score, clock, hansoku, marks) is derived by replaying them, so undo and
 * audit are trivial and the full log is stored with the match.
 */
import { CIRCLED } from "./ippon";

export type Side = "red" | "white";
export type Strike = "M" | "K" | "D" | "T";

export type LiveEvent =
  | { id: string; kind: "start" | "pause" | "resume" | "end"; wall: number }
  | { id: string; kind: "encho"; wall: number }
  | { id: string; kind: "ippon"; wall: number; at: number; side: Side; target: Strike; technique?: string; note?: string }
  | { id: string; kind: "hansoku"; wall: number; at: number; side: Side; reason: string; note?: string }
  | { id: string; kind: "hansoku_both"; wall: number; at: number; reasonRed: string; reasonWhite: string; note?: string }
  | { id: string; kind: "cancel"; wall: number; at: number; ref: string; reason: string; note?: string }
  | { id: string; kind: "annotate"; wall: number; ref: string; technique?: string; note?: string };

export interface IpponEntry {
  id: string; // event id (auto H uses the triggering hansoku id + ":H")
  side: Side;
  target: Strike | "H";
  at: number; // ms of bout time
  technique?: string;
  note?: string;
  auto: boolean; // awarded from two hansoku
}

export interface HansokuEntry {
  id: string;
  side: Side;
  at: number;
  reason: string;
  note?: string;
  cleared?: "awarded" | "offset"; // turned into an ippon, or offset by a simultaneous pair
}

export interface LiveState {
  status: "idle" | "running" | "paused" | "ended";
  elapsedMs: number; // bout clock at `asOf`
  encho: boolean;
  ippons: IpponEntry[];
  hansoku: HansokuEntry[];
  cancelled: { ref: string; reason: string; at: number; what: string }[];
  score: Record<Side, number>;
  pendingHansoku: Record<Side, number>; // hansoku not yet converted (0 or 1)
  winner: Side | "draw" | null;
}

const other = (s: Side): Side => (s === "red" ? "white" : "red");

/** Replay events. `now` (epoch ms) lets a running clock tick. */
export function reduceLive(events: LiveEvent[], now = Date.now(), ipponToWin = 2): LiveState {
  const st: LiveState = {
    status: "idle", elapsedMs: 0, encho: false, ippons: [], hansoku: [], cancelled: [],
    score: { red: 0, white: 0 }, pendingHansoku: { red: 0, white: 0 }, winner: null,
  };
  const cancelledRefs = new Set(events.filter((e) => e.kind === "cancel").map((e) => (e as { ref: string }).ref));
  let runningSince: number | null = null;

  const tally = () => {
    st.score.red = st.ippons.filter((i) => i.side === "red").length;
    st.score.white = st.ippons.filter((i) => i.side === "white").length;
  };

  for (const e of events) {
    switch (e.kind) {
      case "start":
      case "resume":
        if (st.status !== "running" && st.status !== "ended") { st.status = "running"; runningSince = e.wall; }
        break;
      case "pause":
        if (st.status === "running" && runningSince != null) { st.elapsedMs += e.wall - runningSince; runningSince = null; st.status = "paused"; }
        break;
      case "end":
        if (st.status === "running" && runningSince != null) st.elapsedMs += e.wall - runningSince;
        runningSince = null; st.status = "ended";
        break;
      case "encho":
        st.encho = true;
        break;
      case "ippon":
        if (cancelledRefs.has(e.id)) break;
        st.ippons.push({ id: e.id, side: e.side, target: e.target, at: e.at, technique: e.technique, note: e.note, auto: false });
        break;
      case "hansoku": {
        if (cancelledRefs.has(e.id)) break;
        const h: HansokuEntry = { id: e.id, side: e.side, at: e.at, reason: e.reason, note: e.note };
        st.hansoku.push(h);
        st.pendingHansoku[e.side] += 1;
        if (st.pendingHansoku[e.side] >= 2) {
          // Second hansoku: one ippon to the opponent.
          st.pendingHansoku[e.side] = 0;
          st.hansoku.filter((x) => x.side === e.side && !x.cleared).forEach((x) => (x.cleared = "awarded"));
          if (!cancelledRefs.has(e.id + ":H")) st.ippons.push({ id: e.id + ":H", side: other(e.side), target: "H", at: e.at, auto: true });
        }
        break;
      }
      case "hansoku_both": {
        if (cancelledRefs.has(e.id)) break;
        const r: HansokuEntry = { id: e.id + ":r", side: "red", at: e.at, reason: e.reasonRed, note: e.note };
        const w: HansokuEntry = { id: e.id + ":w", side: "white", at: e.at, reason: e.reasonWhite, note: e.note };
        st.hansoku.push(r, w);
        const redSecond = st.pendingHansoku.red + 1 >= 2;
        const whiteSecond = st.pendingHansoku.white + 1 >= 2;
        if (redSecond && whiteSecond) {
          // Both reach their second hansoku at once: both are noted, then
          // removed, and counting starts fresh. No ippon is awarded.
          st.hansoku.filter((x) => !x.cleared).forEach((x) => (x.cleared = "offset"));
          st.pendingHansoku = { red: 0, white: 0 };
        } else {
          for (const side of ["red", "white"] as const) {
            st.pendingHansoku[side] += 1;
            if (st.pendingHansoku[side] >= 2) {
              st.pendingHansoku[side] = 0;
              st.hansoku.filter((x) => x.side === side && !x.cleared).forEach((x) => (x.cleared = "awarded"));
              st.ippons.push({ id: `${e.id}:${side}:H`, side: other(side), target: "H", at: e.at, auto: true });
            }
          }
        }
        break;
      }
      case "cancel": {
        const orig = events.find((x) => x.id === e.ref || x.id + ":H" === e.ref);
        const side = orig && "side" in orig ? orig.side : undefined;
        const what = !orig ? "entry"
          : orig.kind === "ippon" ? `${side} ${orig.target} ippon`
          : e.ref.endsWith(":H") ? `${side === "red" ? "white" : "red"} H ippon`
          : orig.kind === "hansoku" ? `${side} hansoku` : "entry";
        st.cancelled.push({ ref: e.ref, reason: e.reason, at: e.at, what });
        break;
      }
      case "annotate": {
        const target = st.ippons.find((i) => i.id === e.ref);
        if (target) { if (e.technique !== undefined) target.technique = e.technique; if (e.note !== undefined) target.note = e.note; }
        break;
      }
    }
    tally();
  }
  if (st.status === "running" && runningSince != null) st.elapsedMs += now - runningSince;
  st.ippons.sort((a, b) => a.at - b.at);
  if (st.score.red >= ipponToWin) st.winner = "red";
  else if (st.score.white >= ipponToWin) st.winner = "white";
  else if (st.status === "ended") st.winner = st.score.red > st.score.white ? "red" : st.score.white > st.score.red ? "white" : "draw";
  return st;
}

/** Scoresheet marks: ippon letters in order (first one circled), then ▲ per
 *  hansoku still standing, matching how the club writes the sheet. */
export function marksFromState(st: LiveState): { red: string[]; white: string[] } {
  const out = { red: [] as string[], white: [] as string[] };
  st.ippons.forEach((i, idx) => out[i.side].push(idx === 0 ? CIRCLED[i.target] : i.target));
  for (const h of st.hansoku) if (!h.cleared) out[h.side].push("▲");
  return out;
}

export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
