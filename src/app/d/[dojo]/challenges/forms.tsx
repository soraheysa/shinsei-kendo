"use client";
import { useActionState, useState } from "react";
import { createChallenge, placeBet, scheduleBout } from "../actions";

export function ChallengeForm({ dojo, players, currency, balance, disabled }: { dojo: string; players: { id: string; name: string; rating: number }[]; currency: string; balance: number; disabled?: boolean }) {
  const [state, action, pending] = useActionState(createChallenge, {} as { error?: string; ok?: boolean });
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm sm:col-span-2">Opponent
        <select name="opponent" className="input mt-1" required defaultValue="" disabled={disabled}>
          <option value="" disabled>Choose who to challenge</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {Math.round(p.rating)}</option>)}
        </select>
      </label>
      <label className="text-sm">Stake ({currency})
        <input name="stake" type="number" min={0} max={balance} step={1} defaultValue={0} className="input mt-1" disabled={disabled} />
        <span className="text-xs text-ink-soft">You have {balance}</span>
      </label>
      <label className="text-sm">Proposed date<input name="proposed_for" type="date" className="input mt-1" disabled={disabled} /></label>
      <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Message (optional), e.g. Rematch from last week" disabled={disabled} />
      <button className="btn btn-primary justify-center" disabled={pending || disabled} aria-busy={pending}>{pending ? "Sending…" : "Send challenge"}</button>
      {state.error && <p className="text-sm text-shu sm:col-span-4">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok sm:col-span-4">Challenge sent. They have been notified.</p>}
    </form>
  );
}

export function BetForm({ dojo, challenge, redName, whiteName, odds, currency, max, disabled }: {
  dojo: string; challenge: string; redName: string; whiteName: string; odds: { red: number; white: number }; currency: string; max: number; disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(placeBet, {} as { error?: string; ok?: string });
  const [side, setSide] = useState<"red" | "white" | "">("");
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="challenge" value={challenge} />
      <input type="hidden" name="side" value={side} />
      <div className="grid grid-cols-2 gap-2">
        {(["red", "white"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} disabled={disabled} onClick={() => setSide(s)}
            className={`press rounded-xl border px-3 py-2 text-left text-sm ${side === s ? (s === "red" ? "border-shu bg-[color-mix(in_srgb,var(--shu)_10%,transparent)]" : "border-ink bg-[color-mix(in_srgb,var(--ink)_8%,transparent)]") : "border-line"} disabled:opacity-50`}>
            <div className="font-semibold">{s === "red" ? redName : whiteName}</div>
            <div className="text-xs text-ink-soft">House odds ×{(s === "red" ? odds.red : odds.white).toFixed(2)}</div>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input name="amount" type="number" min={1} max={max} step={1} className="input" placeholder={`Amount (max ${max} ${currency})`} required disabled={disabled} />
        <button className="btn btn-primary shrink-0" disabled={pending || disabled || !side} aria-busy={pending}>{pending ? "Placing…" : "Place bet"}</button>
      </div>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

/** Court admin: open any bout for betting without a challenge. */
export function ScheduleForm({ dojo, players, currency }: { dojo: string; players: { id: string; name: string }[]; currency: string }) {
  const [state, action, pending] = useActionState(scheduleBout, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-5">
      <input type="hidden" name="dojo" value={dojo} />
      {(["red", "white"] as const).map((s) => (
        <label key={s} className="text-sm sm:col-span-2">{s === "red" ? "Aka" : "Shiro"}
          <select name={s} className="input mt-1" required defaultValue="">
            <option value="" disabled>Choose player</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      ))}
      <label className="text-sm">Stake ({currency})<input name="stake" type="number" min={0} step={1} defaultValue={0} className="input mt-1" /></label>
      <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Note (optional), e.g. Saturday practice, court 1" />
      <input name="proposed_for" type="date" className="input" aria-label="Date" />
      <button className="btn btn-primary justify-center" disabled={pending} aria-busy={pending}>{pending ? "Opening…" : "Open for betting"}</button>
      {state.error && <p className="text-sm text-shu sm:col-span-5">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok sm:col-span-5">{state.ok}</p>}
    </form>
  );
}
