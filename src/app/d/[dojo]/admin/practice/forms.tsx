"use client";
import { useActionState, useEffect, useState } from "react";
import { addOffDays, practiceCheckIn, removeOffDays, savePracticeSchedule } from "./actions";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="w-full text-sm font-medium text-shu">{s.error}</p>}{s?.ok && <p className="w-full text-sm font-medium text-ok">{s.ok}</p>}</>);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CheckInButton({ dojo, big }: { dojo: string; big?: boolean }) {
  const [state, action, pending] = useActionState(practiceCheckIn, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <button className={`btn btn-primary ${big ? "px-6 py-3 text-base" : ""}`} disabled={pending || Boolean(state.ok)}>{state.ok ? "Checked in ✓" : pending ? "Checking in…" : "Check in to practice"}</button>
      <Msg s={state} />
    </form>
  );
}

/** Pops up when a member opens the app during practice hours and hasn't checked in yet.
 *  Closing it leaves a small "Check in" button in the corner until practice ends (members have no practice page). */
export function QuickCheckIn({ dojo, date, end }: { dojo: string; date: string; end: string }) {
  const key = `practice-mini-${date}`;
  const [mini, setMini] = useState(false);
  useEffect(() => { setMini(sessionStorage.getItem(key) === "1"); }, [key]);
  const pos = "fixed z-40 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-4";
  if (mini) return (
    <button type="button" data-no-pull onClick={() => { sessionStorage.removeItem(key); setMini(false); }}
      className={`${pos} right-3 rounded-full bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white shadow-lg md:right-4`}>
      Check in to practice
    </button>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label="Practice check-in" data-no-pull
      className={`${pos} inset-x-0 px-3 pb-3 md:left-auto md:right-4 md:w-96 md:px-0 md:pb-0`}>
      <div className="card border-[var(--brand)] p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="h-display text-lg font-semibold">Practice is on</div>
            <p className="text-sm text-ink-soft">Tap to check in. Open until {end}.</p>
          </div>
          <button type="button" className="text-ink-soft" aria-label="Later" onClick={() => { sessionStorage.setItem(key, "1"); setMini(true); }}>✕</button>
        </div>
        <div className="mt-3"><CheckInButton dojo={dojo} big /></div>
      </div>
    </div>
  );
}

export function ScheduleForm({ dojo, days, start, end }: { dojo: string; days: number[]; start: string; end: string }) {
  const [state, action, pending] = useActionState(savePracticeSchedule, {} as S);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <div className="flex flex-wrap gap-2">
        {DAYS.map((name, i) => (
          <label key={name} className="cursor-pointer">
            <input type="checkbox" name="day" value={i} defaultChecked={days.includes(i)} className="peer sr-only" />
            <span className="inline-block rounded-full border border-line px-3 py-1.5 text-sm peer-checked:border-[var(--brand)] peer-checked:bg-[var(--brand-amber)]/20 peer-checked:font-semibold">{name}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">From <input type="time" name="start" defaultValue={start} className="input ml-1 w-auto" required /></label>
        <label className="text-sm">to <input type="time" name="end" defaultValue={end} className="input ml-1 w-auto" required /></label>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save schedule"}</button>
      </div>
      <Msg s={state} />
    </form>
  );
}

export function OffDaysForm({ dojo, today }: { dojo: string; today: string }) {
  const [state, action, pending] = useActionState(addOffDays, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm">First day off <input type="date" name="from" min={today} className="input ml-1 w-auto" required /></label>
      <label className="text-sm">Last day (optional) <input type="date" name="to" min={today} className="input ml-1 w-auto" /></label>
      <label className="min-w-[12rem] flex-1 text-sm">Reason <input name="reason" maxLength={120} placeholder="e.g. Exam week, Tết holiday" className="input ml-1 w-full" /></label>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Adding…" : "Turn practice off"}</button>
      <Msg s={state} />
    </form>
  );
}

export function RemoveOff({ dojo, from, to }: { dojo: string; from: string; to: string }) {
  const [state, action, pending] = useActionState(removeOffDays, {} as S);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} />
      <button className="text-sm text-shu underline-offset-2 hover:underline" disabled={pending}>{pending ? "Removing…" : "Remove"}</button>
      {state.error && <span className="ml-2 text-sm text-shu">{state.error}</span>}
    </form>
  );
}
