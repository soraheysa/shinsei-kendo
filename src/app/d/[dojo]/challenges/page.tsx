import { fmtElo } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { balances, can, fmtNum, holdings, isRecorder, loadDojo, standings, type Challenge, isListed, challengeFighters, challengeSides } from "@/lib/data";
import { expectedScore } from "@/lib/engine/elo";
import { forecast } from "@/lib/engine/forecast";
import { modifierCatalog, modifierForItem, resolveRules } from "@/lib/engine/modifiers";
import { betChances, poolTotals, quoteOdds } from "@/lib/engine/betting";
import { challengeBetDamp, challengeForecast } from "@/lib/challengeEstimate";
import { stakeOutcome, usesFlatStake } from "@/lib/engine/stake";
import { Notice } from "@/components/ui";
import { CHALLENGE_KINDS, challengeKind, type ChallengeKind } from "@/lib/engine/challengeKind";
import { GuildPlate } from "@/components/GuildPlate";
import { plateFor } from "@/lib/plateData";
import { WinBar } from "../shiai/live/shared";
import { leaveQueue, removeChallengeModifier, respondChallenge, setOpenForChallenge, startChallenge } from "../actions";
import { BetForm, ModifierForm } from "./forms";
import { MatchMaker } from "./MatchMaker";
import { BoutNote } from "../shiai/BoutNote";

export default async function Challenges({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const live = d.mode === "live";
  const me = d.me?.memberId ?? null;
  const official = isRecorder(d.me);
  const t = standings(d);
  const bal = balances(d);
  const cur = d.dojo.currency;
  const bp = d.rules.betting;
  const est = { scale: d.rules.elo.scale, regulationSec: d.rules.elo.regulationSec };
  const stakeCfg = { flat: usesFlatStake(d.rules.shc, new Date().toISOString().slice(0, 10)), winTax: d.rules.shc.winTax ?? 0 };
  const estimate = (a: string, b: string) => forecast({ eloExpected: expectedScore(rating(a), rating(b), est.scale), rules: resolveRules([]), secondsLeft: est.regulationSec });
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  // BoT and above add coach notes to finished bouts (Sò 2026-12-11).
  const coachNotes = d.mode === "live" && can(d.me, "grade");
  const rating = (id: string) => t.get(id)?.rating ?? d.rules.elo.defaultRating;
  // A fighter's guild plate (Sò, 2026-12-04: plates show up where you meet another member).
  const plate = (id: string) => { const p = plateFor(d, id, t); return p ? <GuildPlate p={p} dojo={dojo} size="sm" /> : null; };
  const players = d.members.filter((m) => isListed(m) && m.id !== me && m.bogu).map((m) => ({ id: m.id, name: m.name, rating: rating(m.id) })).sort((a, b) => a.name.localeCompare(b.name));
  const everyone = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  // Team challenges (Sò, 2026-12-04): every invited player answers; the one who sent it has already accepted.
  const waitsOnMe = (c: Challenge) => c.status === "pending" && !!me && (c.team ? challengeFighters(c).includes(me) && !c.accepts?.[me] : c.opponent === me);
  const incoming = d.challenges.filter(waitsOnMe);
  const sent = d.challenges.filter((c) => c.status === "pending" && !!me && !waitsOnMe(c) && (c.team ? challengeFighters(c).includes(me) : c.challenger === me));
  const othersPending = d.challenges.filter((c) => c.status === "pending" && !(me && challengeFighters(c).includes(me)));
  const myQueues = d.queue.filter((q) => q.memberId === me);
  const queueSize = (q: (typeof d.queue)[number]) => new Set(d.queue.filter((x) => x.ranked === q.ranked && x.format === q.format && x.stake === q.stake && ((x.teamSize === q.teamSize && x.vsSize === q.vsSize) || (x.teamSize === q.vsSize && x.vsSize === q.teamSize))).map((x) => x.memberId)).size;
  const myMember = d.members.find((m) => m.id === me);
  const rankTag = (c: Challenge) => <span className={`rounded-full border px-1.5 text-[11px] font-semibold ${c.ranked === false ? "border-[#1D6FB8] text-[#1D6FB8]" : "border-shu text-shu"}`}>{c.ranked === false ? "Normal · no Elo" : "Ranked"}</span>;
  const upcoming = d.challenges.filter((c) => c.status === "accepted" || c.status === "live").reverse();
  const owned = me ? holdings(d, me).filter((h) => h.qty > 0).flatMap((h) => { const m = modifierForItem(h.name, modifierCatalog(d.rules).defs); return m ? [{ key: h.itemId ?? h.name, label: `${h.name} (${m.kind})`, qty: h.qty }] : []; }) : [];
  const modLabel = (key: string) => modifierCatalog(d.rules).defs.find((x) => x.key === key);
  const recent = d.challenges.filter((c) => ["done", "declined", "cancelled", "void"].includes(c.status)).slice(0, 12);

  // Each type of challenge has its own colour (Sò, 2026-12-04).
  const kindOf = (c: Challenge) => challengeKind(c, !!c.createdBy && c.createdBy !== d.members.find((m) => m.id === c.challenger)?.profileId);
  const Kind = ({ c, k = c ? kindOf(c) : "friendly" }: { c?: Challenge; k?: ChallengeKind }) => (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold text-white" style={{ background: CHALLENGE_KINDS[k].color }}>{CHALLENGE_KINDS[k].icon} {CHALLENGE_KINDS[k].label}</span>
  );
  const accent = (c: Challenge) => ({ borderLeft: `5px solid ${CHALLENGE_KINDS[kindOf(c)].color}` });
  const Hidden = ({ c, action }: { c: Challenge; action?: string }) => (<><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={c.id} />{action && <input type="hidden" name="action" value={action} />}</>);
  const vs = (c: Challenge) => { const sd = challengeSides(c, name); return <><span className="text-shu">{sd.red}</span> <span className="text-ink-soft">vs</span> {sd.white}</>; };
  const poolOf = (c: Challenge) => c.pool ? c.team!.red.players.reduce((s, id) => s + (c.pool![id] ?? 0), 0) : 0;
  const meta = (c: Challenge) => [c.team ? `${c.team.red.players.length} vs ${c.team.white.players.length}, ${c.team.format === "kachinuki" ? "kachinuki" : "positional"}${c.team.daihyosen ? " + daihyōsen" : ""}${poolOf(c) ? `, pool ${fmtNum(poolOf(c))} ${cur} a side` : ""}` : c.stake ? `Stake ${fmtNum(c.stake)} ${cur}` : "No stake", c.proposedFor ? `preferred date ${c.proposedFor}` : "date to be set"].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Challenges &amp; betting</h1>
        <p className="text-ink-soft">Every member can bet on upcoming bouts, including members who aren&apos;t fighting. Bouts get here when a challenge is accepted, the queue makes a match, or a recorder opens a new record. Betting closes when the bout starts.</p>
      </div>
      {!live && <Notice>Preview: challenges and betting switch on once the database is connected.</Notice>}

      {me && d.me?.bogu && (
        <section className="card space-y-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="h-display text-2xl font-semibold">Find a match</h2>
              <p className="text-sm text-ink-soft">Pick Ranked or Normal, then Individual or Team, then let the queue match you or choose who you fight.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {([["ranked", "Open for Ranked", !!myMember?.openForChallenge], ["normal", "Open for Normal", !!myMember?.openForNormal]] as const).map(([kind, label, on]) => (
                <form key={kind} action={setOpenForChallenge}>
                  <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="on" value={on ? "0" : "1"} />
                  <button className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-ok bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "border-line text-ink-soft"}`} disabled={!live} role="switch" aria-checked={on}
                    title={on ? "On: incoming challenges of this kind are accepted automatically (if you can cover the stake). Tap to turn off." : "Turn on to accept every incoming challenge of this kind automatically."}>
                    <span className={`inline-block h-4 w-7 rounded-full p-0.5 transition ${on ? "bg-ok" : "bg-line"}`}><span className={`block h-3 w-3 rounded-full bg-white transition ${on ? "translate-x-3" : ""}`} /></span>
                    {label}
                  </button>
                </form>
              ))}
            </div>
          </div>
          <MatchMaker dojo={dojo} me={me} myName={name(me)} myRating={rating(me)} players={players} currency={cur} balance={bal.get(me) ?? 0} disabled={!live} est={est} stakeCfg={stakeCfg} />
          {(myQueues.length > 0 || sent.length > 0) && (
            <ul className="space-y-2 border-t border-line pt-3 text-sm">
              {myQueues.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full bg-washi px-2 py-0.5 text-xs font-semibold">⏳ In queue</span>
                  <span className="flex-1">{q.ranked ? "Ranked" : "Normal"} {q.format === "team" ? `${q.teamSize} vs ${q.vsSize}` : "1 vs 1"}{q.stake ? ` · ${q.stake} ${cur}${q.format === "team" ? " each" : ""}` : ""} · {q.pairing === "random" ? "random pairing" : "closest Elo"} · {queueSize(q)} waiting{q.format === "team" ? ` of ${q.teamSize + q.vsSize} needed` : ""}</span>
                  <form action={leaveQueue}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={q.id} /><button className="btn py-1 text-xs">Leave</button></form>
                </li>
              ))}
              {sent.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3">
                  <Kind c={c} /> {rankTag(c)}
                  <span className="flex-1">{c.team ? <>Waiting for {challengeFighters(c).filter((id) => !c.accepts?.[id]).map(name).join(", ")}</> : <>Waiting for <b>{name(c.opponent)}</b></>} · {meta(c)}</span>
                  {(c.challenger === me || (c.team && d.me?.profileId === c.createdBy)) && <form action={respondChallenge}><Hidden c={c} action="cancel" /><button className="btn py-1 text-xs">Cancel</button></form>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {incoming.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Waiting for your answer ({incoming.length})</h2>
          <ul className="mt-3 divide-y divide-line">
            {incoming.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 pl-3" style={accent(c)}>
                {c.team ? (
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <div className="font-semibold">{vs(c)} <Kind c={c} /> {rankTag(c)}</div>
                    <div className="text-sm text-ink-soft">{meta(c)} · your share {c.pool?.[me!] ?? 0} {cur}{c.message && <> · “{c.message}”</>}</div>
                    <div className="text-xs text-ink-soft">Accepted so far: {challengeFighters(c).filter((id) => c.accepts?.[id]).map(name).join(", ") || "nobody"}</div>
                  </div>
                ) : (<>
                  <div className="w-[150px] shrink-0">{plate(c.challenger)}</div>
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <div className="font-semibold">{name(c.challenger)} challenged you <Kind c={c} /> {rankTag(c)}</div>
                    <div className="text-sm text-ink-soft">{meta(c)}{c.message && <> · “{c.message}”</>}</div>
                    <WinBar f={estimate(me!, c.challenger)} redName="You" whiteName={name(c.challenger)} compact />
                    <div className="text-xs text-ink-soft">{stakeOutcome(c.stake, stakeCfg, cur)}</div>
                  </div>
                </>)}
                <form action={respondChallenge}><Hidden c={c} action="decline" /><button className="btn">Decline</button></form>
                {(() => { const need = c.team ? c.pool?.[me!] ?? 0 : c.stake; const short = need > (bal.get(me!) ?? 0); return (
                  <form action={respondChallenge}><Hidden c={c} action="accept" /><button className="btn btn-primary" disabled={short} title={short ? `You need ${need} ${cur}` : undefined}>Accept</button></form>
                ); })()}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Upcoming bouts · bet here</h2>
        <div className="flex flex-wrap gap-2">{(Object.keys(CHALLENGE_KINDS) as ChallengeKind[]).map((k) => <Kind key={k} k={k} />)}</div>
        {upcoming.length === 0 && <p className="card p-4 text-sm text-ink-soft">No upcoming bouts right now. They appear here when a challenge is accepted, the queue makes a match, or a recorder opens a new record.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {upcoming.map((c) => {
            const f = challengeForecast(d, c, rating);
            const shares = betChances(f);
            const damp = challengeBetDamp(d, c, t);
            const odds = { red: quoteOdds(shares.red, bp, damp), white: quoteOdds(shares.white, bp, damp), draw: quoteOdds(shares.draw, bp, damp) };
            const sd = challengeSides(c, name);
            const bets = d.bets.filter((b) => b.challengeId === c.id);
            const pool = poolTotals(bets.map((b) => ({ id: b.id, member: b.memberId, side: b.side, amount: b.amount, odds: b.odds })));
            const mine = bets.filter((b) => b.memberId === me);
            const myTotal = mine.reduce((s, b) => s + b.amount, 0);
            const fighter = !!me && challengeFighters(c).includes(me);
            return (
              <article key={c.id} className="card space-y-3 p-4" style={accent(c)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Kind c={c} /> {rankTag(c)}
                    <div className="h-display text-xl font-semibold">{vs(c)}</div>
                    <div className="text-xs text-ink-soft">{c.team ? meta(c) : <>{fmtElo(rating(c.challenger))} vs {fmtElo(rating(c.opponent))} · {meta(c)}</>}</div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.status === "live" ? "bg-shu text-white" : "border border-line text-ink-soft"}`}>{c.status === "live" ? "On court" : "Betting open"}</span>
                </div>
                {!c.team && (
                  <div className="grid grid-cols-2 justify-items-center gap-2">
                    {plate(c.challenger)}
                    {plate(c.opponent)}
                  </div>
                )}
                {c.team && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(["red", "white"] as const).map((sde) => (
                      <ol key={sde} className="list-decimal pl-4">{c.team![sde].players.map((id) => <li key={id}>{name(id)} <span className="text-ink-soft">{fmtElo(rating(id))}</span></li>)}</ol>
                    ))}
                  </div>
                )}
                <WinBar f={f} redName={sd.red} whiteName={sd.white} compact />
                {damp < 1 && <p className="text-xs font-semibold text-shu">New player in this bout (under {bp.newcomer?.minBouts} ranked bouts): odds pay {Math.round(damp * 100)}% of the usual winnings.</p>}
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Bet on {sd.red}</div><b className="num">{fmtNum(pool.red)} {cur}</b></div>
                  <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Bet on a draw</div><b className="num">{fmtNum(pool.draw)} {cur}</b></div>
                  <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Bet on {sd.white}</div><b className="num">{fmtNum(pool.white)} {cur}</b></div>
                </div>
                {c.stake > 0 && <p className="text-xs text-ink-soft">Fighters&apos; stake: {stakeOutcome(c.stake, stakeCfg, cur)}</p>}
                {mine.length > 0 && <p className="text-xs">Your bets: {mine.map((b) => `${b.amount} on ${b.side === "draw" ? "a draw" : sd[b.side]}`).join(", ")}</p>}
                {c.status === "accepted" && me && !fighter && bp.enabled && (
                  <BetForm dojo={dojo} challenge={c.id} redName={sd.red} whiteName={sd.white} odds={odds} chance={shares} winTax={bp.winTax} currency={cur} max={Math.max(0, Math.min(bp.maxStake - myTotal, bal.get(me) ?? 0))} disabled={!live || bp.maxStake - myTotal <= 0} />
                )}
                {(c.modifiers ?? []).length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {c.modifiers!.map((x, i) => {
                      const def = modLabel(x.key);
                      return (
                        <li key={i} className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full border px-1.5 ${def?.kind === "nerf" ? "border-shu text-shu" : "border-ok text-ok"}`}>{def?.kind ?? "modifier"}</span>
                          <span>{name(x.by)}: {def?.label ?? x.item}{def?.kind === "nerf" ? ` on ${name(x.by === c.challenger ? c.opponent : c.challenger)}` : ""}</span>
                          {x.by === me && c.status === "accepted" && (
                            <form action={removeChallengeModifier}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="challenge" value={c.id} /><input type="hidden" name="index" value={i} /><button className="underline text-ink-soft">take back</button></form>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {fighter && c.status === "accepted" && !c.team && live && <ModifierForm dojo={dojo} challenge={c.id} owned={owned} />}
                {fighter && c.status === "accepted" && <p className="text-xs text-ink-soft">You are fighting in this bout, so you cannot bet on it.</p>}
                {official && (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    <form action={startChallenge}><Hidden c={c} /><button className="btn btn-primary">{c.status === "live" ? "Back to recorder" : "Start in recorder"}</button></form>
                    {c.status === "live" && <form action={respondChallenge}><Hidden c={c} action="reopen" /><button className="btn">Put back on the list</button></form>}
                    <form action={respondChallenge}><Hidden c={c} action="void" /><button className="btn">Void (refund bets)</button></form>
                  </div>
                )}
                {!official && !c.team && (me === c.challenger) && c.status === "accepted" && (
                  <form action={respondChallenge}><Hidden c={c} action="cancel" /><button className="btn py-1 text-xs">Cancel challenge</button></form>
                )}
              </article>
            );
          })}
        </div>
      </section>


      {me && !d.me?.bogu && live && (
        <Notice>You&apos;re a non-shiaisha member: you can bet on any upcoming bout below. Challenging is for bogu members.</Notice>
      )}

      <section className="card p-4 text-sm">
        <h2 className="h-display text-xl font-semibold">How betting works</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
          <li>Any member except the two fighters can bet, up to {bp.maxStake} {cur} per bout. Your stake is held by the club until the result.</li>
          <li>You bet against the house. The odds come from the win chance of the side you back (odds = 1 ÷ chance, capped at ×{bp.maxOdds}) and are fixed when you bet. Example: a 25% underdog pays ×4.</li>
          {bp.newcomer && bp.newcomer.factor < 1 && <li>New players: if anyone in the bout has fewer than {bp.newcomer.minBouts} ranked bouts, their rating is still a guess, so the winnings part of every odd on that bout is cut to {Math.round(bp.newcomer.factor * 100)}%. Example: ×4 becomes ×{(1 + 3 * bp.newcomer.factor).toFixed(2)}.</li>}
          <li>If your side wins you get your stake back plus the winnings, minus {Math.round(bp.winTax * 100)}% tax on the winnings. Example: 20 {cur} at ×4 wins 60, tax {Math.round(60 * bp.winTax)}, you get {20 + 60 - Math.round(60 * bp.winTax)} back.</li>
          <li>You can also bet on a draw, priced from the draw chance. If the bout is drawn, draw bets win and bets on either side are refunded; otherwise draw bets lose.</li>
          <li>Cancelled and voided bouts refund every bet. Betting stays open until hajime, when the recorder starts the clock.</li>
          <li>Ranked matches move Elo and need at least 10 {cur} (per player in a team). Normal matches don&apos;t move Elo and the stake is optional.</li>
          <li>Team matches: each player puts in a share and both pools must match. The losing team pays its shares; each winner gets their share minus {Math.round((d.rules.shc.winTax ?? 0) * 100)}% tax.</li>
          <li>The two fighters&apos; own stake is separate: the loser pays it, the winner gets it minus {Math.round((d.rules.shc.winTax ?? 0) * 100)}% tax.</li>
        </ul>
      </section>

      {(othersPending.length > 0 || recent.length > 0) && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Recent</h2>
          <table className="tbl mt-2"><tbody>
            {[...othersPending, ...recent].map((c) => {
              const m = c.matchId ? d.matches.find((x) => x.id === c.matchId) : null;
              return (
                <tr key={c.id}>
                  <td><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: CHALLENGE_KINDS[kindOf(c)].color }} title={CHALLENGE_KINDS[kindOf(c)].label} />{vs(c)}</td>
                  <td className="text-ink-soft">{c.status === "done" ? (m ? (m.outcome === "draw" ? "Draw" : `${name(m.outcome === "white" ? m.white : m.red)} won`) : "Done") : c.status === "pending" ? "Waiting for answer" : c.status[0].toUpperCase() + c.status.slice(1)}</td>
                  <td className="whitespace-nowrap text-right">{c.matchId && <Link className="underline" href={`/d/${dojo}/shiai`}>Bout</Link>}{m && coachNotes && <span className="ml-3"><BoutNote dojo={dojo} matchId={m.id} red={name(m.red)} white={name(m.white)} label={`${name(m.red)} vs ${name(m.white)} · ${m.playedOn}`} /></span>}</td>
                </tr>
              );
            })}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
