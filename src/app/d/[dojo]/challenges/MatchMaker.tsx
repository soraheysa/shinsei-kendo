"use client";
import { useActionState, useMemo, useState } from "react";
import { createChallenge, createTeamChallenge, joinQueue } from "../actions";
import { expectedScore } from "@/lib/engine/elo";
import { forecast } from "@/lib/engine/forecast";
import { resolveRules } from "@/lib/engine/modifiers";
import { WinBar } from "../shiai/live/shared";
import { stakeOutcome, type StakeCfg } from "@/lib/engine/stake";
import type { EstimateCfg } from "./forms";

const MIN = 10;
type Player = { id: string; name: string; rating: number };
type Res = { error?: string; ok?: string | boolean };

/**
 * Match maker (Sò, 2026-12-04): pick Ranked or Normal (cards), then Individual or Team, then Auto or Custom.
 *  - Ranked: moves Elo, at least 10 SHC per match (or per player in a team). Auto defaults to 10.
 *  - Normal: no Elo, betting optional.
 *  - Auto: join a queue (closest Elo or random); you can sit in several queues at once.
 *  - Custom: choose your opponent (and teammates); they still need to accept.
 */
export function MatchMaker(props: {
  dojo: string; me: string; myName: string; myRating: number; players: Player[]; currency: string; balance: number;
  disabled?: boolean; est: EstimateCfg; stakeCfg: StakeCfg;
}) {
  const [ranked, setRanked] = useState<boolean | null>(null);
  const [format, setFormat] = useState<"individual" | "team">("individual");
  const [mode, setMode] = useState<"auto" | "custom">("auto");
  const Card = ({ r, icon, title, lines, color }: { r: boolean; icon: string; title: string; lines: string[]; color: string }) => (
    <button type="button" aria-pressed={ranked === r} onClick={() => setRanked(r)}
      className={`press rounded-2xl border-2 p-4 text-left transition ${ranked === r ? "shadow-md" : "border-line opacity-90 hover:opacity-100"}`}
      style={ranked === r ? { borderColor: color, background: `color-mix(in srgb, ${color} 8%, transparent)` } : undefined}>
      <div className="flex items-center gap-2"><span className="text-2xl">{icon}</span><span className="h-display text-xl font-semibold" style={{ color }}>{title}</span></div>
      <ul className="mt-2 space-y-0.5 text-sm text-ink-soft">{lines.map((l) => <li key={l}>· {l}</li>)}</ul>
    </button>
  );
  const Seg = <T extends string>({ value, set, opts }: { value: T; set: (v: T) => void; opts: [T, string][] }) => (
    <div className="inline-flex rounded-full border border-line p-0.5">
      {opts.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => set(v)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${value === v ? "bg-ink text-washi" : "text-ink-soft"}`}>{l}</button>
      ))}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Card r icon="⚔️" title="Ranked match" color="#B52025" lines={["Moves Elo", `At least ${MIN} ${props.currency} per match (or per player in a team)`, "Individual or team"]} />
        <Card r={false} icon="🤝" title="Normal match" color="#1D6FB8" lines={["Practice bout: no Elo change", "Stake is optional", "Individual or team"]} />
      </div>
      {ranked !== null && (
        <div className="space-y-4 rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Seg value={format} set={setFormat} opts={[["individual", "Individual"], ["team", "Team"]]} />
            <Seg value={mode} set={setMode} opts={[["auto", "Auto matchmaking"], ["custom", "Custom"]]} />
          </div>
          {mode === "auto" && <AutoForm key={`${ranked}-${format}`} {...props} ranked={ranked} format={format} />}
          {mode === "custom" && format === "individual" && <CustomIndividual key={`${ranked}`} {...props} ranked={ranked} />}
          {mode === "custom" && format === "team" && <CustomTeam key={`${ranked}`} {...props} ranked={ranked} />}
        </div>
      )}
    </div>
  );
}

function Msg({ s }: { s: Res }) {
  return <>{s.error && <p className="text-sm text-shu">{s.error}</p>}{s.ok && <p className="text-sm text-ok">{s.ok === true ? "Done." : s.ok}</p>}</>;
}

function AutoForm({ dojo, currency, balance, disabled, ranked, format }: { dojo: string; currency: string; balance: number; disabled?: boolean; ranked: boolean; format: "individual" | "team" }) {
  const [state, action, pending] = useActionState(joinQueue, {} as Res);
  const [pairing, setPairing] = useState<"elo" | "random">("elo");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="ranked" value={ranked ? "1" : "0"} />
      <input type="hidden" name="format" value={format} />
      <input type="hidden" name="pairing" value={pairing} />
      <div className="grid gap-3 sm:grid-cols-3">
        {format === "team" && (
          <label className="text-sm">Team size
            <select name="team_size" className="input mt-1" defaultValue={3} disabled={disabled}>
              {[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} vs {n}</option>)}
            </select>
          </label>
        )}
        <label className="text-sm">{format === "team" ? `Stake per player (${currency})` : `Stake (${currency})`}
          <input name="stake" type="number" min={ranked ? MIN : 0} max={balance} step={1} defaultValue={ranked ? MIN : 0} className="input mt-1" disabled={disabled} />
          <span className="text-xs text-ink-soft">You have {balance}{ranked ? ` · minimum ${MIN}` : ""}</span>
        </label>
        <div className="text-sm">Pair me with
          <div className="mt-1 flex gap-2">
            {([["elo", "Closest Elo"], ["random", "Anyone (random)"]] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={pairing === v} onClick={() => setPairing(v)} className={`btn py-1 text-sm ${pairing === v ? "btn-primary" : ""}`}>{l}</button>
            ))}
          </div>
        </div>
      </div>
      <button className="btn btn-primary" disabled={pending || disabled} aria-busy={pending}>{pending ? "Joining…" : "Find a match"}</button>
      <p className="text-xs text-ink-soft">You join a queue with others at the same stake{format === "team" ? " and team size" : ""}. When enough people are waiting you&apos;re matched straight away and the bout goes on the upcoming list; nobody needs to accept. You can wait in several queues at once.</p>
      <Msg s={state} />
    </form>
  );
}

function CustomIndividual({ dojo, players, currency, balance, disabled, myName, myRating, est, stakeCfg, ranked }: {
  dojo: string; players: Player[]; currency: string; balance: number; disabled?: boolean; myName: string; myRating: number; est: EstimateCfg; stakeCfg: StakeCfg; ranked: boolean;
}) {
  const [state, action, pending] = useActionState(createChallenge, {} as Res);
  const [opp, setOpp] = useState("");
  const [stake, setStake] = useState(ranked ? MIN : 0);
  const o = players.find((p) => p.id === opp);
  const f = useMemo(() => o ? forecast({ eloExpected: expectedScore(myRating, o.rating, est.scale), rules: resolveRules([]), secondsLeft: est.regulationSec }) : null, [o, myRating, est]);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="ranked" value={ranked ? "1" : "0"} />
      <label className="text-sm sm:col-span-2">Opponent
        <select name="opponent" className="input mt-1" required value={opp} onChange={(e) => setOpp(e.target.value)} disabled={disabled}>
          <option value="" disabled>Choose who to challenge</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {Math.round(p.rating)}</option>)}
        </select>
      </label>
      <label className="text-sm">Stake ({currency})
        <input name="stake" type="number" min={ranked ? MIN : 0} max={balance} step={1} value={stake} onChange={(e) => setStake(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="input mt-1" disabled={disabled} />
        <span className="text-xs text-ink-soft">You have {balance}{ranked ? ` · minimum ${MIN}` : ""}</span>
      </label>
      <label className="text-sm">Preferred date <span className="text-ink-soft">(optional)</span>
        <input name="proposed_for" type="date" className="input mt-1" disabled={disabled} />
      </label>
      {f && o && (
        <div className="space-y-1 rounded-xl bg-washi p-3 sm:col-span-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Win estimate</div>
          <WinBar f={f} redName={`${myName} (you)`} whiteName={o.name} compact />
          <p className="text-xs text-ink-soft">{stakeOutcome(stake, stakeCfg, currency)}{ranked ? "" : " Normal match: Elo doesn't change."}</p>
        </div>
      )}
      <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Message (optional), e.g. Rematch from last week" disabled={disabled} />
      <button className="btn btn-primary justify-center" disabled={pending || disabled} aria-busy={pending}>{pending ? "Sending…" : "Send challenge"}</button>
      <p className="text-xs text-ink-soft sm:col-span-4">They still need to accept (unless they&apos;re open for {ranked ? "Ranked" : "Normal"} challenges). The date is only a wish: the bout happens when a court admin starts it.</p>
      <div className="sm:col-span-4"><Msg s={state} /></div>
    </form>
  );
}

function CustomTeam({ dojo, me, myName, players, currency, balance, disabled, ranked }: {
  dojo: string; me: string; myName: string; players: Player[]; currency: string; balance: number; disabled?: boolean; ranked: boolean;
}) {
  const [state, action, pending] = useActionState(createTeamChallenge, {} as Res);
  const [size, setSize] = useState(2);
  const [red, setRed] = useState<string[]>([me, ""]);
  const [white, setWhite] = useState<string[]>(["", ""]);
  const [pool, setPool] = useState<Record<string, number>>({});
  const [format, setFormat] = useState<"positional" | "kachinuki">("positional");
  const def = ranked ? MIN : 0;
  const share = (id: string) => (id ? pool[id] ?? def : 0);
  const resize = (n: number) => { setSize(n); setRed((l) => Array.from({ length: n }, (_, i) => (i === 0 ? me : l[i] ?? ""))); setWhite((l) => Array.from({ length: n }, (_, i) => l[i] ?? "")); };
  const used = new Set([...red, ...white].filter(Boolean));
  const sum = (l: string[]) => l.reduce((s, id) => s + share(id), 0);
  const nm = (id: string) => (id === me ? `${myName} (you)` : players.find((p) => p.id === id)?.name ?? "");
  const plan = { red, white, pool: Object.fromEntries([...red, ...white].filter(Boolean).map((id) => [id, share(id)])) };
  // A plain function (not a component) so inputs keep focus while typing.
  const side = (sd: "red" | "white", list: string[], set: (f: (l: string[]) => string[]) => void) => (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <div className="flex items-center justify-between text-sm font-semibold"><span className={sd === "red" ? "text-shu" : ""}>{sd === "red" ? "Your team (Aka)" : "Opponents (Shiro)"}</span><span className="num text-ink-soft">Pool {sum(list)} {currency}</span></div>
      {list.map((id, i) => (
        <div key={i} className="flex gap-2">
          {sd === "red" && i === 0 ? <div className="input flex-1 text-sm">{nm(me)}</div> : (
            <select className="input flex-1 text-sm" value={id} required disabled={disabled} onChange={(e) => set((l) => l.map((x, j) => (j === i ? e.target.value : x)))}>
              <option value="" disabled>{i + 1}. Choose {sd === "red" ? "teammate" : "opponent"}</option>
              {players.map((p) => <option key={p.id} value={p.id} disabled={used.has(p.id) && p.id !== id}>{p.name} · {Math.round(p.rating)}</option>)}
            </select>
          )}
          <input type="number" min={ranked ? MIN : 0} step={1} className="input w-24 text-sm" aria-label="Share" disabled={disabled || !id}
            value={share(id)} onChange={(e) => id && setPool((p) => ({ ...p, [id]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} />
        </div>
      ))}
    </div>
  );
  const mismatch = sum(red) !== sum(white);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="ranked" value={ranked ? "1" : "0"} />
      <input type="hidden" name="format" value={format} />
      <input type="hidden" name="plan" value={JSON.stringify(plan)} />
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>Team size
          <select className="input mt-1" value={size} onChange={(e) => resize(Number(e.target.value))} disabled={disabled}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} vs {n}</option>)}
          </select>
        </label>
        <label>Format
          <select className="input mt-1" value={format} onChange={(e) => setFormat(e.target.value as "positional" | "kachinuki")} disabled={disabled}>
            <option value="positional">Regular (senpō vs senpō…)</option>
            <option value="kachinuki">Kachinuki (winner stays)</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-2 pb-2"><input type="checkbox" name="daihyosen" defaultChecked /> Daihyōsen if level</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {side("red", red, setRed)}
        {side("white", white, setWhite)}
      </div>
      <p className={`text-xs ${mismatch ? "text-shu" : "text-ink-soft"}`}>
        Each player puts in their own share (the number beside their name{ranked ? `, at least ${MIN}` : ""}). The two pools must match{mismatch ? `: now ${sum(red)} vs ${sum(white)}` : ""}. The losing team pays its shares; each winner gets their share back as winnings, minus tax. You have {balance} {currency}.
      </p>
      <div className="grid gap-3 sm:grid-cols-5">
        <input name="message" className="input sm:col-span-3" maxLength={280} placeholder="Message (optional)" disabled={disabled} />
        <input name="proposed_for" type="date" className="input" aria-label="Preferred date (optional)" disabled={disabled} />
        <button className="btn btn-primary justify-center" disabled={pending || disabled || mismatch} aria-busy={pending}>{pending ? "Sending…" : "Send team challenge"}</button>
      </div>
      <p className="text-xs text-ink-soft">Your teammates and every opponent must accept before it goes on the upcoming list.</p>
      <Msg s={state} />
    </form>
  );
}
