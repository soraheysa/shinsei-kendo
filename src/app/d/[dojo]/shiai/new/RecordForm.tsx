"use client";
import { useActionState, useState } from "react";
import { recordMatch } from "../../actions";

const STRIKES = [
  ["M", "Ⓜ", "Men"],
  ["K", "Ⓚ", "Kote"],
  ["D", "Ⓓ", "Dō"],
  ["T", "Ⓣ", "Tsuki"],
  ["H", "Ⓗ", "Hansoku"],
] as const;

type P = { id: string; name: string; balance: number };

export function RecordForm({ dojo, players, me, lockSelf, currency, regulation }: { dojo: string; players: P[]; me: string; lockSelf: boolean; currency: string; regulation: number }) {
  const [state, action, pending] = useActionState(recordMatch, {} as { error?: string });
  const [red, setRed] = useState(me);
  void lockSelf;
  const [white, setWhite] = useState("");
  const [rm, setRm] = useState<string[]>([]);
  const [wm, setWm] = useState<string[]>([]);
  const [order, setOrder] = useState<("red" | "white")[]>([]);

  const add = (side: "red" | "white", plain: string, circled: string) => {
    const first = order.length === 0;
    const mark = first ? circled : plain;
    if (side === "red" && rm.length < 2) { setRm([...rm, mark]); setOrder([...order, "red"]); }
    if (side === "white" && wm.length < 2) { setWm([...wm, mark]); setOrder([...order, "white"]); }
  };
  const undo = () => {
    const last = order[order.length - 1];
    if (!last) return;
    if (last === "red") setRm(rm.slice(0, -1)); else setWm(wm.slice(0, -1));
    setOrder(order.slice(0, -1));
  };
  const winner = rm.length > wm.length ? "red" : wm.length > rm.length ? "white" : "draw";
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? "—";

  const Side = ({ side, value, set, marks }: { side: "red" | "white"; value: string; set: (v: string) => void; marks: string[] }) => (
    <div className={`card p-4 ${side === "red" ? "border-t-4 border-t-shu" : "border-t-4 border-t-ink"}`}>
      <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{side === "red" ? "Aka (red)" : "Shiro (white)"}</div>
      <select className="input mt-2" value={value} onChange={(e) => set(e.target.value)} disabled={side === "red" && lockSelf} required>
        <option value="">Choose player</option>
        {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.balance} {currency}</option>)}
      </select>
      <div className="mt-3 flex min-h-9 gap-2 text-2xl font-semibold">{marks.length ? marks.join(" ") : <span className="text-base text-ink-soft">No ippon</span>}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {STRIKES.map(([plain, circled, label]) => (
          <button key={plain} type="button" className="btn" onClick={() => add(side, plain, circled)} disabled={marks.length >= 2}>{label}</button>
        ))}
      </div>
    </div>
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="red" value={red} />
      <input type="hidden" name="white" value={white} />
      <input type="hidden" name="redMarks" value={JSON.stringify(rm)} />
      <input type="hidden" name="whiteMarks" value={JSON.stringify(wm)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Side side="red" value={red} set={setRed} marks={rm} />
        <Side side="white" value={white} set={setWhite} marks={wm} />
      </div>
      <div className="flex items-center justify-between text-sm">
        <span>Result: <b>{winner === "draw" ? "Draw" : `${nameOf(winner === "red" ? red : white)} wins ${Math.max(rm.length, wm.length)}–${Math.min(rm.length, wm.length)}`}</b></span>
        <button type="button" className="btn py-1 text-xs" onClick={undo} disabled={!order.length}>Undo last</button>
      </div>
      <div className="card grid gap-4 p-4 sm:grid-cols-4">
        <label className="text-sm">Date<input className="input mt-1" type="date" name="playedOn" defaultValue={new Date().toISOString().slice(0, 10)} /></label>
        <label className="text-sm">Ended at (seconds)<input className="input mt-1" type="number" name="duration" min={0} max={900} placeholder={`${regulation} = full time`} /></label>
        <label className="text-sm">Stake ({currency})<input className="input mt-1" type="number" name="bet" min={0} step={1} defaultValue={10} /></label>
        <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="encho" /> Went to encho</label>
        <label className="text-sm sm:col-span-4">Notes<input className="input mt-1" name="notes" placeholder="Buffs or nerfs used, shinpan, anything worth remembering" /></label>
      </div>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending || !white || !red} aria-busy={pending}>{pending ? "Saving…" : "Save bout"}</button>
    </form>
  );
}
