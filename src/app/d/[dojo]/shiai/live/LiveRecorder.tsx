"use client";
/**
 * Live shiai recorder, in steps:
 *   1. Match type: individual, or team (X vs Y, positional or kachinuki).
 *   2. Lineup: players (and team names), bout length, stake, date.
 *   3. Before each bout: buffs/nerfs per side, with the estimate and Elo at stake.
 *   4. The bout: clock, ippon, hansoku, live estimate. Team matches return to
 *      the team scoreboard after each bout until the team result is decided.
 * Everything is kept in this browser until committed, so a refresh is safe.
 */
import { fmtElo } from "@/lib/format";
import { useEffect, useMemo, useState, useTransition } from "react";
import { fmtClock } from "@/lib/engine/live";
import { expectedScore, kFactor } from "@/lib/engine/elo";
import { adjustedExpected, forecast } from "@/lib/engine/forecast";
import { groupProblem, isPlainRules, withEffects, type AppliedModifier, type ModifierDef, type ModifierGroup } from "@/lib/engine/modifiers";
import { positionNames, positionalPairs, teamBoutRules, teamStatus, type TeamBoutResult, type TeamFormat, type TeamPlan } from "@/lib/engine/team";
import type { EloParams, RecorderParams } from "@/lib/engine/types";
import { createTeamMatch, finishTeamMatch, openLiveRecord, respondChallenge } from "../../actions";
import Link from "next/link";
import { Bout, type BoutResult, type BoutSetup } from "./Bout";
import { GuildPlate } from "@/components/GuildPlate";
import { Stepper, WinBar, describeSide, pct, type P } from "./shared";

type Kind = "individual" | "team";
type Step = "type" | "lineup" | "team" | "prebout" | "bout";

interface Flow {
  v: 2;
  step: Step;
  kind: Kind;
  format: TeamFormat;
  redSize: number;
  whiteSize: number;
  daihyosen: boolean;
  redName: string;
  whiteName: string;
  redLineup: string[];
  whiteLineup: string[];
  regulationSec: number;
  /** Encho time limit in seconds; 0 = no limit (Sò, 2026-12-04). */
  enchoSec?: number;
  bet: number;
  playedOn: string;
  teamMatchId: string | null;
  teamResults: TeamBoutResult[];
  bout: BoutSetup | null;
  lastResult: string | null;
  /** Set when the bout comes from an accepted challenge (bets settle on commit). */
  challengeId?: string | null;
  /** Ranked (moves Elo) or Normal; for a challenge the server uses the challenge's own setting. */
  ranked?: boolean;
  /** The recorder opened this entry on the upcoming list itself (so Back takes it off again). */
  adhoc?: boolean;
}

const SIZES = Array.from({ length: 10 }, (_, i) => i + 1);
const fresh = (cfg: RecorderParams): Flow => ({
  v: 2, step: "type", kind: "individual", format: "positional", redSize: 3, whiteSize: 3, daihyosen: true,
  redName: "", whiteName: "", redLineup: ["", "", ""], whiteLineup: ["", "", ""],
  regulationSec: cfg.boutLengths[0] ?? 90, bet: 0, playedOn: new Date().toISOString().slice(0, 10),
  teamMatchId: null, teamResults: [], bout: null, lastResult: null,
});
/** Timer presets (Sò, 2026-12-04): 2 to 5 minutes plus the club's own lengths, and a custom mm:ss. */
const TIMER_PRESETS = [120, 180, 240, 300];
const ENCHO_PRESETS = [0, 60, 120, 180];
/** "3:30" or "210" → seconds (null if it doesn't read). */
const parseClock = (v: string): number | null => {
  const m = v.trim().match(/^(\d{1,2}):([0-5]\d)$/) ?? v.trim().match(/^(\d{1,4})$/);
  if (!m) return null;
  const sec = m.length === 3 && v.includes(":") ? Number(m[1]) * 60 + Number(m[2]) : Number(m[1]);
  return sec >= 10 && sec <= 1800 ? sec : null;
};
function ClockPick({ label, value, presets, onPick, zeroLabel }: { label: string; value: number; presets: number[]; onPick: (s: number) => void; zeroLabel?: string }) {
  const custom = !presets.includes(value);
  const [text, setText] = useState(custom ? fmtClock(value * 1000) : "");
  const [bad, setBad] = useState(false);
  return (
    <div className="text-sm">{label}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {presets.map((s) => (
          <button type="button" key={s} onClick={() => onPick(s)} aria-pressed={value === s} className={`btn py-1 ${value === s ? "btn-primary" : ""}`}>{s === 0 && zeroLabel ? zeroLabel : fmtClock(s * 1000)}</button>
        ))}
        <input aria-label={`${label}: custom (mm:ss)`} placeholder="Custom m:ss" value={text} inputMode="numeric"
          className={`input w-28 py-1 text-sm ${custom ? "border-brand font-semibold" : ""} ${bad ? "border-shu" : ""}`}
          onChange={(e) => { setText(e.target.value); const s = parseClock(e.target.value); setBad(!!e.target.value && s == null); if (s != null) onPick(s); }} />
      </div>
    </div>
  );
}
const resize = (a: string[], n: number) => Array.from({ length: n }, (_, i) => a[i] ?? "");

export interface ChallengeStart { id: string; red: string; white: string; stake: number; team?: TeamPlan | null; modifiers?: AppliedModifier[]; ranked?: boolean }
/** A bout waiting on the upcoming list (accepted challenge, queue match or scheduled bout). */
export interface PlannedBout { id: string; label: string; live: boolean; ranked: boolean; team: boolean; bets: number; when: string | null }

export function LiveRecorder({ dojo, canSave, currency, players, cfg, elo, stake, challenge, mods, planned = [] }: {
  planned?: PlannedBout[];
  dojo: string; canSave: boolean; currency: string; players: P[]; cfg: RecorderParams; elo: EloParams; stake: { scale: number; flat: boolean; winTax: number };
  challenge?: ChallengeStart | null;
  /** The club's buff/nerf catalog and groups (Sò, 2026-12-04). */
  mods: { defs: ModifierDef[]; groups: ModifierGroup[] };
}) {
  const key = `live:v2:${dojo}`;
  const [flow, setFlow] = useState<Flow>(() => fresh(cfg));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (p: Partial<Flow>) => setFlow((f) => ({ ...f, ...p }));

  // Restore an unfinished match after a refresh or a dropped connection.
  useEffect(() => {
    let saved: Flow | null = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) { const v = JSON.parse(raw); if (v?.v === 2) saved = v; }
    } catch { /* storage unavailable */ }
    // Opened from "Start in recorder" on a challenge: set the bout up, unless it's already in progress here.
    if (challenge && saved?.challengeId !== challenge.id && challenge.team) {
      // A scheduled team match: fill the teams in, then the recorder confirms the lineup.
      const t = challenge.team;
      saved = {
        ...fresh(cfg), kind: "team", step: "lineup", format: t.format, daihyosen: t.daihyosen,
        redName: t.red.name, whiteName: t.white.name, redSize: t.red.players.length, whiteSize: t.white.players.length,
        redLineup: [...t.red.players], whiteLineup: [...t.white.players], challengeId: challenge.id, ranked: challenge.ranked,
      };
    } else if (challenge && saved?.challengeId !== challenge.id) {
      saved = {
        ...fresh(cfg), kind: "individual", step: "prebout", redLineup: [challenge.red], whiteLineup: [challenge.white], bet: challenge.stake,
        challengeId: challenge.id, ranked: challenge.ranked, bout: { red: challenge.red, white: challenge.white, label: "", daihyosen: false, modifiers: challenge.modifiers ?? [], events: [] },
      };
    }
    if (saved) setFlow(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, challenge?.id]);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(flow)); } catch { /* ignore */ }
  }, [key, flow]);

  const byId = (id: string) => players.find((p) => p.id === id);
  const name = (id: string) => byId(id)?.name ?? "—";
  const eloE = (red: string, white: string) => expectedScore(byId(red)?.rating ?? elo.defaultRating, byId(white)?.rating ?? elo.defaultRating, elo.scale);

  const plan: TeamPlan = useMemo(() => ({
    format: flow.format, daihyosen: flow.daihyosen,
    red: { name: flow.redName || "Aka", players: flow.redLineup },
    white: { name: flow.whiteName || "Shiro", players: flow.whiteLineup },
  }), [flow.format, flow.daihyosen, flow.redName, flow.whiteName, flow.redLineup, flow.whiteLineup]);
  const team = flow.kind === "team" ? teamStatus(plan, flow.teamResults) : null;

  const steps = flow.kind === "team" ? ["Match type", "Teams", "Scoreboard", "Buffs & nerfs", "Bout"] : ["Match type", "Players", "Buffs & nerfs", "Bout"];
  const stepIdx = flow.kind === "team"
    ? ({ type: 0, lineup: 1, team: 2, prebout: 3, bout: 4 } as const)[flow.step]
    : ({ type: 0, lineup: 1, team: 1, prebout: 2, bout: 3 } as const)[flow.step];

  const startOver = () => { setFlow(fresh(cfg)); setError(null); };

  // ───────── 1. Match type ─────────
  if (flow.step === "type") {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Header steps={steps} at={stepIdx} title="Live shiai recorder" />
        {planned.length > 0 && (
          <section className="card space-y-2 p-4">
            <div className="text-sm font-semibold">Planned matches · pick one to record</div>
            <p className="text-xs text-ink-soft">From the upcoming list. Members can keep betting until you press Hajime.</p>
            <ul className="divide-y divide-line">
              {planned.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className={`rounded-full border px-1.5 text-[11px] font-semibold ${p.ranked ? "border-shu text-shu" : "border-[#1D6FB8] text-[#1D6FB8]"}`}>{p.ranked ? "Ranked" : "Normal"}</span>
                  {p.team && <span className="rounded-full border border-line px-1.5 text-[11px]">Team</span>}
                  <span className="flex-1 font-semibold">{p.label}</span>
                  <span className="text-xs text-ink-soft">{p.live ? "Started, betting closed" : `${p.bets} bet${p.bets === 1 ? "" : "s"}${p.when ? ` · ${p.when}` : ""}`}</span>
                  <Link className="btn btn-primary py-1 text-sm" href={`/d/${dojo}/shiai/live?challenge=${p.id}`}>Record</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="text-sm font-semibold">{planned.length ? "Or start a new record" : "Start a new record"}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([[true, "⚔️ Ranked", "Moves Elo."], [false, "🤝 Normal", "Practice bout: Elo doesn't change."]] as const).map(([r, label, sub]) => (
            <button key={label} type="button" onClick={() => set({ ranked: r })} aria-pressed={(flow.ranked ?? true) === r}
              className={`press rounded-xl border p-3 text-left ${(flow.ranked ?? true) === r ? "border-[var(--ai)] ring-2 ring-[var(--ai)]" : "border-line"}`}>
              <div className="font-semibold">{label}</div><div className="text-xs text-ink-soft">{sub}</div>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["individual", "Individual", "One bout, player vs player."], ["team", "Team", "X vs Y, 3 vs 3, 5 vs 5, or 1 vs all."]] as const).map(([k, label, sub]) => (
            <button key={k} type="button" onClick={() => set({ kind: k })} aria-pressed={flow.kind === k}
              className={`card press p-5 text-left ${flow.kind === k ? "ring-2 ring-[var(--ai)]" : ""}`}>
              <div className="h-display text-2xl font-semibold">{label}</div>
              <div className="mt-1 text-sm text-ink-soft">{sub}</div>
            </button>
          ))}
        </div>
        {flow.kind === "team" && (
          <div className="card space-y-4 p-4">
            <div className="text-sm font-semibold">Team format</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["positional", "Regular (positional)", "Senpō vs senpō, jihō vs jihō … Most bouts won, then most ippon."], ["kachinuki", "Kachinuki (winner stays)", "The winner stays on for the next opponent. A draw sends both off."]] as const).map(([k, label, sub]) => (
                <button key={k} type="button" onClick={() => set({ format: k })} aria-pressed={flow.format === k}
                  className={`press rounded-xl border p-3 text-left ${flow.format === k ? "border-[var(--ai)] ring-2 ring-[var(--ai)]" : "border-line"}`}>
                  <div className="font-semibold">{label}</div>
                  <div className="text-xs text-ink-soft">{sub}</div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(["red", "white"] as const).map((s) => (
                <label key={s} className="text-sm">{s === "red" ? "Aka team size" : "Shiro team size"}
                  <select className="input mt-1" value={s === "red" ? flow.redSize : flow.whiteSize}
                    onChange={(e) => { const n = Number(e.target.value); set(s === "red" ? { redSize: n, redLineup: resize(flow.redLineup, n) } : { whiteSize: n, whiteLineup: resize(flow.whiteLineup, n) }); }}>
                    {SIZES.map((n) => <option key={n} value={n}>{n} {n === 1 ? "player" : "players"}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <p className="text-xs text-ink-soft">
              {flow.redSize} vs {flow.whiteSize}
              {flow.format === "positional" && flow.redSize !== flow.whiteSize && ` · ${Math.max(flow.redSize, flow.whiteSize)} bouts; the smaller team's players fight more than one position, in order.`}
              {flow.format === "positional" && flow.redSize === flow.whiteSize && ` · ${flow.redSize} bouts: ${positionNames(flow.redSize).join(", ")}.`}
              {flow.format === "kachinuki" && " · Continues until one team has no one left."}
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={flow.daihyosen} onChange={(e) => set({ daihyosen: e.target.checked })} />
              Daihyōsen (representative bout, first point wins) if the teams finish level
            </label>
          </div>
        )}
        <button className="btn btn-primary w-full justify-center py-3 text-base" onClick={() => set({ step: "lineup" })}>Next: {flow.kind === "team" ? "teams" : "players"}</button>
        {canSave && <p className="text-xs text-ink-soft">Once you pick the players, the match goes on the upcoming list so members who aren&apos;t fighting can bet until you press Hajime.</p>}
      </div>
    );
  }

  // ───────── 2. Lineup ─────────
  if (flow.step === "lineup") {
    const shown = (l: string[]) => (flow.kind === "team" ? l : l.slice(0, 1));
    const picked = new Set([...shown(flow.redLineup), ...shown(flow.whiteLineup)].filter(Boolean));
    const PlayerSelect = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
      <select className="input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose player</option>
        {players.map((p) => <option key={p.id} value={p.id} disabled={p.id !== value && picked.has(p.id)}>{p.name} · {fmtElo(p.rating)} {p.tier}</option>)}
      </select>
    );
    const individualOk = flow.kind === "individual" && flow.redLineup[0] && flow.whiteLineup[0];
    const teamOk = flow.kind === "team" && flow.redLineup.every(Boolean) && flow.whiteLineup.every(Boolean);
    const positionsFor = (n: number) => flow.format === "positional" ? positionNames(n) : Array.from({ length: n }, (_, i) => `${i + 1}`);

    const go = () => {
      setError(null);
      const ranked = flow.ranked ?? true;
      if (flow.kind === "individual") {
        const bout = { red: flow.redLineup[0], white: flow.whiteLineup[0], label: "", daihyosen: false, modifiers: [], events: [] };
        if (!canSave || flow.challengeId) { set({ step: "prebout", bout, lastResult: null }); return; }
        // A new live record goes on the upcoming list so others can bet until hajime (Sò, 2026-12-04).
        startTransition(async () => {
          const r = await openLiveRecord({ dojo, red: bout.red, white: bout.white, ranked, stake: flow.bet });
          if (r.error) setError(r.error);
          else set({ step: "prebout", bout, lastResult: null, challengeId: r.id ?? null, adhoc: !!r.id });
        });
        return;
      }
      if (!canSave) { set({ step: "team", teamMatchId: "practice", teamResults: [] }); return; }
      startTransition(async () => {
        let challengeId = flow.challengeId ?? null;
        if (!challengeId) {
          const r = await openLiveRecord({ dojo, red: flow.redLineup[0], white: flow.whiteLineup[0], team: plan, ranked, stake: 0 });
          if (r.error) { setError(r.error); return; }
          challengeId = r.id ?? null;
          if (challengeId) set({ challengeId, adhoc: true });
        }
        const res = await createTeamMatch({
          dojo, format: flow.format, redName: flow.redName, whiteName: flow.whiteName, red: flow.redLineup, white: flow.whiteLineup,
          daihyosen: flow.daihyosen, regulationSec: flow.regulationSec, playedOn: flow.playedOn, challengeId, ranked,
        });
        if (res.error) setError(res.error);
        else set({ step: "team", teamMatchId: res.id!, teamResults: [] });
      });
    };

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Header steps={steps} at={stepIdx} title={flow.kind === "team" ? `Team match · ${flow.redSize} vs ${flow.whiteSize}` : "Individual bout"} sub={flow.challengeId ? "From the upcoming list" : (flow.ranked ?? true) ? "Ranked: moves Elo" : "Normal: Elo doesn't change"} />
        {flow.lastResult && <p className="rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ok">{flow.lastResult}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {(["red", "white"] as const).map((s) => {
            const lineup = s === "red" ? flow.redLineup : flow.whiteLineup;
            const setLineup = (i: number, v: string) => { const next = [...lineup]; next[i] = v; set(s === "red" ? { redLineup: next } : { whiteLineup: next }); };
            return (
              <div key={s} className={`card space-y-2 p-4 ${s === "red" ? "border-t-8 border-t-shu" : "border-t-8 border-t-ink"}`}>
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{s === "red" ? "Aka (red)" : "Shiro (white)"}</div>
                {flow.kind === "team" && (
                  <input className="input" placeholder={s === "red" ? "Team name (e.g. Team A)" : "Team name (e.g. Team B)"} value={s === "red" ? flow.redName : flow.whiteName}
                    onChange={(e) => set(s === "red" ? { redName: e.target.value } : { whiteName: e.target.value })} />
                )}
                {shown(lineup).map((v, i) => (
                  <div key={i} className="flex items-center gap-2">
                    {flow.kind === "team" && <span className="w-16 shrink-0 text-xs text-ink-soft">{positionsFor(lineup.length)[i]}</span>}
                    <PlayerSelect value={v} label={`${s === "red" ? "Aka" : "Shiro"} ${i + 1}`} onChange={(id) => setLineup(i, id)} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        {flow.kind === "team" && flow.format === "positional" && teamOk && (
          <div className="card p-4 text-sm">
            <div className="mb-2 font-semibold">Bout order</div>
            <ol className="space-y-1">{positionalPairs(plan).map((b) => <li key={b.label}><span className="inline-block w-20 text-ink-soft">{b.label}</span><span className="text-shu">{name(b.red)}</span> vs {name(b.white)}</li>)}</ol>
          </div>
        )}
        <div className="card grid gap-4 p-4 sm:grid-cols-3">
          <ClockPick label="Time limit per bout" value={flow.regulationSec} presets={[...new Set([...cfg.boutLengths, ...TIMER_PRESETS])].sort((a, b) => a - b)} onPick={(s) => set({ regulationSec: s })} />
          <ClockPick label="Encho limit" value={flow.enchoSec ?? 0} presets={ENCHO_PRESETS} zeroLabel="No limit" onPick={(s) => set({ enchoSec: s })} />
          <label className="text-sm">Stake per bout ({currency})<input className="input mt-1" type="number" min={0} step={1} value={flow.bet} onChange={(e) => set({ bet: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></label>
          <label className="text-sm">Date<input className="input mt-1" type="date" value={flow.playedOn} onChange={(e) => set({ playedOn: e.target.value })} /></label>
        </div>
        {error && <p className="text-sm text-shu">{error}</p>}
        <div className="flex gap-2">
          <button className="btn" onClick={() => set({ step: "type" })}>Back</button>
          <button className="btn btn-primary flex-1 justify-center py-3 text-base" disabled={!(individualOk || teamOk) || pending} aria-busy={pending} onClick={go}>
            {flow.kind === "team" ? "Start team match" : "Next: buffs & nerfs"}
          </button>
        </div>
      </div>
    );
  }

  // ───────── Team scoreboard ─────────
  if (flow.step === "team" && team) {
    const close = (abandon = false) => {
      setError(null);
      if (!canSave || flow.teamMatchId === "practice") { startOver(); return; }
      startTransition(async () => {
        const res = await finishTeamMatch({ dojo, id: flow.teamMatchId!, abandon });
        if (res.error) setError(res.error); else startOver();
      });
    };
    const rows = flow.format === "positional" ? positionalPairs(plan) : [];
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Header steps={steps} at={stepIdx} title={`${plan.red.name} vs ${plan.white.name}`} sub={flow.format === "positional" ? "Regular team match" : "Kachinuki (winner stays)"} />
        <div className="card grid grid-cols-3 items-center p-4 text-center">
          <div><div className="text-xs uppercase tracking-wider text-ink-soft">{plan.red.name}</div><div className="num text-5xl font-bold text-shu">{team.wins.red}</div><div className="text-xs text-ink-soft">{team.ippons.red} ippon</div></div>
          <div className="text-sm text-ink-soft">bouts won</div>
          <div><div className="text-xs uppercase tracking-wider text-ink-soft">{plan.white.name}</div><div className="num text-5xl font-bold">{team.wins.white}</div><div className="text-xs text-ink-soft">{team.ippons.white} ippon</div></div>
        </div>
        {flow.format === "kachinuki" && (
          <div className="grid grid-cols-2 gap-3 text-sm">
            {(["red", "white"] as const).map((s) => (
              <div key={s} className="card p-3"><div className="text-xs uppercase tracking-wider text-ink-soft">Still standing</div>
                {plan[s].players.map((id) => <div key={id} className={team.remaining[s].includes(id) ? "" : "text-ink-soft line-through"}>{name(id)}</div>)}
              </div>
            ))}
          </div>
        )}
        <section className="card overflow-x-auto">
          <table className="tbl"><tbody>
            {flow.teamResults.map((r, i) => (
              <tr key={i}>
                <td className="w-24 text-ink-soft">{r.label}</td>
                <td className={r.winner === "red" ? "font-semibold text-shu" : ""}>{name(r.red)}</td>
                <td className="num text-center">{r.ippons.red} – {r.ippons.white}</td>
                <td className={`text-right ${r.winner === "white" ? "font-semibold" : ""}`}>{name(r.white)}</td>
                <td className="whitespace-nowrap text-right text-xs text-ink-soft">{r.winner === "draw" ? "Draw" : `${plan[r.winner].name} win`}</td>
              </tr>
            ))}
            {rows.slice(flow.teamResults.filter((r) => !r.daihyosen).length).map((b) => (
              <tr key={b.label} className="text-ink-soft"><td>{b.label}</td><td>{name(b.red)}</td><td className="text-center">–</td><td className="text-right">{name(b.white)}</td><td /></tr>
            ))}
          </tbody></table>
        </section>
        {error && <p className="text-sm text-shu">{error}</p>}
        {team.next && (
          <button className="btn btn-primary w-full justify-center py-3 text-base"
            onClick={() => set({ step: "prebout", bout: { red: team.next!.red, white: team.next!.white, label: team.next!.label, daihyosen: team.next!.daihyosen, modifiers: [], events: [] } })}>
            Next: {team.next.label} · {name(team.next.red)} vs {name(team.next.white)}
          </button>
        )}
        {team.done && (
          <div className="card space-y-3 p-4 text-center">
            <div className="h-display text-3xl font-semibold">{team.winner === "draw" ? "Team match drawn" : `${plan[team.winner!].name} wins`}</div>
            <div className="text-sm text-ink-soft">{team.reason}</div>
            <button className="btn btn-primary justify-center" disabled={pending} aria-busy={pending} onClick={() => close()}>{canSave ? "Close team match" : "Done (practice)"}</button>
          </div>
        )}
        {!team.done && <button className="btn text-xs" disabled={pending} onClick={() => { if (confirm("Stop this team match? Bouts already committed stay saved.")) close(true); }}>Abandon team match</button>}
      </div>
    );
  }

  // ───────── 3. Buffs & nerfs ─────────
  if (flow.step === "prebout" && flow.bout) {
    const b = flow.bout;
    const red = byId(b.red), white = byId(b.white);
    const rules = teamBoutRules(b.modifiers, b.daihyosen);
    const E = eloE(b.red, b.white);
    const f = forecast({ eloExpected: E, rules, secondsLeft: flow.regulationSec });
    const plainF = forecast({ eloExpected: E, rules: teamBoutRules([], b.daihyosen), secondsLeft: flow.regulationSec });
    const eAdj = isPlainRules(rules) ? E : adjustedExpected(E, rules, flow.regulationSec);
    const toggle = (key: string, by: "red" | "white") => {
      const has = b.modifiers.some((m) => m.key === key && m.by === by);
      let next = b.modifiers.filter((m) => !(m.key === key && m.by === by));
      if (!has) {
        // Groups (Sò, 2026-12-04): in an OR group (limit 1) the new pick replaces the other one on that fighter;
        // a group with a higher limit refuses once it's full.
        const def = mods.defs.find((x) => x.key === key);
        const g = def?.group ? mods.groups.find((x) => x.key === def.group) : undefined;
        if (g?.max === 1) next = next.filter((m) => !(m.by === by && mods.defs.find((x) => x.key === m.key)?.group === g.key && mods.defs.find((x) => x.key === m.key)?.kind === def!.kind));
        const problem = groupProblem([...next, { key, by }], mods.defs, mods.groups);
        if (problem) { setError(problem); return; }
        next = [...next, { key, by }];
      }
      setError(null);
      set({ bout: { ...b, modifiers: withEffects(next, mods.defs) } });
    };
    const stakeLine = (side: "red" | "white") => {
      const p = side === "red" ? red : white;
      const e = side === "red" ? eAdj : 1 - eAdj;
      const k = kFactor(p?.matches ?? 0, elo);
      return { win: k * (1 - e), draw: k * (0.5 - e), loss: -k * e, ...(stake.flat
        ? { shcWin: flow.bet - Math.round(flow.bet * stake.winTax), shcLoss: -flow.bet }
        : { shcWin: Math.round(flow.bet * stake.scale * (1 - e)), shcLoss: -Math.round(flow.bet * stake.scale * e) }) };
    };
    const sign = (x: number) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(1);
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <Header steps={steps} at={stepIdx} title={`${b.label ? b.label + " · " : ""}${name(b.red)} vs ${name(b.white)}`}
          sub={`${fmtClock(flow.regulationSec * 1000)} bout${flow.enchoSec ? `, encho up to ${fmtClock(flow.enchoSec * 1000)}` : ""}${b.daihyosen ? " · daihyōsen: first point wins" : ""}${flow.bet ? ` · stake ${flow.bet} ${currency}` : ""}`} />
        <div className="card space-y-3 p-4">
          <div className="flex items-baseline justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Pre-bout estimate</div>
            {!isPlainRules(rules) && <div className="text-xs text-ink-soft">Without buffs/nerfs: {pct(plainF.red)} · {pct(plainF.draw)} · {pct(plainF.white)}</div>}
          </div>
          <WinBar f={f} redName={name(b.red)} whiteName={name(b.white)} />
          <p className="text-xs text-ink-soft">From Elo ({fmtElo(red?.rating ?? 0)} vs {fmtElo(white?.rating ?? 0)}) and the buffs/nerfs below. It updates live after every point during the bout.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {(["red", "white"] as const).map((side) => {
            const s = stakeLine(side);
            const opp = side === "red" ? "Shiro" : "Aka";
            return (
              <div key={side} className={`card space-y-3 p-4 ${side === "red" ? "border-t-8 border-t-shu" : "border-t-8 border-t-ink"}`}>
                <div className="flex items-center gap-3">
                  {byId(side === "red" ? b.red : b.white)?.plate && <div className="w-[130px] shrink-0"><GuildPlate p={byId(side === "red" ? b.red : b.white)!.plate!} size="sm" /></div>}
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{side === "red" ? "Aka" : "Shiro"} · {byId(side === "red" ? b.red : b.white)?.tier}</div>
                    <div className="h-display text-2xl font-semibold">{name(side === "red" ? b.red : b.white)}</div>
                  </div>
                </div>
                {(["buff", "nerf"] as const).map((kind) => (
                  <div key={kind}>
                    <div className="mb-1 text-xs font-semibold">{kind === "buff" ? "Buffs for themself" : `Nerfs on ${opp}`}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {mods.defs.filter((m) => m.kind === kind && m.enabled !== false).map((m) => {
                        const on = b.modifiers.some((x) => x.key === m.key && x.by === side);
                        return (
                          <button key={m.key} type="button" aria-pressed={on} onClick={() => toggle(m.key, side)}
                            className={`press rounded-full border px-2.5 py-1 text-xs ${on ? (kind === "buff" ? "border-ok bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] font-semibold text-ok" : "border-shu bg-[color-mix(in_srgb,var(--shu)_12%,transparent)] font-semibold text-shu") : "border-line text-ink-soft"}`}>
                            {on ? "✓ " : ""}{m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="rounded-lg bg-washi p-2 text-xs">
                  <div className="font-semibold">Plays this bout with</div>
                  <ul className="mt-1 space-y-0.5">{(describeSide(rules[side]).length ? describeSide(rules[side]) : ["Standard rules: 2 ippon to win"]).map((x) => <li key={x}>· {x}</li>)}</ul>
                </div>
                <div className="text-xs text-ink-soft">
                  Elo at stake: win <b className="num text-ok">{sign(s.win)}</b>, draw <b className="num">{sign(s.draw)}</b>, loss <b className="num text-shu">{sign(s.loss)}</b> (before ippon and time bonuses)
                  {flow.bet > 0 && <> · {currency}: win <b className="num">+{s.shcWin}</b>, loss <b className="num">{s.shcLoss}</b></>}
                </div>
              </div>
            );
          })}
        </div>
        {error && <p className="text-sm text-shu">{error}</p>}
        <div className="flex gap-2">
          <button className="btn" onClick={() => {
            if (flow.kind === "individual" && flow.adhoc && flow.challengeId && canSave) {
              // Take the live record off the upcoming list again (any bets are refunded).
              const fd = new FormData(); fd.set("dojo", dojo); fd.set("id", flow.challengeId); fd.set("action", "void");
              void respondChallenge(fd).catch(() => {});
              set({ step: "lineup", bout: null, challengeId: null, adhoc: false });
            } else set({ step: flow.kind === "team" ? "team" : "lineup", bout: null });
          }}>Back</button>
          <button className="btn btn-primary flex-1 justify-center py-3 text-base" onClick={() => set({ step: "bout" })}>Go to the bout{flow.challengeId ? " (betting closes at Hajime)" : ""}</button>
        </div>
      </div>
    );
  }

  // ───────── 4. Bout ─────────
  if (flow.step === "bout" && flow.bout) {
    const b = flow.bout;
    const done = (r: BoutResult) => {
      if (flow.kind === "team") {
        set({ step: "team", bout: null, teamResults: [...flow.teamResults, { red: b.red, white: b.white, label: b.label, winner: r.outcome, ippons: r.ippons, daihyosen: b.daihyosen }] });
      } else {
        const msg = `${canSave ? "Saved" : "Practice bout finished (not saved)"}: ${r.outcome === "draw" ? "draw" : `${name(r.outcome === "red" ? b.red : b.white)} wins`} ${r.ippons.red}–${r.ippons.white}.${flow.challengeId ? " Challenge closed and bets settled." : ""} Pick the next pair.`;
        set({ step: "lineup", bout: null, lastResult: msg, challengeId: null, adhoc: false });
      }
    };
    return (
      <Bout dojo={dojo} canSave={canSave} currency={currency} cfg={cfg} players={players}
        bout={b} setEvents={(fn) => setFlow((f) => (f.bout ? { ...f, bout: { ...f.bout, events: fn(f.bout.events) } } : f))}
        regulationSec={flow.regulationSec} enchoSec={flow.enchoSec ?? 0} bet={flow.bet} playedOn={flow.playedOn} eloExpected={eloE(b.red, b.white)}
        teamMatchId={flow.kind === "team" && flow.teamMatchId !== "practice" ? flow.teamMatchId : null}
        challengeId={flow.kind === "individual" ? flow.challengeId ?? null : null}
        closeBetsFor={flow.challengeId ?? null} ranked={flow.ranked ?? true}
        heading={flow.kind === "team" ? `${plan.red.name} vs ${plan.white.name} · ${b.label}` : flow.challengeId ? "Challenge bout · bets settle when you commit" : undefined}
        onDone={done} onDiscard={() => set({ step: flow.kind === "team" ? "team" : "lineup", bout: null })} />
    );
  }

  // Unknown or stale state.
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <p>Something in the saved recorder state did not match. Start again?</p>
      <button className="btn btn-primary" onClick={startOver}>Start over</button>
    </div>
  );
}

function Header({ steps, at, title, sub }: { steps: string[]; at: number; title: string; sub?: string }) {
  return (
    <div className="space-y-2">
      <Stepper steps={steps} at={at} />
      <h1 className="h-display text-3xl font-semibold sm:text-4xl">{title}</h1>
      {sub && <p className="text-sm text-ink-soft">{sub}</p>}
    </div>
  );
}
