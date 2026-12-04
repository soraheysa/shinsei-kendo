import Link from "next/link";
import { notFound } from "next/navigation";
import { balances, fmtNum, holdings, isRecorder, loadDojo, standings, type Challenge, isListed, challengeFighters, challengeSides } from "@/lib/data";
import { expectedScore } from "@/lib/engine/elo";
import { forecast } from "@/lib/engine/forecast";
import { modifierCatalog, modifierForItem, resolveRules } from "@/lib/engine/modifiers";
import { betChances, poolTotals, quoteOdds } from "@/lib/engine/betting";
import { challengeForecast } from "@/lib/challengeEstimate";
import { stakeOutcome, usesFlatStake } from "@/lib/engine/stake";
import { Notice } from "@/components/ui";
import { CHALLENGE_KINDS, challengeKind, type ChallengeKind } from "@/lib/engine/challengeKind";
import { GuildPlate } from "@/components/GuildPlate";
import { plateFor } from "@/lib/plateData";
import { WinBar } from "../shiai/live/shared";
import { removeChallengeModifier, respondChallenge, startChallenge } from "../actions";
import { BetForm, ChallengeForm, ModifierForm, ScheduleForm } from "./forms";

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
  const rating = (id: string) => t.get(id)?.rating ?? d.rules.elo.defaultRating;
  // A fighter's guild plate (Sò, 2026-12-04: plates show up where you meet another member).
  const plate = (id: string) => { const p = plateFor(d, id, t); return p ? <GuildPlate p={p} dojo={dojo} size="sm" /> : null; };
  const players = d.members.filter((m) => isListed(m) && m.id !== me && m.bogu).map((m) => ({ id: m.id, name: m.name, rating: rating(m.id) })).sort((a, b) => a.name.localeCompare(b.name));
  const everyone = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  const incoming = d.challenges.filter((c) => c.status === "pending" && c.opponent === me);
  const sent = d.challenges.filter((c) => c.status === "pending" && c.challenger === me);
  const othersPending = d.challenges.filter((c) => c.status === "pending" && c.challenger !== me && c.opponent !== me);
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
  const meta = (c: Challenge) => [c.team ? `${c.team.red.players.length} vs ${c.team.white.players.length}, ${c.team.format === "kachinuki" ? "kachinuki" : "positional"}${c.team.daihyosen ? " + daihyōsen" : ""}` : c.stake ? `Stake ${fmtNum(c.stake)} ${cur}` : "No stake", c.proposedFor ? `preferred date ${c.proposedFor}` : "date to be set"].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Challenges &amp; betting</h1>
        <p className="text-ink-soft">Every member can bet on upcoming bouts, including members who aren&apos;t fighting. Bouts get here when a challenge is accepted, or when a court admin adds a practice bout. Betting closes when the bout starts.</p>
      </div>
      {!live && <Notice>Preview: challenges and betting switch on once the database is connected.</Notice>}

      {incoming.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Waiting for your answer ({incoming.length})</h2>
          <ul className="mt-3 divide-y divide-line">
            {incoming.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 pl-3" style={accent(c)}>
                <div className="w-[150px] shrink-0">{plate(c.challenger)}</div>
                <div className="min-w-[240px] flex-1 space-y-1">
                  <div className="font-semibold">{name(c.challenger)} challenged you <Kind c={c} /></div>
                  <div className="text-sm text-ink-soft">{meta(c)}{c.message && <> · “{c.message}”</>}</div>
                  <WinBar f={estimate(me!, c.challenger)} redName="You" whiteName={name(c.challenger)} compact />
                  <div className="text-xs text-ink-soft">{stakeOutcome(c.stake, stakeCfg, cur)}</div>
                </div>
                <form action={respondChallenge}><Hidden c={c} action="decline" /><button className="btn">Decline</button></form>
                <form action={respondChallenge}><Hidden c={c} action="accept" /><button className="btn btn-primary" disabled={c.stake > (bal.get(me!) ?? 0)} title={c.stake > (bal.get(me!) ?? 0) ? `You need ${c.stake} ${cur}` : undefined}>Accept</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Upcoming bouts · bet here</h2>
        <div className="flex flex-wrap gap-2">{(Object.keys(CHALLENGE_KINDS) as ChallengeKind[]).map((k) => <Kind key={k} k={k} />)}</div>
        {upcoming.length === 0 && <p className="card p-4 text-sm text-ink-soft">No upcoming bouts right now. They appear here when a challenge is accepted or a court admin adds a practice bout.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {upcoming.map((c) => {
            const f = challengeForecast(d, c, rating);
            const shares = betChances(f);
            const odds = { red: quoteOdds(shares.red, bp), white: quoteOdds(shares.white, bp), draw: quoteOdds(shares.draw, bp) };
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
                    <Kind c={c} />
                    <div className="h-display text-xl font-semibold">{vs(c)}</div>
                    <div className="text-xs text-ink-soft">{c.team ? meta(c) : <>{Math.round(rating(c.challenger))} vs {Math.round(rating(c.opponent))} · {meta(c)}</>}</div>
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
                      <ol key={sde} className="list-decimal pl-4">{c.team![sde].players.map((id) => <li key={id}>{name(id)} <span className="text-ink-soft">{Math.round(rating(id))}</span></li>)}</ol>
                    ))}
                  </div>
                )}
                <WinBar f={f} redName={sd.red} whiteName={sd.white} compact />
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

      {official && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Add a practice bout</h2>
          <p className="mb-3 text-sm text-ink-soft">For pairings you set at practice that nobody challenged for. It joins the upcoming list above so members can bet on it, then you start it in the recorder like a challenge.</p>
          <ScheduleForm dojo={dojo} players={everyone} currency={cur} />
        </section>
      )}

      {me && !d.me?.bogu && live && (
        <Notice>You&apos;re a non-shiaisha member: you can bet on any upcoming bout below. Challenging is for bogu members.</Notice>
      )}

      {me && d.me?.bogu && (
        <section className="card p-4">
          <h2 className="h-display mb-3 text-xl font-semibold">Challenge someone</h2>
          <ChallengeForm dojo={dojo} players={players} currency={cur} balance={bal.get(me) ?? 0} disabled={!live} myName={name(me)} myRating={rating(me)} est={est} stakeCfg={stakeCfg} />
          {sent.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
              {sent.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3">
                  <Kind c={c} />
                  <span className="flex-1">Waiting for <b>{name(c.opponent)}</b> · {meta(c)}</span>
                  <form action={respondChallenge}><Hidden c={c} action="cancel" /><button className="btn py-1 text-xs">Cancel</button></form>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card p-4 text-sm">
        <h2 className="h-display text-xl font-semibold">How betting works</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
          <li>Any member except the two fighters can bet, up to {bp.maxStake} {cur} per bout. Your stake is held by the club until the result.</li>
          <li>You bet against the house. The odds come from the win chance of the side you back (odds = 1 ÷ chance, capped at ×{bp.maxOdds}) and are fixed when you bet. Example: a 25% underdog pays ×4.</li>
          <li>If your side wins you get your stake back plus the winnings, minus {Math.round(bp.winTax * 100)}% tax on the winnings. Example: 20 {cur} at ×4 wins 60, tax {Math.round(60 * bp.winTax)}, you get {20 + 60 - Math.round(60 * bp.winTax)} back.</li>
          <li>You can also bet on a draw, priced from the draw chance. If the bout is drawn, draw bets win and bets on either side are refunded; otherwise draw bets lose.</li>
          <li>Cancelled and voided bouts refund every bet. Betting closes when the court admin starts the bout.</li>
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
                  <td className="text-right">{c.matchId && <Link className="underline" href={`/d/${dojo}/shiai`}>Bout</Link>}</td>
                </tr>
              );
            })}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
