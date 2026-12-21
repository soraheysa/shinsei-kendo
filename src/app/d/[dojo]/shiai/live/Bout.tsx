"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { fmtClock, marksFromState, reduceLive, timeUpResult, type Kamae, type LiveEvent, type Side, type Strike } from "@/lib/engine/live";
import { KAMAE_LABEL, TIMING_LABEL, CATEGORY_LABEL, detailQuestions, detailText, kamaeFromStyle, switchable, wazaTags } from "@/lib/engine/tags";
import { forecast } from "@/lib/engine/forecast";
import type { AppliedModifier } from "@/lib/engine/modifiers";
import { teamBoutRules } from "@/lib/engine/team";
import type { Outcome, RecorderParams } from "@/lib/engine/types";
import { closeBetting, commitLiveMatch } from "../../actions";
import { STRIKES, STRIKE_LABEL, WinBar, describeSide, uid, type P } from "./shared";

export interface BoutSetup {
  red: string;
  white: string;
  /** Team position ("Senpō", "Bout 3", "Daihyōsen"); empty for an individual bout. */
  label: string;
  daihyosen: boolean;
  modifiers: AppliedModifier[];
  events: LiveEvent[];
}

export interface BoutResult { outcome: Outcome; ippons: Record<Side, number> }

type Modal =
  | { kind: "hansoku"; side: Side }
  | { kind: "both" }
  | { kind: "cancel"; ref: string; label: string }
  | { kind: "annotate"; ref: string; label: string; target: string }
  | { kind: "commit" }
  | null;

export function Bout({
  dojo, canSave, currency, cfg, players, bout, setEvents, regulationSec, enchoSec = 0, bet, playedOn, eloExpected, teamMatchId, challengeId, closeBetsFor, ranked, heading, onDone, onDiscard,
}: {
  dojo: string; canSave: boolean; currency: string; cfg: RecorderParams; players: P[];
  bout: BoutSetup; setEvents: (fn: (ev: LiveEvent[]) => LiveEvent[]) => void;
  regulationSec: number; enchoSec?: number; bet: number; playedOn: string; eloExpected: number;
  teamMatchId: string | null; challengeId?: string | null; heading?: string;
  /** Upcoming-list entry whose betting closes at the first Hajime (Sò, 2026-12-04). */
  closeBetsFor?: string | null;
  /** A bout recorded on its own: Ranked moves Elo, Normal doesn't. */
  ranked?: boolean;
  onDone: (r: BoutResult) => void; onDiscard: () => void;
}) {
  const events = bout.events;
  const rules = useMemo(() => teamBoutRules(bout.modifiers, bout.daihyosen), [bout.modifiers, bout.daihyosen]);
  const [now, setNow] = useState(() => Date.now());
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const st = useMemo(() => reduceLive(events, now, rules), [events, now, rules]);
  useEffect(() => {
    if (st.status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [st.status]);

  const regMs = regulationSec * 1000;
  const timeUp = !st.encho && st.elapsedMs >= regMs;
  // Encho limit (Sò, 2026-12-04): the clock stops when it runs out and the bout stays a draw unless decided.
  const enchoUp = st.encho && enchoSec > 0 && st.elapsedMs - regMs >= enchoSec * 1000;
  const push = (e: LiveEvent) => { setEvents((ev) => [...ev, e]); setNow(Date.now()); };
  // Auto-stop the clock at time-up.
  useEffect(() => {
    if (st.status === "running" && (timeUp || enchoUp)) push({ id: uid(), kind: "pause", wall: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, enchoUp, st.status]);

  const at = () => reduceLive(events, Date.now(), rules).elapsedMs;
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? "—";
  const sideName = (s: Side) => name(s === "red" ? bout.red : bout.white);
  const decided = st.winner === "red" || st.winner === "white";
  const over = decided || st.status === "ended";
  const marks = marksFromState(st);
  const atTimeUp = timeUpResult(st.score, rules);
  const needsEncho = timeUp && !st.encho && !decided && atTimeUp === "draw";
  const result: Outcome = st.winner ?? (timeUp || st.status === "ended" ? atTimeUp : "draw");

  // Toriketsu still waiting to take an ippon back, per side.
  const toriLeft = {
    red: Math.max(0, rules.red.toriketsu - st.cancelled.filter((c) => c.reason === "Toriketsu (nerf)" && c.what.startsWith("red")).length),
    white: Math.max(0, rules.white.toriketsu - st.cancelled.filter((c) => c.reason === "Toriketsu (nerf)" && c.what.startsWith("white")).length),
  };
  // Live estimate: recalculated on every point, and as the clock runs down (per second).
  const secLeft = Math.max(0, Math.ceil((regMs - st.elapsedMs) / 1000));
  const scoreKey = `${st.score.red}|${st.score.white}|${toriLeft.red}|${toriLeft.white}`;
  const fc = useMemo(
    () => forecast({
      eloExpected, rules, score: st.score, toriketsuLeft: toriLeft, secondsLeft: secLeft, encho: st.encho,
      winner: decided ? st.winner : st.status === "ended" || (timeUp && atTimeUp !== "draw" && !st.encho) ? result : null,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eloExpected, rules, scoreKey, secLeft, st.encho, decided, st.status, timeUp],
  );

  // Kamae (Sò 2026-12-19): starts from the profile style, set at Hajime, changeable within the family mid-bout.
  const startKamae = (side: Side): Kamae => kamaeFromStyle(players.find((p) => p.id === (side === "red" ? bout.red : bout.white))?.style);
  const kamaeNow = (side: Side): Kamae => st.kamae[side] ?? startKamae(side);
  const setKamae = (side: Side, k: Kamae) => push({ id: uid(), kind: "kamae", wall: Date.now(), at: st.status === "idle" ? 0 : at(), side, kamae: k });
  const hajime = () => {
    const seed: LiveEvent[] = (["red", "white"] as const).filter((s) => !st.kamae[s]).map((s) => ({ id: uid(), kind: "kamae", wall: Date.now(), at: 0, side: s, kamae: startKamae(s) }));
    setEvents((ev) => [...ev, ...seed, { id: uid(), kind: "start", wall: Date.now() }]);
    setNow(Date.now());
  };
  const attempt = (side: Side, target: Strike) => push({ id: uid(), kind: "attempt", wall: Date.now(), at: at(), side, target });

  const ippon = (side: Side, target: Strike) => {
    const t = at();
    // The clock stops on every ippon, so the same side, target and clock time
    // means the same ippon tapped again (e.g. to change its note): edit it instead.
    const same = st.ippons.find((i) => !i.auto && i.side === side && i.target === target && Math.abs(i.at - t) < 50);
    if (same) { setModal({ kind: "annotate", ref: same.id, target, label: `${sideName(side)} · ${STRIKE_LABEL[target]} at ${fmtClock(same.at)}` }); return; }
    const id = uid();
    // Yame: the clock stops on every ippon.
    setEvents((ev) => [...ev, ...(st.status === "running" ? [{ id: uid(), kind: "pause" as const, wall: Date.now() }] : []), { id, kind: "ippon", wall: Date.now(), at: t, side, target }]);
    setNow(Date.now());
    setModal({ kind: "annotate", ref: id, target, label: `${sideName(side)} · ${STRIKE_LABEL[target]} at ${fmtClock(t)}` });
  };

  const clockMs = st.encho ? st.elapsedMs - regMs : Math.max(0, regMs - st.elapsedMs);

  const commit = () => {
    setError(null);
    const endedAt = Date.now();
    const local = reduceLive(events, endedAt, rules);
    const outcome: Outcome = local.winner ?? timeUpResult(local.score, rules);
    const ippons = { red: local.ippons.filter((i) => i.side === "red").length, white: local.ippons.filter((i) => i.side === "white").length };
    if (!canSave) { setModal(null); onDone({ outcome, ippons }); return; }
    startTransition(async () => {
      const res = await commitLiveMatch({
        dojo, red: bout.red, white: bout.white, bet, regulationSec, playedOn, events, endedAt,
        modifiers: bout.modifiers, teamMatchId, teamPosition: bout.label || null, challengeId: challengeId ?? null, ranked,
      });
      if (res.error) setError(res.error);
      else { setModal(null); onDone({ outcome: res.outcome ?? outcome, ippons: res.ippons ?? ippons }); }
    });
  };

  const SidePanel = ({ side }: { side: Side }) => {
    const r = rules[side];
    const pendingH = st.pendingHansoku[side];
    const won = st.winner === side || (over && result === side);
    return (
      <div className={`card flex flex-col p-4 ${side === "red" ? "border-t-8 border-t-shu" : "border-t-8 border-t-ink"} ${won ? "ring-2 ring-ok" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{side === "red" ? "Aka" : "Shiro"}{won && <span className="ml-2 text-ok">Winner</span>}</div>
          <div className="flex flex-wrap justify-end gap-1 text-xs font-bold">
            {r.ipponValue > 1 && <span className="rounded bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] px-1.5 text-ok">×{r.ipponValue} per ippon</span>}
            {r.halfPoint && <span className="rounded bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] px-1.5 text-ok">+½</span>}
            {toriLeft[side] > 0 && <span className="rounded bg-[color-mix(in_srgb,var(--shu)_15%,transparent)] px-1.5 text-shu">Toriketsu ×{toriLeft[side]}</span>}
            {pendingH > 0 && <span className="rounded bg-[color-mix(in_srgb,var(--shu)_15%,transparent)] px-1.5 text-shu">▲ hansoku</span>}
          </div>
        </div>
        <div className="h-display mt-1 truncate text-2xl font-semibold">{sideName(side)}</div>
        <div className="mt-2 flex min-h-12 items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-4xl font-bold">
            {marks[side].filter((m) => m !== "▲").map((m, i) => <span key={i}>{m}</span>)}
            {!marks[side].some((m) => m !== "▲") && <span className="text-base font-normal text-ink-soft">No ippon</span>}
          </div>
          <div className="text-right" title="Points on the board / points needed to win">
            <div className="num text-3xl font-bold">{r.halfPoint ? (st.score[side] ? `${st.score[side]}½` : "½") : st.score[side]}<span className="text-lg text-ink-soft"> / {r.ipponToWin}</span></div>
            <div className="text-[11px] uppercase tracking-wider text-ink-soft">points / to win</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {STRIKES.map(([t, label]) => {
            const banned = r.bannedTargets.includes(t);
            return (
              <button key={t} type="button" disabled={st.status === "idle" || over || banned} onClick={() => ippon(side, t)}
                title={banned ? `${label} doesn't count for ${sideName(side)} (nerf)` : `${label} ippon`}
                className={`press rounded-xl py-4 text-lg font-bold disabled:cursor-not-allowed disabled:opacity-40 ${banned ? "line-through" : ""} ${side === "red" ? "bg-shu text-white" : "bg-ink text-paper"}`}>
                {label}
              </button>
            );
          })}
        </div>
        <button type="button" className="btn mt-2 justify-center" disabled={st.status === "idle" || over} onClick={() => setModal({ kind: "hansoku", side })}>▲ Hansoku</button>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">Kamae
            <select className="input py-1" value={kamaeNow(side)} disabled={over} onChange={(e) => setKamae(side, e.target.value as Kamae)}>
              {switchable(kamaeNow(side)).map((k) => <option key={k} value={k}>{KAMAE_LABEL[k]}</option>)}
            </select>
          </label>
          <span className="text-xs text-ink-soft">Attempt (optional):</span>
          {STRIKES.map(([t, label]) => (
            <button key={t} type="button" className="btn px-2 py-1 text-xs" disabled={st.status === "idle" || over} onClick={() => attempt(side, t)} title={`${label} attempt that did not score`}>{label[0]}</button>
          ))}
          {st.attempts.some((a) => a.side === side) && <span className="text-xs text-ink-soft">{st.attempts.filter((a) => a.side === side).length} attempts</span>}
        </div>
        {describeSide(r).length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-ink-soft">{describeSide(r).map((x) => <li key={x}>· {x}</li>)}</ul>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {heading && <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{heading}</div>}
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
              {bout.daihyosen ? "Daihyōsen · " : ""}{enchoUp ? "Encho time up" : st.encho ? "Encho" : st.status === "idle" ? "Ready" : timeUp ? "Time" : st.status === "running" ? "Running" : st.status === "ended" ? "Ended" : "Paused"}
            </div>
            <div className={`num text-6xl font-bold ${(timeUp && !st.encho) || enchoUp ? "text-shu" : ""}`}>{st.encho ? "+" : ""}{fmtClock(clockMs)}{st.encho && enchoSec > 0 ? <span className="ml-2 text-base font-normal text-ink-soft">of {fmtClock(enchoSec * 1000)}</span> : null}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {st.status === "idle" && <button className="btn btn-primary px-8 py-4 text-lg" onClick={() => { hajime(); if (canSave && closeBetsFor) void closeBetting({ dojo, challengeId: closeBetsFor }); }}>Hajime</button>}
            {st.status === "running" && <button className="btn px-6 py-3 text-base" onClick={() => push({ id: uid(), kind: "pause", wall: Date.now() })}>Yame (pause)</button>}
            {st.status === "paused" && !over && !enchoUp && (!timeUp || st.encho) && <button className="btn btn-primary px-6 py-3 text-base" onClick={() => push({ id: uid(), kind: "resume", wall: Date.now() })}>Hajime (resume)</button>}
            {needsEncho && <button className="btn px-6 py-3 text-base" onClick={() => push({ id: uid(), kind: "encho", wall: Date.now() })}>Go to encho</button>}
            <button className="btn btn-primary" disabled={st.status === "idle"} onClick={() => { if (st.status !== "ended") push({ id: uid(), kind: "end", wall: Date.now() }); setModal({ kind: "commit" }); }}>Finish & commit</button>
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">{over ? "Result" : "Live estimate"}</div>
          <WinBar f={fc} redName={sideName("red")} whiteName={sideName("white")} />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <button className="btn" onClick={() => setModal({ kind: "both" })} disabled={st.status === "idle" || over}>▲▲ Simultaneous hansoku</button>
          <button className="btn" onClick={() => setEvents((ev) => ev.slice(0, -1))} disabled={events.length === 0}>Undo last</button>
          <button className="btn ml-auto text-xs" onClick={() => { if (confirm("Discard this bout? Nothing will be saved.")) onDiscard(); }}>Discard bout</button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <SidePanel side="red" />
        <SidePanel side="white" />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h-display px-4 pt-4 text-xl font-semibold">Bout log</h2>
        <table className="tbl mt-2"><tbody>
          {[...st.ippons.map((i) => ({ t: i.at, row: i, type: "ippon" as const })), ...st.hansoku.map((h) => ({ t: h.at, row: h, type: "hansoku" as const })), ...st.cancelled.map((c) => ({ t: c.at, row: c, type: "cancel" as const })), ...st.kamaeLog.filter((k) => k.at > 0).map((k) => ({ t: k.at, row: k, type: "kamae" as const }))]
            .sort((a, b) => a.t - b.t)
            .map((x, i) => (
              <tr key={i}>
                <td className="num w-16 text-ink-soft">{fmtClock(x.t)}</td>
                {x.type === "ippon" && (<>
                  <td><span className={x.row.side === "red" ? "text-shu" : ""}>{sideName(x.row.side)}</span> · <b>{x.row.target === "H" ? "Ippon from 2 hansoku" : STRIKE_LABEL[x.row.target]}</b>{rules[x.row.side].ipponValue > 1 && <span className="text-ok"> (×{rules[x.row.side].ipponValue})</span>}{x.row.technique && <span className="text-ink-soft"> · {x.row.technique}</span>}{(() => { const tg = wazaTags(x.row.technique, cfg.wazaTags); return tg ? <span className="text-ink-soft"> · {CATEGORY_LABEL[tg.category]}, {TIMING_LABEL[tg.timing]}</span> : null; })()}{detailText(x.row.detail) && <span className="text-ink-soft"> · {detailText(x.row.detail)}</span>}{x.row.kamae && <span className="text-xs text-ink-soft"> ({KAMAE_LABEL[x.row.kamae]}{x.row.oppKamae ? ` vs ${KAMAE_LABEL[x.row.oppKamae]}` : ""})</span>}{x.row.note && <div className="text-xs text-ink-soft">{x.row.note}</div>}</td>
                  <td className="whitespace-nowrap text-right">
                    {!x.row.auto && <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "annotate", ref: x.row.id, target: x.row.target, label: `${sideName(x.row.side)} · ${STRIKE_LABEL[x.row.target]} at ${fmtClock(x.row.at)}` })}>{x.row.technique || x.row.note ? "Edit note" : "Note"}</button>}{" "}
                    <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "cancel", ref: x.row.id, label: "Cancel this ippon" })}>Cancel ippon</button>
                  </td>
                </>)}
                {x.type === "hansoku" && (<>
                  <td>▲ <span className={x.row.side === "red" ? "text-shu" : ""}>{sideName(x.row.side)}</span> · {x.row.reason}{x.row.cleared === "offset" && <span className="text-ink-soft"> (offset, removed)</span>}{x.row.cleared === "awarded" && <span className="text-ink-soft"> (counted)</span>}</td>
                  <td className="text-right">{!x.row.id.includes(":") && <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "cancel", ref: x.row.id, label: "Remove this hansoku" })}>Remove</button>}</td>
                </>)}
                {x.type === "kamae" && (<><td className="text-ink-soft"><span className={x.row.side === "red" ? "text-shu" : ""}>{sideName(x.row.side)}</span> takes {KAMAE_LABEL[x.row.kamae]}</td><td /></>)}
                {x.type === "cancel" && (<><td className="text-ink-soft">✕ Cancelled {x.row.what.replace(/^red/, sideName("red")).replace(/^white/, sideName("white"))}: {x.row.reason}</td><td /></>)}
              </tr>
            ))}
          {st.ippons.length + st.hansoku.length + st.cancelled.length === 0 && <tr><td className="text-ink-soft">Nothing yet. Press Hajime to start the clock.</td></tr>}
        </tbody></table>
      </section>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center" onClick={() => setModal(null)}>
          <form key={modal.kind + ("ref" in modal ? modal.ref : "")} className="card w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const g = (k: string) => String(f.get(k) ?? "");
            const pauseFirst = st.status === "running" ? [{ id: uid(), kind: "pause" as const, wall: Date.now() }] : [];
            if (modal.kind === "hansoku") {
              const t = at();
              setEvents((ev) => [...ev, ...pauseFirst, { id: uid(), kind: "hansoku", wall: Date.now(), at: t, side: modal.side, reason: g("reason"), note: g("note") || undefined }]);
              setModal(null);
            } else if (modal.kind === "both") {
              const t = at();
              setEvents((ev) => [...ev, ...pauseFirst, { id: uid(), kind: "hansoku_both", wall: Date.now(), at: t, reasonRed: g("reasonRed"), reasonWhite: g("reasonWhite"), note: g("note") || undefined }]);
              setModal(null);
            } else if (modal.kind === "cancel") {
              push({ id: uid(), kind: "cancel", wall: Date.now(), at: at(), ref: modal.ref, reason: g("reason"), note: g("note") || undefined });
              setModal(null);
            } else if (modal.kind === "annotate") {
              const pick = <T extends string>(k: string) => (g(k) || undefined) as T | undefined;
              push({ id: uid(), kind: "annotate", wall: Date.now(), ref: modal.ref, technique: g("technique"), note: g("note"), dou: pick<"sei" | "gyaku">("dou"), grip: pick<"morote" | "katate">("grip"), hand: pick<"hidari" | "migi">("hand"), clearDetail: f.has("dou") || f.has("grip") || f.has("hand") });
              setModal(null);
            } else if (modal.kind === "commit") {
              commit();
            }
          }}>
            {modal.kind === "hansoku" && (<>
              <h3 className="h-display text-xl font-semibold">Hansoku: {sideName(modal.side)}</h3>
              <select name="reason" className="input" required defaultValue="">{[<option key="" value="" disabled>Reason</option>, ...cfg.hansokuReasons.map((r) => <option key={r}>{r}</option>)]}</select>
              <input name="note" className="input" placeholder="Note (optional)" />
              <p className="text-xs text-ink-soft">The second hansoku gives the opponent one ippon (H).</p>
            </>)}
            {modal.kind === "both" && (<>
              <h3 className="h-display text-xl font-semibold">Simultaneous hansoku</h3>
              <label className="block text-sm">Aka reason<select name="reasonRed" className="input mt-1" required defaultValue="">{[<option key="" value="" disabled>Reason</option>, ...cfg.hansokuReasons.map((r) => <option key={r}>{r}</option>)]}</select></label>
              <label className="block text-sm">Shiro reason<select name="reasonWhite" className="input mt-1" required defaultValue="">{[<option key="" value="" disabled>Reason</option>, ...cfg.hansokuReasons.map((r) => <option key={r}>{r}</option>)]}</select></label>
              <input name="note" className="input" placeholder="Note (optional)" />
              <p className="text-xs text-ink-soft">If both players reach their second hansoku at once, both are noted, then removed, and counting starts fresh.</p>
            </>)}
            {modal.kind === "cancel" && (<>
              <h3 className="h-display text-xl font-semibold">{modal.label}</h3>
              <select name="reason" className="input" required defaultValue="">{[<option key="" value="" disabled>Reason</option>, ...cfg.cancelReasons.map((r) => <option key={r}>{r}</option>)]}</select>
              <input name="note" className="input" placeholder="Note (optional)" />
            </>)}
            {modal.kind === "annotate" && (<>
              <h3 className="h-display text-xl font-semibold">{modal.label}</h3>
              {(() => {
                const cur = st.ippons.find((i) => i.id === modal.ref);
                const list = cfg.techniquesByTarget?.[modal.target] ?? [];
                const opts = cur?.technique && !list.includes(cur.technique) ? [cur.technique, ...list] : list;
                return (<>
                  <select name="technique" className="input" defaultValue={cur?.technique ?? ""}>{[<option key="" value="">Waza (optional)</option>, ...opts.map((r) => <option key={r}>{r}</option>)]}</select>
                  {(() => {
                    if (!cur) return null;
                    const q = detailQuestions(cur.target, cur.kamae ?? kamaeNow(cur.side), cur.oppKamae ?? kamaeNow(cur.side === "red" ? "white" : "red"));
                    return (q.dou || q.grip || q.hand) ? (
                      <div className="grid grid-cols-3 gap-2 text-sm">
                        {q.dou && <label>Dō<select name="dou" className="input mt-1" defaultValue={cur.detail?.dou ?? "sei"}><option value="sei">Sei dō</option><option value="gyaku">Gyaku dō</option></select></label>}
                        {q.grip && <label>Hands<select name="grip" className="input mt-1" defaultValue={cur.detail?.grip ?? ""}><option value="">–</option><option value="morote">Morote</option><option value="katate">Katate</option></select></label>}
                        {q.hand && <label>Side<select name="hand" className="input mt-1" defaultValue={cur.detail?.hand ?? ""}><option value="">–</option><option value="hidari">Hidari</option><option value="migi">Migi</option></select></label>}
                      </div>
                    ) : null;
                  })()}
                  <textarea name="note" className="input" rows={2} placeholder="How and in which situation (optional)" defaultValue={cur?.note ?? ""} />
                  <p className="text-xs text-ink-soft">The waza sets the timing (sen sen no sen, sen no sen, go no sen). BoT confirms the tags after the bout.</p>
                  <p className="text-xs text-ink-soft">This edits the ippon above; it doesn&apos;t add a new one.</p>
                </>);
              })()}
            </>)}
            {modal.kind === "commit" && (<>
              <h3 className="h-display text-xl font-semibold">Commit result</h3>
              <p className="text-lg"><span className="text-shu">{sideName("red")}</span> {marks.red.join(" ") || "–"} <span className="text-ink-soft">vs</span> {marks.white.join(" ") || "–"} {sideName("white")}</p>
              <p className="text-sm text-ink-soft">
                {result === "draw" ? "Draw" : `${sideName(result)} wins`}
                {!decided && result !== "draw" && st.score.red === st.score.white ? " on the ½ ippon head start" : ""}
                {" "}· {fmtClock(st.elapsedMs)}{st.encho ? " (encho)" : ""}{bet > 0 ? ` · stake ${bet} ${currency}` : ""}
              </p>
              {bout.modifiers.length > 0 && <p className="text-xs text-ink-soft">Buffs and nerfs are saved with the bout, and Elo is adjusted for them.</p>}
              {!canSave && <p className="text-sm text-shu">Practice mode: nothing is saved.</p>}
              {error && <p className="text-sm text-shu">{error}</p>}
            </>)}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn" onClick={() => setModal(null)}>{modal.kind === "annotate" ? "Skip" : "Back"}</button>
              <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{modal.kind === "commit" ? (pending ? "Saving…" : canSave ? "Confirm & commit" : "Confirm (practice)") : "Save"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
