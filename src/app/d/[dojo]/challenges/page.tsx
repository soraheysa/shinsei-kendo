import Link from "next/link";
import { notFound } from "next/navigation";
import { balances, isRecorder, loadDojo, standings, type Challenge, isListed } from "@/lib/data";
import { expectedScore } from "@/lib/engine/elo";
import { forecast } from "@/lib/engine/forecast";
import { resolveRules } from "@/lib/engine/modifiers";
import { decisiveShares, poolTotals, quoteOdds } from "@/lib/engine/betting";
import { Notice } from "@/components/ui";
import { WinBar } from "../shiai/live/shared";
import { respondChallenge, startChallenge } from "../actions";
import { BetForm, ChallengeForm, ScheduleForm } from "./forms";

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
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const rating = (id: string) => t.get(id)?.rating ?? d.rules.elo.defaultRating;
  const players = d.members.filter((m) => isListed(m) && m.id !== me && m.bogu).map((m) => ({ id: m.id, name: m.name, rating: rating(m.id) })).sort((a, b) => a.name.localeCompare(b.name));
  const everyone = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  const incoming = d.challenges.filter((c) => c.status === "pending" && c.opponent === me);
  const sent = d.challenges.filter((c) => c.status === "pending" && c.challenger === me);
  const othersPending = d.challenges.filter((c) => c.status === "pending" && c.challenger !== me && c.opponent !== me);
  const upcoming = d.challenges.filter((c) => c.status === "accepted" || c.status === "live").reverse();
  const recent = d.challenges.filter((c) => ["done", "declined", "cancelled", "void"].includes(c.status)).slice(0, 12);

  const Hidden = ({ c, action }: { c: Challenge; action?: string }) => (<><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={c.id} />{action && <input type="hidden" name="action" value={action} />}</>);
  const vs = (c: Challenge) => <><span className="text-shu">{name(c.challenger)}</span> <span className="text-ink-soft">vs</span> {name(c.opponent)}</>;
  const meta = (c: Challenge) => [c.stake ? `Stake ${c.stake} ${cur}` : "No stake", c.proposedFor ? `proposed for ${c.proposedFor}` : null].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Challenges &amp; betting</h1>
        <p className="text-ink-soft">Every member can bet on upcoming bouts, including members who aren&apos;t fighting. Bouts get here when a challenge is accepted, or when a court admin opens one for betting. Betting closes when the bout starts.</p>
      </div>
      {!live && <Notice>Preview: challenges and betting switch on once the database is connected.</Notice>}

      {incoming.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Waiting for your answer ({incoming.length})</h2>
          <ul className="mt-3 divide-y divide-line">
            {incoming.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="flex-1"><div className="font-semibold">{name(c.challenger)} challenged you</div><div className="text-sm text-ink-soft">{meta(c)}{c.message && <> · “{c.message}”</>}</div></div>
                <form action={respondChallenge}><Hidden c={c} action="decline" /><button className="btn">Decline</button></form>
                <form action={respondChallenge}><Hidden c={c} action="accept" /><button className="btn btn-primary" disabled={c.stake > (bal.get(me!) ?? 0)} title={c.stake > (bal.get(me!) ?? 0) ? `You need ${c.stake} ${cur}` : undefined}>Accept</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Upcoming bouts · bet here</h2>
        {upcoming.length === 0 && <p className="card p-4 text-sm text-ink-soft">No bouts are open for betting right now. They appear here when a challenge is accepted or a court admin opens a bout.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {upcoming.map((c) => {
            const E = expectedScore(rating(c.challenger), rating(c.opponent), d.rules.elo.scale);
            const f = forecast({ eloExpected: E, rules: resolveRules([]), secondsLeft: d.rules.elo.regulationSec });
            const shares = decisiveShares(f);
            const odds = { red: quoteOdds(shares.red, bp), white: quoteOdds(shares.white, bp) };
            const bets = d.bets.filter((b) => b.challengeId === c.id);
            const pool = poolTotals(bets.map((b) => ({ id: b.id, member: b.memberId, side: b.side, amount: b.amount, odds: b.odds })));
            const mine = bets.filter((b) => b.memberId === me);
            const myTotal = mine.reduce((s, b) => s + b.amount, 0);
            const fighter = me === c.challenger || me === c.opponent;
            return (
              <article key={c.id} className="card space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="h-display text-xl font-semibold">{vs(c)}</div>
                    <div className="text-xs text-ink-soft">{Math.round(rating(c.challenger))} vs {Math.round(rating(c.opponent))} · {meta(c)}</div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.status === "live" ? "bg-shu text-white" : "border border-line text-ink-soft"}`}>{c.status === "live" ? "On court" : "Betting open"}</span>
                </div>
                <WinBar f={f} redName={name(c.challenger)} whiteName={name(c.opponent)} compact />
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Pool on {name(c.challenger)}</div><b className="num">{pool.red} {cur}</b></div>
                  <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Pool on {name(c.opponent)}</div><b className="num">{pool.white} {cur}</b></div>
                </div>
                {mine.length > 0 && <p className="text-xs">Your bets: {mine.map((b) => `${b.amount} on ${name(b.side === "red" ? c.challenger : c.opponent)}`).join(", ")}</p>}
                {c.status === "accepted" && me && !fighter && bp.enabled && (
                  <BetForm dojo={dojo} challenge={c.id} redName={name(c.challenger)} whiteName={name(c.opponent)} odds={odds} currency={cur} max={Math.max(0, Math.min(bp.maxStake - myTotal, bal.get(me) ?? 0))} disabled={!live || bp.maxStake - myTotal <= 0} />
                )}
                {fighter && c.status === "accepted" && <p className="text-xs text-ink-soft">You are fighting in this bout, so you cannot bet on it.</p>}
                {official && (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    <form action={startChallenge}><Hidden c={c} /><button className="btn btn-primary">{c.status === "live" ? "Back to recorder" : "Start in recorder"}</button></form>
                    {c.status === "live" && <form action={respondChallenge}><Hidden c={c} action="reopen" /><button className="btn">Put back on the list</button></form>}
                    <form action={respondChallenge}><Hidden c={c} action="void" /><button className="btn">Void (refund bets)</button></form>
                  </div>
                )}
                {!official && (me === c.challenger) && c.status === "accepted" && (
                  <form action={respondChallenge}><Hidden c={c} action="cancel" /><button className="btn py-1 text-xs">Cancel challenge</button></form>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {official && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Open a bout for betting</h2>
          <p className="mb-3 text-sm text-ink-soft">For bouts planned at practice that aren&apos;t a challenge. It goes on the upcoming list below, members bet, then you start it in the recorder.</p>
          <ScheduleForm dojo={dojo} players={everyone} currency={cur} />
        </section>
      )}

      {me && !d.me?.bogu && live && (
        <Notice>You&apos;re a non-shiaisha member: you can bet on any upcoming bout below. Challenging is for bogu members.</Notice>
      )}

      {me && d.me?.bogu && (
        <section className="card p-4">
          <h2 className="h-display mb-3 text-xl font-semibold">Challenge someone</h2>
          <ChallengeForm dojo={dojo} players={players} currency={cur} balance={bal.get(me) ?? 0} disabled={!live} />
          {sent.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
              {sent.map((c) => (
                <li key={c.id} className="flex items-center gap-3">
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
          <li>If people bet on both sides, the winners split the losing side&apos;s pool in proportion to their stakes, and get their own stake back.</li>
          <li>If nobody backed the losing side, the house pays the odds shown when you bet (from the Elo estimate, {Math.round(bp.houseEdge * 100)}% house edge, capped at ×{bp.maxOdds}).</li>
          <li>Draws, cancelled and voided bouts refund every bet. Betting closes when the court admin starts the bout.</li>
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
                  <td>{vs(c)}</td>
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
