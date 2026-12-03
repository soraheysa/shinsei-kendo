"use client";
import { useActionState, useMemo, useState } from "react";
import { createChallenge, placeBet, scheduleBout } from "../actions";
import { expectedScore } from "@/lib/engine/elo";
import { forecast } from "@/lib/engine/forecast";
import { resolveRules } from "@/lib/engine/modifiers";
import { betReturn } from "@/lib/engine/betting";
import { WinBar } from "../shiai/live/shared";
import { stakeOutcome, type StakeCfg } from "@/lib/engine/stake";

export interface EstimateCfg { scale: number; regulationSec: number }

export function ChallengeForm({ dojo, players, currency, balance, disabled, myName, myRating, est, stakeCfg }: {
  dojo: string; players: { id: string; name: string; rating: number }[]; currency: string; balance: number; disabled?: boolean;
  myName: string; myRating: number; est: EstimateCfg; stakeCfg: StakeCfg;
}) {
  const [state, action, pending] = useActionState(createChallenge, {} as { error?: string; ok?: boolean });
  const [opp, setOpp] = useState("");
  const [stake, setStake] = useState(0);
  const o = players.find((p) => p.id === opp);
  const f = useMemo(() => o ? forecast({ eloExpected: expectedScore(myRating, o.rating, est.scale), rules: resolveRules([]), secondsLeft: est.regulationSec }) : null, [o, myRating, est]);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm sm:col-span-2">Opponent
        <select name="opponent" className="input mt-1" required value={opp} onChange={(e) => setOpp(e.target.value)} disabled={disabled}>
          <option value="" disabled>Choose who to challenge</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {Math.round(p.rating)}</option>)}
        </select>
      </label>
      <label className="text-sm">Stake ({currency})
        <input name="stake" type="number" min={0} max={balance} step={1} value={stake} onChange={(e) => setStake(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="input mt-1" disabled={disabled} />
        <span className="text-xs text-ink-soft">You have {balance}</span>
      </label>
      <label className="text-sm">Preferred date <span className="text-ink-soft">(optional)</span>
        <input name="proposed_for" type="date" className="input mt-1" disabled={disabled} />
      </label>
      {f && o && (
        <div className="space-y-1 rounded-xl bg-washi p-3 sm:col-span-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Win estimate</div>
          <WinBar f={f} redName={`${myName} (you)`} whiteName={o.name} compact />
          <p className="text-xs text-ink-soft">{stakeOutcome(stake, stakeCfg, currency)}</p>
        </div>
      )}
      <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Message (optional), e.g. Rematch from last week" disabled={disabled} />
      <button className="btn btn-primary justify-center" disabled={pending || disabled} aria-busy={pending}>{pending ? "Sending…" : "Send challenge"}</button>
      <p className="text-xs text-ink-soft sm:col-span-4">The date is only a wish: the bout happens when a court admin has shinpan and starts it.</p>
      {state.error && <p className="text-sm text-shu sm:col-span-4">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok sm:col-span-4">Challenge sent. They have been notified.</p>}
    </form>
  );
}

export function BetForm({ dojo, challenge, redName, whiteName, odds, chance, winTax, currency, max, disabled }: {
  dojo: string; challenge: string; redName: string; whiteName: string; odds: { red: number; white: number }; chance: { red: number; white: number };
  winTax: number; currency: string; max: number; disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(placeBet, {} as { error?: string; ok?: string });
  const [side, setSide] = useState<"red" | "white" | "">("");
  const [amount, setAmount] = useState("");
  const amt = Math.max(0, Math.floor(Number(amount) || 0));
  const r = side && amt ? betReturn(amt, odds[side], winTax) : null;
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
            <div className="text-xs text-ink-soft">{Math.round(chance[s] * 100)}% if not a draw · pays <b className="num text-ink">×{odds[s].toFixed(2)}</b></div>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input name="amount" type="number" min={1} max={max} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="input" placeholder={`Amount (max ${max} ${currency})`} required disabled={disabled} />
        <button className="btn btn-primary shrink-0" disabled={pending || disabled || !side} aria-busy={pending}>{pending ? "Placing…" : "Place bet"}</button>
      </div>
      {r && side ? (
        <p className="rounded-lg bg-washi p-2 text-xs">
          If <b>{side === "red" ? redName : whiteName}</b> wins: winnings {r.winnings}, tax {Math.round(winTax * 100)}% −{r.tax}, you get back <b className="num">{r.payout} {currency}</b> (net +{r.payout - amt}).
          If they lose you lose {amt}. A draw refunds you.
        </p>
      ) : (
        <p className="text-xs text-ink-soft">Pick a side and an amount to see what you would win.</p>
      )}
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

/** Court admin: put a bout that isn't a challenge on the upcoming list. */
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
      <input name="proposed_for" type="date" className="input" aria-label="Date (optional)" />
      <button className="btn btn-primary justify-center" disabled={pending} aria-busy={pending}>{pending ? "Adding…" : "Add to upcoming"}</button>
      {state.error && <p className="text-sm text-shu sm:col-span-5">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok sm:col-span-5">{state.ok}</p>}
    </form>
  );
}
