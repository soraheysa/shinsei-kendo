/**
 * Live shiai event log → score. The recorder appends events; everything shown
 * (score, clock, hansoku, marks) is derived by replaying them, so undo and
 * audit are trivial and the full log is stored with the match.
 */
import { CIRCLED } from "./ippon";
import { BASE_RULES, type BoutRules } from "./modifiers";

export type Side = "red" | "white";
export type Strike = "M" | "K" | "D" | "T";
/** Kamae held during a bout (Sò 2026-12-19). Itto switches within chūdan / jōdan / katate jōdan, nitō within sei / gyaku. */
export type Kamae = "chudan" | "jodan" | "katate_jodan" | "sei_nito" | "gyaku_nito";
/** Extra detail on an ippon: dō side, one or two hands (striker in jōdan), and the hidari / migi side struck
 *  (opponent in jōdan or nitō). Shown as plain M/K/D/T on the recorder; kept for player stats. */
export interface IpponDetail { dou?: "sei" | "gyaku"; grip?: "morote" | "katate"; hand?: "hidari" | "migi" }
/** Body measures saved with a bout when it is committed, so later profile edits don't change history. */
export interface Physique { heightCm?: number; weightKg?: number; reachCm?: number; leftHanded?: boolean; age?: number }

export type LiveEvent =
  | { id: string; kind: "start" | "pause" | "resume" | "end"; wall: number }
  | { id: string; kind: "encho"; wall: number }
  | ({ id: string; kind: "ippon"; wall: number; at: number; side: Side; target: Strike; technique?: string; note?: string } & IpponDetail)
  | { id: string; kind: "hansoku"; wall: number; at: number; side: Side; reason: string; note?: string }
  | { id: string; kind: "hansoku_both"; wall: number; at: number; reasonRed: string; reasonWhite: string; note?: string }
  | { id: string; kind: "cancel"; wall: number; at: number; ref: string; reason: string; note?: string }
  | ({ id: string; kind: "annotate"; wall: number; ref: string; technique?: string; note?: string; clearDetail?: boolean } & IpponDetail)
  /** Kamae taken by one side from bout time `at` (0 = at Hajime). A later event with the same `at` corrects an earlier one. */
  | { id: string; kind: "kamae"; wall: number; at: number; side: Side; kamae: Kamae }
  /** A strike that did not score (optional, for success rates). */
  | { id: string; kind: "attempt"; wall: number; at: number; side: Side; target: Strike; technique?: string }
  /** Added by the server at commit. */
  | { id: string; kind: "physique"; wall: number; red: Physique; white: Physique }
  /** BoT and above confirmed the waza, timing and kamae tags (Sò 2026-12-19). */
  | { id: string; kind: "tags_confirmed"; wall: number; by: string };

export interface IpponEntry {
  id: string; // event id (auto H uses the triggering hansoku id + ":H")
  side: Side;
  target: Strike | "H";
  at: number; // ms of bout time
  technique?: string;
  note?: string;
  auto: boolean; // awarded from two hansoku
  detail?: IpponDetail;
  /** Kamae of the scorer and of the opponent when the ippon was scored. */
  kamae?: Kamae;
  oppKamae?: Kamae;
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
  /** Points on the board: head start + ippon × ippon value. */
  score: Record<Side, number>;
  /** Scoring rules per side after buffs/nerfs. */
  rules: BoutRules;
  pendingHansoku: Record<Side, number>; // hansoku not yet converted (0 or 1)
  winner: Side | "draw" | null;
  /** Kamae now (null = not recorded). */
  kamae: Record<Side, Kamae | null>;
  /** Every kamae period, in bout order. */
  kamaeLog: { side: Side; at: number; kamae: Kamae }[];
  attempts: { id: string; side: Side; at: number; target: Strike; technique?: string; kamae?: Kamae; oppKamae?: Kamae }[];
  physique: Record<Side, Physique> | null;
  tagsConfirmedBy: string | null;
}

const other = (s: Side): Side => (s === "red" ? "white" : "red");

const STRIKE_NAME: Record<Strike, string> = { M: "Men", K: "Kote", D: "Dō", T: "Tsuki" };

/**
 * Replay events. `now` (epoch ms) lets a running clock tick. The third argument
 * is either the plain ippon target (sanbon = 2) or per-side rules from buffs/nerfs.
 */
export function reduceLive(events: LiveEvent[], now = Date.now(), rulesOrTarget: number | BoutRules = 2): LiveState {
  const rules: BoutRules = typeof rulesOrTarget === "number"
    ? { red: { ...BASE_RULES, ipponToWin: rulesOrTarget }, white: { ...BASE_RULES, ipponToWin: rulesOrTarget } }
    : rulesOrTarget;
  const st: LiveState = {
    status: "idle", elapsedMs: 0, encho: false, ippons: [], hansoku: [], cancelled: [],
    score: { red: rules.red.headStart, white: rules.white.headStart }, rules, pendingHansoku: { red: 0, white: 0 }, winner: null,
    kamae: { red: null, white: null }, kamaeLog: [], attempts: [], physique: null, tagsConfirmedBy: null,
  };
  // Kamae at a bout time: the last kamae event at or before it (by time, then log order, so corrections win).
  const kamaeEvents = events.flatMap((e, i) => (e.kind === "kamae" ? [{ ...e, i }] : [])).sort((a, b) => a.at - b.at || a.i - b.i);
  const kamaeAt = (side: Side, t: number): Kamae | undefined => {
    let k: Kamae | undefined;
    for (const e of kamaeEvents) if (e.side === side && e.at <= t) k = e.kamae;
    return k ?? kamaeEvents.find((e) => e.side === side)?.kamae;
  };
  const detailOf = (e: IpponDetail): IpponDetail | undefined => {
    const d: IpponDetail = {};
    if (e.dou) d.dou = e.dou;
    if (e.grip) d.grip = e.grip;
    if (e.hand) d.hand = e.hand;
    return Object.keys(d).length ? d : undefined;
  };
  const toriLeft: Record<Side, number> = { red: rules.red.toriketsu, white: rules.white.toriketsu };
  const cancelledRefs = new Set(events.filter((e) => e.kind === "cancel").map((e) => (e as { ref: string }).ref));
  let runningSince: number | null = null;

  const tally = () => {
    for (const side of ["red", "white"] as const)
      st.score[side] = rules[side].headStart + st.ippons.filter((i) => i.side === side).length * rules[side].ipponValue;
    // The first side to reach its target wins; later events can't change that.
    if (st.winner == null) {
      if (st.score.red >= rules.red.ipponToWin) st.winner = "red";
      else if (st.score.white >= rules.white.ipponToWin) st.winner = "white";
      // Encho is sudden death: the first point decides.
      else if (st.encho && st.score.red !== st.score.white) st.winner = st.score.red > st.score.white ? "red" : "white";
    }
  };

  const addHansoku = (side: Side, h: HansokuEntry, hId: string) => {
    st.hansoku.push(h);
    st.pendingHansoku[side] += 1;
    if (st.pendingHansoku[side] >= 2) {
      // Second hansoku: one ippon to the opponent.
      st.pendingHansoku[side] = 0;
      st.hansoku.filter((x) => x.side === side && !x.cleared).forEach((x) => (x.cleared = "awarded"));
      if (!cancelledRefs.has(hId)) st.ippons.push({ id: hId, side: other(side), target: "H", at: h.at, auto: true });
    }
  };
  // Nerf: hansoku already standing at Hajime.
  for (const side of ["red", "white"] as const)
    for (let i = 0; i < rules[side].startHansoku; i++) {
      const id = `pre:${side}:${i}`;
      if (!cancelledRefs.has(id)) addHansoku(side, { id, side, at: 0, reason: "Starting hansoku (nerf)" }, id + ":H");
    }
  tally();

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
        if (rules[e.side].bannedTargets.includes(e.target)) {
          st.cancelled.push({ ref: e.id, reason: `${STRIKE_NAME[e.target]} doesn't count (nerf)`, at: e.at, what: `${e.side} ${e.target} ippon` });
          break;
        }
        if (toriLeft[e.side] > 0) {
          toriLeft[e.side] -= 1;
          st.cancelled.push({ ref: e.id, reason: "Toriketsu (nerf)", at: e.at, what: `${e.side} ${e.target} ippon` });
          break;
        }
        st.ippons.push({ id: e.id, side: e.side, target: e.target, at: e.at, technique: e.technique, note: e.note, auto: false, detail: detailOf(e) });
        break;
      case "hansoku": {
        if (cancelledRefs.has(e.id)) break;
        addHansoku(e.side, { id: e.id, side: e.side, at: e.at, reason: e.reason, note: e.note }, e.id + ":H");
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
        if (target) {
          if (e.technique !== undefined) target.technique = e.technique || undefined;
          if (e.note !== undefined) target.note = e.note || undefined;
          // An annotate that carries any detail field replaces the ippon's detail.
          if (e.clearDetail || e.dou !== undefined || e.grip !== undefined || e.hand !== undefined) target.detail = detailOf(e);
        }
        break;
      }
      case "attempt":
        if (!cancelledRefs.has(e.id)) st.attempts.push({ id: e.id, side: e.side, at: e.at, target: e.target, technique: e.technique });
        break;
      case "physique":
        st.physique = { red: e.red ?? {}, white: e.white ?? {} };
        break;
      case "tags_confirmed":
        st.tagsConfirmedBy = e.by;
        break;
    }
    tally();
  }
  if (st.status === "running" && runningSince != null) st.elapsedMs += now - runningSince;
  st.ippons.sort((a, b) => a.at - b.at);
  for (const i of st.ippons) { i.kamae = kamaeAt(i.side, i.at); i.oppKamae = kamaeAt(other(i.side), i.at); }
  for (const a of st.attempts) { a.kamae = kamaeAt(a.side, a.at); a.oppKamae = kamaeAt(other(a.side), a.at); }
  for (const side of ["red", "white"] as const) st.kamae[side] = kamaeAt(side, Number.MAX_SAFE_INTEGER) ?? null;
  // One period per change, dropping corrections that restate the same kamae.
  const last: Partial<Record<Side, Kamae>> = {};
  for (const e of kamaeEvents) {
    const k = kamaeAt(e.side, e.at)!;
    if (last[e.side] !== k) { st.kamaeLog.push({ side: e.side, at: e.at, kamae: k }); last[e.side] = k; }
  }
  if (st.winner == null && st.status === "ended") st.winner = timeUpResult(st.score, rules);
  return st;
}

/** Result when time runs out with nobody at their target. A ½-ippon head start breaks a level score. */
export function timeUpResult(score: Record<Side, number>, rules: BoutRules): Side | "draw" {
  if (score.red !== score.white) return score.red > score.white ? "red" : "white";
  if (rules.red.halfPoint !== rules.white.halfPoint) return rules.red.halfPoint ? "red" : "white";
  return "draw";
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
