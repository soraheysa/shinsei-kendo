"use client";
import { useActionState, useMemo, useState } from "react";
import { addChallengeModifier, createChallenge, placeBet, scheduleBout } from "../actions";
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

/** Court admin: put a bout (individual or team) that isn't a challenge on the upcoming list. */
export function ScheduleForm({ dojo, players, currency }: { dojo: string; players: { id: string; name: string }[]; currency: string }) {
  const [state, action, pending] = useActionState(scheduleBout, {} as { error?: string; ok?: string });
  const [kind, setKind] = useState<"individual" | "team">("individual");
  const [format, setFormat] = useState<"positional" | "kachinuki">("positional");
  const [daihyosen, setDaihyosen] = useState(true);
  const [names, setNames] = useState({ red: "", white: "" });
  const [lineup, setLineup] = useState<{ red: string[]; white: string[] }>({ red: ["", "", ""], white: ["", "", ""] });
  const resize = (sd: "red" | "white", n: number) => setLineup((l) => ({ ...l, [sd]: Array.from({ length: n }, (_, i) => l[sd][i] ?? "") }));
  const team = { format, daihyosen, red: { name: names.red || "Aka", players: lineup.red }, white: { name: names.white || "Shiro", players: lineup.white } };
  const used = new Set([...lineup.red, ...lineup.white].filter(Boolean));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="kind" value={kind} />
      {kind === "team" && <input type="hidden" name="team" value={JSON.stringify(team)} />}
      <div className="flex gap-2">
        {(["individual", "team"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`btn py-1 text-sm ${kind === k ? "btn-primary" : ""}`}>{k === "individual" ? "Individual bout" : "Team match"}</button>
        ))}
      </div>
      {kind === "individual" ? (
        <div className="grid gap-3 sm:grid-cols-5">
          {(["red", "white"] as const).map((sd) => (
            <label key={sd} className="text-sm sm:col-span-2">{sd === "red" ? "Aka" : "Shiro"}
              <select name={sd} className="input mt-1" required defaultValue="">
                <option value="" disabled>Choose player</option>
                {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ))}
          <label className="text-sm">Stake ({currency})<input name="stake" type="number" min={0} step={1} defaultValue={0} className="input mt-1" /></label>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label>Format
              <select className="input mt-1" value={format} onChange={(e) => setFormat(e.target.value as "positional" | "kachinuki")}>
                <option value="positional">Regular (senpō vs senpō…)</option>
                <option value="kachinuki">Kachinuki (winner stays)</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-2 pb-2"><input type="checkbox" checked={daihyosen} onChange={(e) => setDaihyosen(e.target.checked)} /> Daihyōsen if level</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["red", "white"] as const).map((sd) => (
              <div key={sd} className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex gap-2">
                  <input className="input text-sm" placeholder={sd === "red" ? "Aka team name" : "Shiro team name"} value={names[sd]} onChange={(e) => setNames({ ...names, [sd]: e.target.value })} maxLength={60} />
                  <select className="input w-24 text-sm" value={lineup[sd].length} onChange={(e) => resize(sd, Number(e.target.value))} aria-label="Team size">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? "player" : "players"}</option>)}
                  </select>
                </div>
                {lineup[sd].map((id, i) => (
                  <select key={i} className="input text-sm" value={id} required onChange={(e) => setLineup((l) => ({ ...l, [sd]: l[sd].map((x, j) => (j === i ? e.target.value : x)) }))}>
                    <option value="" disabled>{i + 1}. Choose player</option>
                    {players.map((p) => <option key={p.id} value={p.id} disabled={used.has(p.id) && p.id !== id}>{p.name}</option>)}
                  </select>
                ))}
              </div>
            ))}
          </div>
          <p className="text-xs text-ink-soft">Members bet on the team result. When you start it in the recorder, the teams are filled in for you.</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-5">
        <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Note (optional), e.g. Saturday practice, court 1" />
        <input name="proposed_for" type="date" className="input" aria-label="Date (optional)" />
        <button className="btn btn-primary justify-center" disabled={pending} aria-busy={pending}>{pending ? "Adding…" : "Add to upcoming"}</button>
      </div>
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
