"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import type { StaminaTest } from "@/lib/engine/stamina";
import { decideStamina, logStamina } from "./staminaActions";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="text-sm font-medium text-shu">{s.error}</p>}{s?.ok && <p className="text-sm font-medium text-ok">{s.ok}</p>}</>);

/** Log one session's result for one test. Fields follow the test's kind. */
export function LogStaminaForm({ dojo, memberId, today, tests }: { dojo: string; memberId: string; today: string; tests: StaminaTest[] }) {
  const [state, action, pending] = useActionState(logStamina, {} as S);
  const [key, setKey] = useState(tests[0]?.key ?? "");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  const test = tests.find((t) => t.key === key);
  return (
    <form ref={form} action={action} className="mt-3 space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="member" value={memberId} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">Test
          <select name="test" className="input mt-1" value={key} onChange={(e) => setKey(e.target.value)}>
            <optgroup label="Kendo core">{tests.filter((t) => t.group === "core").map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</optgroup>
            <optgroup label="Basic">{tests.filter((t) => t.group === "basic").map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</optgroup>
          </select>
        </label>
        <label className="text-sm">Session date
          <input className="input mt-1" type="date" name="sessionOn" defaultValue={today} max={today} required />
        </label>
        {test?.kind === "reps" && (
          <label className="text-sm">Reps<input className="input mt-1" type="number" name="reps" min={1} step={1} required /></label>
        )}
        {test?.kind === "sets" && (<>
          <label className="text-sm">Reps (rounds)<input className="input mt-1" type="number" name="reps" min={1} step={1} required /></label>
          <label className="text-sm">Seconds per rep<input className="input mt-1" type="number" name="seconds" min={1} step="any" required /></label>
        </>)}
        {test?.kind === "burst" && (<>
          <label className="text-sm">Continuous strikes
            <select name="reps" className="input mt-1">{(test.setSizes ?? [50, 100, 200]).map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <label className="text-sm">Time for the set (m:ss or seconds)<input className="input mt-1" name="seconds" placeholder="0:45" required /></label>
        </>)}
        {test?.kind === "run" && (<>
          <label className="text-sm">Distance (km)<input className="input mt-1" type="number" name="distanceKm" min={0.1} step="any" required /></label>
          <label className="text-sm">Pace (min:ss per km)<input className="input mt-1" name="seconds" placeholder="6:00" required /></label>
        </>)}
      </div>
      {test?.kind === "burst" && <p className="text-xs text-ink-soft">Only the kakarite&apos;s strikes count.</p>}
      <label className="block text-sm">Note (optional)<input className="input mt-1" name="note" maxLength={300} /></label>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary ml-auto" disabled={pending}>{pending ? "Saving…" : "Log result"}</button>
      </div>
      <Msg s={state} />
    </form>
  );
}

/** Confirm / reject (BoT present at that training) or delete (the logger) a pending entry. */
export function StaminaDecide({ dojo, id, confirm, remove }: { dojo: string; id: string; confirm: boolean; remove: boolean }) {
  const [state, action, pending] = useActionState(decideStamina, {} as S);
  if (!confirm && !remove) return null;
  return (
    <form action={action} className="ml-auto flex items-center gap-2">
      <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={id} />
      {confirm && <button name="decision" value="confirm" className="btn btn-primary" disabled={pending}>Confirm</button>}
      {confirm && <button name="decision" value="reject" className="btn" disabled={pending}>Reject</button>}
      {remove && !confirm && <button name="decision" value="delete" className="btn text-shu" disabled={pending}>Delete</button>}
      <Msg s={state} />
    </form>
  );
}
