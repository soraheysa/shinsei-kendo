"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { fmtClock, marksFromState, reduceLive, type LiveEvent, type Side, type Strike } from "@/lib/engine/live";
import type { RecorderParams } from "@/lib/engine/types";
import { commitLiveMatch } from "../../actions";

type P = { id: string; name: string; balance: number };
type Setup = { red: string; white: string; bet: number; regulationSec: number; playedOn: string };
type Modal =
  | { kind: "hansoku"; side: Side }
  | { kind: "both" }
  | { kind: "cancel"; ref: string; label: string }
  | { kind: "annotate"; ref: string; label: string }
  | { kind: "commit" }
  | null;

const STRIKES: [Strike, string][] = [["M", "Men"], ["K", "Kote"], ["D", "Dō"], ["T", "Tsuki"]];
const uid = () => Math.random().toString(36).slice(2, 10);

export function LiveRecorder({ dojo, canSave, currency, players, cfg }: { dojo: string; canSave: boolean; currency: string; players: P[]; cfg: RecorderParams }) {
  const key = `live:${dojo}`;
  const [setup, setSetup] = useState<Setup>({ red: "", white: "", bet: 10, regulationSec: cfg.boutLengths[0] ?? 90, playedOn: new Date().toISOString().slice(0, 10) });
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  // Restore an unfinished bout after a refresh or a dropped connection.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) { const v = JSON.parse(raw); setSetup(v.setup); setEvents(v.events); }
    } catch { /* storage unavailable */ }
  }, [key]);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify({ setup, events })); } catch { /* ignore */ }
  }, [key, setup, events]);

  const st = useMemo(() => reduceLive(events, now), [events, now]);
  useEffect(() => {
    if (st.status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [st.status]);

  const regMs = setup.regulationSec * 1000;
  const timeUp = !st.encho && st.elapsedMs >= regMs;
  // Auto-stop the clock at time-up.
  useEffect(() => {
    if (st.status === "running" && timeUp) push({ id: uid(), kind: "pause", wall: Date.now() });
  }, [timeUp, st.status]);

  function push(e: LiveEvent) { setEvents((ev) => [...ev, e]); setNow(Date.now()); }
  const at = () => reduceLive(events, Date.now()).elapsedMs;
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? "—";
  const started = events.some((e) => e.kind === "start");
  const decided = st.winner === "red" || st.winner === "white";
  const marks = marksFromState(st);

  const ippon = (side: Side, target: Strike) => {
    const id = uid();
    const t = at();
    // Yame: the clock stops on every ippon.
    setEvents((ev) => [...ev, ...(st.status === "running" ? [{ id: uid(), kind: "pause" as const, wall: Date.now() }] : []), { id, kind: "ippon", wall: Date.now(), at: t, side, target }]);
    setNow(Date.now());
    setModal({ kind: "annotate", ref: id, label: `${name(side === "red" ? setup.red : setup.white)} · ${STRIKES.find((s) => s[0] === target)?.[1]} at ${fmtClock(t)}` });
  };

  const clockMs = st.encho ? st.elapsedMs - regMs : Math.max(0, regMs - st.elapsedMs);
  const reset = () => { setEvents([]); setSaved(false); setError(null); };

  const commit = () => {
    setError(null);
    startTransition(async () => {
      const res = await commitLiveMatch({ dojo, ...setup, events, endedAt: Date.now() });
      if (res.error) setError(res.error);
      else { setSaved(true); setEvents([]); try { localStorage.removeItem(key); } catch { /* ignore */ } setModal(null); }
    });
  };

  const SidePanel = ({ side }: { side: Side }) => {
    const pid = side === "red" ? setup.red : setup.white;
    const pendingH = st.pendingHansoku[side];
    return (
      <div className={`card flex flex-col p-4 ${side === "red" ? "border-t-8 border-t-shu" : "border-t-8 border-t-ink"}`}>
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{side === "red" ? "Aka" : "Shiro"}</div>
          <div className="flex gap-1" aria-label={`${pendingH} hansoku`}>{pendingH > 0 && <span className="rounded bg-[color-mix(in_srgb,var(--shu)_15%,transparent)] px-1.5 text-sm font-bold text-shu">▲ hansoku</span>}</div>
        </div>
        <div className="h-display mt-1 truncate text-2xl font-semibold">{name(pid)}</div>
        <div className="mt-2 flex min-h-12 items-center gap-2 text-4xl font-bold">
          {marks[side].filter((m) => m !== "▲").map((m, i) => <span key={i}>{m}</span>)}
          {!marks[side].some((m) => m !== "▲") && <span className="text-base font-normal text-ink-soft">No ippon</span>}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {STRIKES.map(([t, label]) => (
            <button key={t} type="button" disabled={!started || decided || st.status === "ended"} onClick={() => ippon(side, t)}
              className={`press rounded-xl py-4 text-lg font-bold text-white disabled:cursor-not-allowed disabled:opacity-40 ${side === "red" ? "bg-shu" : "bg-ink text-paper"}`}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn mt-2 justify-center" disabled={!started || decided || st.status === "ended"} onClick={() => setModal({ kind: "hansoku", side })}>▲ Hansoku</button>
      </div>
    );
  };

  if (!started) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="h-display text-4xl font-semibold">Live shiai recorder</h1>
        {saved && <p className="rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ok">Bout saved and stakes settled. Ready for the next one.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {(["red", "white"] as const).map((side) => (
            <label key={side} className={`card block p-4 text-sm ${side === "red" ? "border-t-8 border-t-shu" : "border-t-8 border-t-ink"}`}>
              {side === "red" ? "Aka (red)" : "Shiro (white)"}
              <select className="input mt-2" value={setup[side]} onChange={(e) => setSetup({ ...setup, [side]: e.target.value })}>
                <option value="">Choose player</option>
                {players.map((p) => <option key={p.id} value={p.id} disabled={p.id === (side === "red" ? setup.white : setup.red)}>{p.name} · {p.balance} {currency}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="card grid gap-4 p-4 sm:grid-cols-3">
          <div className="text-sm">Bout length
            <div className="mt-2 flex flex-wrap gap-2">
              {cfg.boutLengths.map((s) => (
                <button type="button" key={s} onClick={() => setSetup({ ...setup, regulationSec: s })} className={`btn py-1 ${setup.regulationSec === s ? "btn-primary" : ""}`}>{fmtClock(s * 1000)}</button>
              ))}
            </div>
          </div>
          <label className="text-sm">Stake ({currency})<input className="input mt-1" type="number" min={0} step={1} value={setup.bet} onChange={(e) => setSetup({ ...setup, bet: Math.max(0, Number(e.target.value) || 0) })} /></label>
          <label className="text-sm">Date<input className="input mt-1" type="date" value={setup.playedOn} onChange={(e) => setSetup({ ...setup, playedOn: e.target.value })} /></label>
        </div>
        <button className="btn btn-primary w-full justify-center py-4 text-lg" disabled={!setup.red || !setup.white}
          onClick={() => push({ id: uid(), kind: "start", wall: Date.now() })}>Hajime: start bout</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{st.encho ? "Encho" : timeUp ? "Time" : st.status === "running" ? "Running" : st.status === "ended" ? "Ended" : "Paused"}</div>
          <div className={`num text-6xl font-bold ${timeUp && !st.encho ? "text-shu" : ""}`}>{st.encho ? "+" : ""}{fmtClock(clockMs)}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {st.status === "running" && <button className="btn px-6 py-3 text-base" onClick={() => push({ id: uid(), kind: "pause", wall: Date.now() })}>Yame (pause)</button>}
          {st.status === "paused" && !decided && (!timeUp || st.encho) && <button className="btn btn-primary px-6 py-3 text-base" onClick={() => push({ id: uid(), kind: "resume", wall: Date.now() })}>Hajime (resume)</button>}
          {timeUp && !st.encho && !decided && st.score.red === st.score.white && (
            <button className="btn px-6 py-3 text-base" onClick={() => { push({ id: uid(), kind: "encho", wall: Date.now() }); }}>Go to encho</button>
          )}
          <button className="btn" onClick={() => setModal({ kind: "both" })} disabled={decided || st.status === "ended"}>▲▲ Simultaneous hansoku</button>
          <button className="btn" onClick={() => setEvents((ev) => ev.slice(0, -1))} disabled={events.length <= 1}>Undo</button>
          <button className="btn btn-primary" onClick={() => { if (st.status !== "ended") push({ id: uid(), kind: "end", wall: Date.now() }); setModal({ kind: "commit" }); }}>Finish & commit</button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <SidePanel side="red" />
        <SidePanel side="white" />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h-display px-4 pt-4 text-xl font-semibold">Bout log</h2>
        <table className="tbl mt-2"><tbody>
          {[...st.ippons.map((i) => ({ t: i.at, row: i, type: "ippon" as const })), ...st.hansoku.map((h) => ({ t: h.at, row: h, type: "hansoku" as const })), ...st.cancelled.map((c) => ({ t: c.at, row: c, type: "cancel" as const }))]
            .sort((a, b) => a.t - b.t)
            .map((x, i) => (
              <tr key={i}>
                <td className="num w-16 text-ink-soft">{fmtClock(x.t)}</td>
                {x.type === "ippon" && (<>
                  <td><span className={x.row.side === "red" ? "text-shu" : ""}>{name(x.row.side === "red" ? setup.red : setup.white)}</span> · <b>{x.row.target === "H" ? "Ippon from 2 hansoku" : STRIKES.find((s) => s[0] === x.row.target)?.[1]}</b>{x.row.technique && <span className="text-ink-soft"> · {x.row.technique}</span>}{x.row.note && <div className="text-xs text-ink-soft">{x.row.note}</div>}</td>
                  <td className="whitespace-nowrap text-right">
                    {!x.row.auto && <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "annotate", ref: x.row.id, label: "Technique & note" })}>Note</button>}{" "}
                    <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "cancel", ref: x.row.id, label: "Cancel this ippon" })}>Cancel ippon</button>
                  </td>
                </>)}
                {x.type === "hansoku" && (<>
                  <td>▲ <span className={x.row.side === "red" ? "text-shu" : ""}>{name(x.row.side === "red" ? setup.red : setup.white)}</span> · {x.row.reason}{x.row.cleared === "offset" && <span className="text-ink-soft"> (offset, removed)</span>}{x.row.cleared === "awarded" && <span className="text-ink-soft"> (counted)</span>}</td>
                  <td className="text-right">{!x.row.id.includes(":") && <button className="btn py-1 text-xs" onClick={() => setModal({ kind: "cancel", ref: x.row.id, label: "Remove this hansoku" })}>Remove</button>}</td>
                </>)}
                {x.type === "cancel" && (<><td className="text-ink-soft">✕ Cancelled {x.row.what.replace(/^red/, name(setup.red)).replace(/^white/, name(setup.white))}: {x.row.reason}</td><td /></>)}
              </tr>
            ))}
        </tbody></table>
      </section>

      <button className="btn text-xs" onClick={() => { if (confirm("Discard this bout?")) reset(); }}>Discard bout</button>

      {modal && (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setModal(null)}>
          <form className="card w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const g = (k: string) => String(f.get(k) ?? "");
            if (modal.kind === "hansoku") {
              const t = at();
              setEvents((ev) => [...ev, ...(st.status === "running" ? [{ id: uid(), kind: "pause" as const, wall: Date.now() }] : []), { id: uid(), kind: "hansoku", wall: Date.now(), at: t, side: modal.side, reason: g("reason"), note: g("note") || undefined }]);
              setModal(null);
            } else if (modal.kind === "both") {
              const t = at();
              setEvents((ev) => [...ev, ...(st.status === "running" ? [{ id: uid(), kind: "pause" as const, wall: Date.now() }] : []), { id: uid(), kind: "hansoku_both", wall: Date.now(), at: t, reasonRed: g("reasonRed"), reasonWhite: g("reasonWhite"), note: g("note") || undefined }]);
              setModal(null);
            } else if (modal.kind === "cancel") {
              push({ id: uid(), kind: "cancel", wall: Date.now(), at: at(), ref: modal.ref, reason: g("reason"), note: g("note") || undefined });
              setModal(null);
            } else if (modal.kind === "annotate") {
              push({ id: uid(), kind: "annotate", wall: Date.now(), ref: modal.ref, technique: g("technique") || undefined, note: g("note") || undefined });
              setModal(null);
            } else if (modal.kind === "commit") {
              commit();
            }
          }}>
            {modal.kind === "hansoku" && (<>
              <h3 className="h-display text-xl font-semibold">Hansoku: {name(modal.side === "red" ? setup.red : setup.white)}</h3>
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
              <select name="technique" className="input" defaultValue="">{[<option key="" value="">Technique (optional)</option>, ...cfg.techniques.map((r) => <option key={r}>{r}</option>)]}</select>
              <textarea name="note" className="input" rows={2} placeholder="How and in which situation (optional)" />
            </>)}
            {modal.kind === "commit" && (<>
              <h3 className="h-display text-xl font-semibold">Commit result</h3>
              <p className="text-lg"><span className="text-shu">{name(setup.red)}</span> {marks.red.join(" ") || "–"} <span className="text-ink-soft">vs</span> {marks.white.join(" ") || "–"} {name(setup.white)}</p>
              <p className="text-sm text-ink-soft">{st.winner === "draw" || st.winner === null ? "Draw" : `${name(st.winner === "red" ? setup.red : setup.white)} wins`} · {fmtClock(st.elapsedMs)}{st.encho ? " (encho)" : ""} · stake {setup.bet} {currency}</p>
              {!canSave && <p className="text-sm text-shu">Practice mode: saving is off until the database is connected.</p>}
              {error && <p className="text-sm text-shu">{error}</p>}
            </>)}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn" onClick={() => setModal(null)}>{modal.kind === "annotate" ? "Skip" : "Back"}</button>
              <button className="btn btn-primary" disabled={pending || (modal.kind === "commit" && !canSave)}>{modal.kind === "commit" ? (pending ? "Saving…" : "Confirm & commit") : "Save"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
