"use client";
import { useActionState, useState } from "react";
import { addChallengeModifier, placeBet } from "../actions";
import { betReturn } from "@/lib/engine/betting";

export interface EstimateCfg { scale: number; regulationSec: number }

type BetSide = "red" | "white" | "draw";

export function BetForm({ dojo, challenge, redName, whiteName, odds, chance, winTax, currency, max, disabled }: {
  dojo: string; challenge: string; redName: string; whiteName: string; odds: Record<BetSide, number>; chance: Record<BetSide, number>;
  winTax: number; currency: string; max: number; disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(placeBet, {} as { error?: string; ok?: string });
  const [side, setSide] = useState<BetSide | "">("");
  const [amount, setAmount] = useState("");
  const amt = Math.max(0, Math.floor(Number(amount) || 0));
  const r = side && amt ? betReturn(amt, odds[side], winTax) : null;
  const label = (s: BetSide) => (s === "red" ? redName : s === "white" ? whiteName : "Draw");
  const style: Record<BetSide, string> = {
    red: "border-shu bg-[color-mix(in_srgb,var(--shu)_10%,transparent)]",
    draw: "border-ink-soft bg-[color-mix(in_srgb,var(--ink)_4%,transparent)]",
    white: "border-ink bg-[color-mix(in_srgb,var(--ink)_8%,transparent)]",
  };
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="challenge" value={challenge} />
      <input type="hidden" name="side" value={side} />
      <div className="grid grid-cols-3 gap-2">
        {(["red", "draw", "white"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} disabled={disabled} onClick={() => setSide(s)}
            className={`press rounded-xl border px-3 py-2 text-left text-sm ${side === s ? style[s] : "border-line"} disabled:opacity-50`}>
            <div className="truncate font-semibold">{label(s)}</div>
            <div className="text-xs text-ink-soft">{Math.round(chance[s] * 100)}%{s !== "draw" ? " if not a draw" : ""} · pays <b className="num text-ink">×{odds[s].toFixed(2)}</b></div>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input name="amount" type="number" min={1} max={max} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="input" placeholder={`Amount (max ${max} ${currency})`} required disabled={disabled} />
        <button className="btn btn-primary shrink-0" disabled={pending || disabled || !side} aria-busy={pending}>{pending ? "Placing…" : "Place bet"}</button>
      </div>
      {r && side ? (
        <p className="rounded-lg bg-washi p-2 text-xs">
          If {side === "draw" ? <b>it&apos;s a draw</b> : <><b>{label(side)}</b> wins</>}: winnings {r.winnings}, tax {Math.round(winTax * 100)}% −{r.tax}, you get back <b className="num">{r.payout} {currency}</b> (net +{r.payout - amt}).
          {side === "draw" ? ` Any other result: you lose ${amt}.` : ` If they lose you lose ${amt}. A draw refunds you.`}
        </p>
      ) : (
        <p className="text-xs text-ink-soft">Pick a side (or a draw) and an amount to see what you would win.</p>
      )}
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

/** A fighter brings a buff or nerf they own to an accepted challenge. */
export function ModifierForm({ dojo, challenge, owned }: { dojo: string; challenge: string; owned: { key: string; label: string; qty: number }[] }) {
  const [state, action, pending] = useActionState(addChallengeModifier, {} as { error?: string; ok?: string });
  if (!owned.length) return <p className="text-xs text-ink-soft">Buy a buff or nerf in the market to use it here.</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="challenge" value={challenge} />
      <select name="item" className="input max-w-[16rem]" required defaultValue="">
        <option value="" disabled>Use a buff or nerf…</option>
        {owned.map((o) => <option key={o.key} value={o.key}>{o.label} (you have {o.qty})</option>)}
      </select>
      <button className="btn" disabled={pending}>Use</button>
      {state?.error && <span className="w-full text-xs text-shu">{state.error}</span>}
      {state?.ok && <span className="w-full text-xs text-ok">{state.ok}</span>}
    </form>
  );
}
