import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtElo } from "@/lib/format";
import { balances, challengeFighters, challengeSides, fmtNum, loadDojo, loadPublicTop, standings, type Challenge, type Task } from "@/lib/data";
import { Notice, TierBadge } from "@/components/ui";
import { myPractice } from "@/lib/practiceData";
import { gachaCard, loadGacha } from "@/lib/gachaData";
import { loadEvents, typeDefOf, hostBoardLabel, type ClubEvent } from "@/lib/eventsData";
import { eventHeads, eventSpan } from "@/lib/engine/events";
import { loadTraining } from "@/lib/trainingData";
import { checkInWindow, reviewOpen } from "@/lib/engine/training";
import { clubToday } from "@/lib/engine/semester";
import { holdsSlot, isTaikai, taikaiExpired, perUnit, questSubtype, questType, unitName, MAX_ACTIVE_QUESTS } from "@/lib/engine/quests";
import { betChances, poolTotals, quoteOdds } from "@/lib/engine/betting";
import { challengeBetDamp, challengeForecast } from "@/lib/challengeEstimate";
import { CHALLENGE_KINDS, challengeKind } from "@/lib/engine/challengeKind";
import { WinBar } from "./shiai/live/shared";
import { BetForm } from "./challenges/forms";
import { CheckInButton } from "./admin/practice/forms";
import { GachaCard } from "@/components/Gacha";
import { TodoCarousel } from "@/components/TodoCarousel";
import { PickQuest } from "./quests/forms";
import { dateRange } from "./events/util";
import { LadderView, PublicLadder } from "./ladder/LadderView";

export const dynamic = "force-dynamic";

/** Member home (Sò 2026-12-16): to-do list, upcoming events, quests and the betting board. The Ladder moved to /ladder. */
export default async function Home({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  // Visitors who aren't members keep the public top 3; the read-only demo keeps the full ladder.
  if (!d.me?.memberId) {
    if (d.mode === "live") return <PublicLadder dojo={dojo} top={await loadPublicTop(dojo, 3)} signedIn={Boolean(d.me)} />;
    return <LadderView dojo={dojo} />;
  }
  const me = d.me.memberId;
  const live = d.mode === "live";
  const base = `/d/${dojo}`;
  const cur = d.dojo.currency;
  const now = new Date();
  const today = clubToday();
  const table = standings(d);
  const bal = balances(d);
  const mine = d.members.find((m) => m.id === me);
  const row = table.get(me);
  const rating = (id: string) => table.get(id)?.rating ?? d.rules.elo.defaultRating;
  const name = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? "—";
  const myBal = bal.get(me) ?? 0;
  const rankList = [...table.values()].filter((r) => r.matches > 0).sort((a, b) => b.rating - a.rating);
  const rank = rankList.findIndex((r) => r.id === me);

  const [g, ev, tr] = await Promise.all([live ? loadGacha(d) : null, loadEvents(d), mine?.bogu && live ? loadTraining(d, today) : null]);

  // ---------- To do ----------
  type Todo = { key: string; done: boolean; title: string; note?: string; action?: React.ReactNode; slide?: React.ReactNode };
  const todos: Todo[] = [];
  const practice = live ? myPractice(d, now) : null;
  if (practice?.ready && (practice.checkedIn || practice.window.open || practice.window.reason !== "not_today")) {
    const w = practice.window;
    todos.push(practice.checkedIn
      ? { key: "practice", done: true, title: "Checked in to practice", note: `Today, ${w.start}–${w.end}` }
      : w.open
        ? { key: "practice", done: false, title: "Check in to practice", note: `Open until ${w.end}`, action: <CheckInButton dojo={dojo} />,
            slide: <SlideCard band="Practice is on" title="Check in to practice" text={`Tap to check in. Open until ${w.end}. Checking in counts as activity, so your ${cur} won't decay.`}><CheckInButton dojo={dojo} big /></SlideCard> }
        : { key: "practice", done: false, title: "Practice check-in", note: w.reason === "off" ? "No practice today (off day)." : w.reason === "before" ? `Opens today at ${w.start}.` : w.reason === "after" ? "Today's practice is over." : "No practice today." });
  }
  if (g?.ready && g.rules.enabled) {
    // Gacha v2 (Sò 2026-12-16): the to-do is the daily free pull; extra pulls stay on the card.
    const freeDone = !g.rules.free.enabled || g.me.freeToday;
    const free = g.mine.find((p) => p.pulledOn === g.today && p.paid === "free");
    todos.push(freeDone
      ? { key: "gacha", done: true, title: "Free gacha pull used", note: `${free ? `${free.prizeLabel}. ` : ""}Next free pull tomorrow.` }
      : { key: "gacha", done: false, title: "Pull today's free gacha", note: "Free once a day; extra pulls cost SHC.",
          slide: <GachaCard dojo={dojo} currency={cur} {...gachaCard(g, myBal, cur)} /> });
  }
  // Special training this week (bogu only): confirm, then check in when it opens.
  if (tr?.ready) {
    for (const s of tr.sessions.filter((x) => x.status === "scheduled" && !reviewOpen(x, now)).slice(0, 2)) {
      const a = tr.attendance.find((x) => x.sessionId === s.id && x.memberId === me);
      const win = checkInWindow(s, now, tr.rules);
      const when = `${s.heldOn} ${s.startsAt.slice(0, 5)}–${s.endsAt.slice(0, 5)}`;
      if (a?.checkedInAt) todos.push({ key: `tr-${s.id}`, done: true, title: `Checked in: ${s.title}`, note: when });
      else if (win === "open") todos.push({ key: `tr-${s.id}`, done: false, title: `Check in: ${s.title}`, note: when, action: <Link href={`${base}/training`} className="btn btn-primary">Check in</Link>,
        slide: <SlideCard band="Special training" title={`Check in: ${s.title}`} text={`${when}${s.place ? ` · ${s.place}` : ""}. Check in more than ${tr.rules.lateAfterMin} minutes after the start counts as late.`}><Link href={`${base}/training`} className="btn btn-primary px-6 py-3 text-base">Check in</Link></SlideCard> });
      else if (win === "early") todos.push({ key: `tr-${s.id}`, done: !!a?.confirmedAt, title: a?.confirmedAt ? `Confirmed: ${s.title}` : `Confirm special training: ${s.title}`, note: when, action: a?.confirmedAt ? undefined : <Link href={`${base}/training`} className="btn">Confirm</Link>,
        slide: a?.confirmedAt ? undefined : <SlideCard band="Special training" title={`Confirm: ${s.title}`} text={`${when}${s.place ? ` · ${s.place}` : ""}. Confirm if you're coming; confirmed members who miss it are fined.`}><Link href={`${base}/training`} className="btn btn-primary px-6 py-3 text-base">Confirm</Link></SlideCard> });
    }
  }
  const incoming = d.challenges.filter((c) => c.status === "pending" && (c.team ? challengeFighters(c).includes(me) && !c.accepts?.[me] : c.opponent === me));
  if (incoming.length) todos.push({ key: "challenges", done: false, title: `Answer ${incoming.length} challenge${incoming.length === 1 ? "" : "s"}`, note: incoming.slice(0, 3).map((c) => `from ${name(c.challenger)}`).join(", "), action: <Link href={`${base}/challenges`} className="btn">Open</Link>,
    slide: <SlideCard band="Challenges" title={`${incoming.length} challenge${incoming.length === 1 ? "" : "s"} waiting for you`} text={incoming.slice(0, 3).map((c) => `From ${name(c.challenger)}${c.stake ? `, stake ${fmtNum(c.stake)} ${cur}` : ""}`).join(" · ")}><Link href={`${base}/challenges`} className="btn btn-primary px-6 py-3 text-base">Answer</Link></SlideCard> });
  const doneCount = todos.filter((t) => t.done).length;
  // The right-hand card (Sò 2026-12-16): one slide per thing left to do, check-in first, then gacha, then the rest.
  const PRIORITY = ["practice", "gacha"];
  const prio = (k: string) => { const i = PRIORITY.indexOf(k); return i < 0 ? PRIORITY.length : i; };
  const slides = todos.filter((t) => !t.done && t.slide).sort((a, b) => prio(a.key) - prio(b.key)).map((t) => ({ key: t.key, label: t.title, node: t.slide }));

  // ---------- Events ----------
  const endOf = (e: ClubEvent) => eventSpan(e.startsOn, e.endsOn, ev.activities.filter((a) => a.eventId === e.id));
  const events = ev.events
    .filter((e) => e.status === "published" && (endOf(e)?.end ?? Infinity) >= now.getTime())
    .slice(0, 6);

  // ---------- Quests ----------
  const task = (id: string) => d.tasks.find((t) => t.id === id);
  const myQuests = d.taskClaims.filter((c) => c.memberId === me && holdsSlot(c.status)).map((c) => ({ c, t: task(c.taskId) })).filter((x): x is { c: typeof x.c; t: Task } => !!x.t);
  const used = myQuests.filter((x) => !isTaikai(x.t)).length;
  const onMine = new Set(myQuests.map((x) => x.t.id));
  const openQuests = d.tasks
    // Expired taikai quests (tournament day over) aren't offered any more (Sò, 2026-12-16).
    .filter((t) => t.active && t.approval === "approved" && !taikaiExpired(t, today) && !onMine.has(t.id) && t.posterMember !== me && t.target !== me && (!isTaikai(t) || t.forMembers.includes(me)))
    .filter((t) => t.repeatable || !d.taskClaims.some((c) => c.taskId === t.id && c.memberId === me && c.status === "approved"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  // ---------- Betting board ----------
  const bp = d.rules.betting;
  const upcoming = d.challenges.filter((c) => c.status === "accepted" || c.status === "live").reverse().slice(0, 4);
  const kindOf = (c: Challenge) => challengeKind(c, !!c.createdBy && c.createdBy !== d.members.find((m) => m.id === c.challenger)?.profileId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-ink-soft">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Ho_Chi_Minh" })}</p>
          <h1 className="h-display text-4xl font-semibold">Welcome back, {mine?.name ?? "member"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {row && row.matches > 0 && <TierBadge tier={row.tier} />}
          {row && row.matches > 0 && <span className="card px-3 py-1.5"><b className="num">{fmtElo(row.rating)}</b> Elo{rank >= 0 ? <span className="text-ink-soft"> · #{rank + 1}</span> : null}</span>}
          <Link href={`${base}/wallet`} className="card px-3 py-1.5 hover:border-[var(--brand)]"><b className="num">{fmtNum(myBal)}</b> {cur}</Link>
          <Link href={`${base}/ladder`} className="btn">The Ladder →</Link>
        </div>
      </div>

      {!live && <Notice>Preview: the to-do list, events and betting switch on with the live club database.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* To do */}
        <section className="card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="h-display text-2xl font-semibold">Today</h2>
            {todos.length > 0 && <span className="text-sm text-ink-soft"><b className="num text-ink">{doneCount}</b> of {todos.length} done</span>}
          </div>
          {todos.length === 0 ? <p className="mt-2 text-sm text-ink-soft">Nothing to do right now.</p> : (
            <ul className="mt-3 divide-y divide-line">
              {todos.map((t) => (
                <li key={t.key} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${t.done ? "border-ok bg-ok text-white" : "border-line"}`}>{t.done ? "✓" : ""}</span>
                  <div className="min-w-0 flex-1">
                    <div className={`font-semibold ${t.done ? "text-ink-soft line-through decoration-1" : ""}`}>{t.title}</div>
                    {t.note && <div className="text-xs text-ink-soft">{t.note}</div>}
                  </div>
                  {!t.done && t.action}
                  <span className="sr-only">{t.done ? "Done" : "To do"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* What's left to do, one swipeable slide each */}
        <TodoCarousel slides={slides} empty={
          <SlideCard band="Today" title={todos.length ? "All done for today ✓" : "Nothing to do right now"} text={todos.length ? "Nice work. Check the quests and bouts below, or come back tomorrow." : "Your check-in, gacha and other to-dos show up here."} />
        } />
      </div>

      {/* Events */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="h-display text-2xl font-semibold">Upcoming &amp; ongoing events</h2>
          <Link href={`${base}/events`} className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline">All events →</Link>
        </div>
        {!ev.ready ? <p className="card p-4 text-sm text-ink-soft">Events need the live club database.</p> : events.length === 0 ? (
          <p className="card p-4 text-sm text-ink-soft">Nothing planned yet. <Link href={`${base}/events/new`} className="underline">Propose an event</Link>.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((e) => {
              const def = typeDefOf(d, e);
              const span = endOf(e);
              const ongoing = !!span && span.start <= now.getTime();
              const rs = ev.rsvps.filter((r) => r.eventId === e.id);
              const my = rs.find((r) => r.memberId === me);
              const deadlineOpen = !e.rsvpDeadline || e.rsvpDeadline >= today;
              return (
                <Link key={e.id} href={`${base}/events/${e.id}`} className="card block space-y-1 p-4 transition hover:border-[var(--brand)]">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <span className="rounded-full border border-line px-2 py-0.5">{def.emoji} {def.label}</span>
                    {ongoing && <span className="rounded-full bg-shu px-2 py-0.5 font-semibold text-white">Happening now</span>}
                    {e.mandatory && <span className="font-medium text-shu">Mandatory</span>}
                  </div>
                  <div className="h-display text-lg font-semibold leading-snug">{e.title}</div>
                  <div className="text-sm">{dateRange(e)} · Host {hostBoardLabel(e.details.hostBoard) ?? name(e.hostMember)}</div>
                  <div className="flex flex-wrap gap-x-3 text-xs text-ink-soft">
                    <span>{eventHeads(rs)} going{e.capacity ? ` of ${e.capacity}` : ""}</span>
                    {my ? <span className="font-medium text-ink">You: {my.status === "going" ? "going" : my.status === "waitlist" ? "waitlist" : my.status === "maybe" ? "maybe" : "can't go"}</span>
                      : deadlineOpen ? <span className="font-semibold text-shu">RSVP{e.rsvpDeadline ? ` by ${e.rsvpDeadline}` : ""}</span> : null}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Quests */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="h-display text-2xl font-semibold">Ongoing quests</h2>
          <Link href={`${base}/quests`} className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline">Quest board →</Link>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-4">
            <div className="flex items-baseline justify-between"><h3 className="font-semibold">Your quests</h3><span className="text-xs text-ink-soft">{used} of {MAX_ACTIVE_QUESTS} slots</span></div>
            {myQuests.length === 0 ? <p className="mt-2 text-sm text-ink-soft">You&apos;re not on a quest. Pick one from the board.</p> : (
              <ul className="mt-2 divide-y divide-line">
                {myQuests.map(({ c, t }) => <QuestRow key={c.id} t={t} cur={cur} href={`${base}/quests`} status={c.status === "pending" ? "Waiting for confirmation" : "On it"} />)}
              </ul>
            )}
          </div>
          <div className="card p-4">
            <div className="flex items-baseline justify-between gap-2"><h3 className="font-semibold">New on the board</h3>{used >= MAX_ACTIVE_QUESTS && <span className="text-xs text-ink-soft">All slots full: finish one to take another</span>}</div>
            {openQuests.length === 0 ? <p className="mt-2 text-sm text-ink-soft">No open quests right now.</p> : (
              <ul className="mt-2 divide-y divide-line">
                {openQuests.map((t) => <QuestRow key={t.id} t={t} cur={cur} href={`${base}/quests?type=${t.category}`}
                  take={live && t.category !== "bounty" && t.category !== "creative" ? <PickQuest dojo={dojo} task={t.id} compact disabled={!isTaikai(t) && used >= MAX_ACTIVE_QUESTS} /> : null} />)}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Betting board */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="h-display text-2xl font-semibold">Betting board</h2>
          <Link href={`${base}/challenges`} className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline">Challenges &amp; Bet →</Link>
        </div>
        {upcoming.length === 0 ? <p className="card p-4 text-sm text-ink-soft">No bouts open for betting right now.</p> : (
          <div className="grid gap-4 md:grid-cols-2">
            {upcoming.map((c) => {
              const f = challengeForecast(d, c, rating);
              const shares = betChances(f);
              const damp = challengeBetDamp(d, c, table);
              const odds = { red: quoteOdds(shares.red, bp, damp), white: quoteOdds(shares.white, bp, damp), draw: quoteOdds(shares.draw, bp, damp) };
              const sd = challengeSides(c, (id) => name(id));
              const bets = d.bets.filter((b) => b.challengeId === c.id);
              const pool = poolTotals(bets.map((b) => ({ id: b.id, member: b.memberId, side: b.side, amount: b.amount, odds: b.odds })));
              const myBets = bets.filter((b) => b.memberId === me);
              const myTotal = myBets.reduce((s, b) => s + b.amount, 0);
              const fighter = challengeFighters(c).includes(me);
              const k = CHALLENGE_KINDS[kindOf(c)];
              return (
                <article key={c.id} className="card space-y-3 p-4" style={{ borderLeft: `5px solid ${k.color}` }}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: k.color }}>{k.icon} {k.label}</span>
                      <div className="h-display text-xl font-semibold"><span className="text-shu">{sd.red}</span> <span className="text-ink-soft">vs</span> {sd.white}</div>
                      {!c.team && <div className="text-xs text-ink-soft">{fmtElo(rating(c.challenger))} vs {fmtElo(rating(c.opponent))}{c.ranked === false ? " · Normal" : " · Ranked"}</div>}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${c.status === "live" ? "bg-shu text-white" : "border border-line text-ink-soft"}`}>{c.status === "live" ? "On court" : "Betting open"}</span>
                  </div>
                  <WinBar f={f} redName={sd.red} whiteName={sd.white} compact />
                  {damp < 1 && <p className="text-xs font-semibold text-shu">New player in this bout (under {bp.newcomer?.minBouts} ranked bouts): odds pay {Math.round(damp * 100)}% of the usual winnings.</p>}
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">On {sd.red}</div><b className="num">{fmtNum(pool.red)}</b> <span className="text-xs">×{odds.red.toFixed(2)}</span></div>
                    <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">Draw</div><b className="num">{fmtNum(pool.draw)}</b> <span className="text-xs">×{odds.draw.toFixed(2)}</span></div>
                    <div className="rounded-lg bg-washi p-2"><div className="text-xs text-ink-soft">On {sd.white}</div><b className="num">{fmtNum(pool.white)}</b> <span className="text-xs">×{odds.white.toFixed(2)}</span></div>
                  </div>
                  {myBets.length > 0 && <p className="text-xs">Your bets: {myBets.map((b) => `${b.amount} on ${b.side === "draw" ? "a draw" : sd[b.side]}`).join(", ")}</p>}
                  {c.status === "accepted" && !fighter && bp.enabled && (
                    <BetForm dojo={dojo} challenge={c.id} redName={sd.red} whiteName={sd.white} odds={odds} chance={shares} winTax={bp.winTax} currency={cur} max={Math.max(0, Math.min(bp.maxStake - myTotal, myBal))} disabled={!live || bp.maxStake - myTotal <= 0} />
                  )}
                  {fighter && c.status === "accepted" && <p className="text-xs text-ink-soft">You&apos;re fighting in this bout, so you can&apos;t bet on it.</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function QuestRow({ t, cur, href, status, take }: { t: Task; cur: string; href: string; status?: string; take?: React.ReactNode }) {
  const ty = questType(t.category);
  const sub = questSubtype(t.category, t.subtype);
  return (
    <li className="flex items-center gap-2">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 hover:opacity-80">
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lg" style={{ background: `color-mix(in srgb, ${ty.color} 18%, transparent)` }}>{ty.icon}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{t.title}</div>
          <div className="text-xs text-ink-soft">{ty.label}{sub ? ` · ${sub}` : ""}{status ? <> · <span className="font-medium text-ink">{status}</span></> : null}</div>
        </div>
        <span className="num shrink-0 text-sm font-bold text-shu">+{fmtNum(t.reward)} <span className="text-[10px]">{cur}{perUnit(t) ? ` / ${unitName(t)}` : ""}</span></span>
      </Link>
      {take}
    </li>
  );
}

/** One slide of the home to-do card: brand band, a short line and one big action. */
function SlideCard({ band, title, text, children }: { band: string; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <section className="card flex flex-col overflow-hidden">
      <div className="brand-band px-4 py-2 text-sm font-semibold text-white">{band}</div>
      <div className="flex flex-1 flex-col justify-center gap-3 p-5">
        <p className="h-display text-xl font-semibold">{title}</p>
        {text && <p className="text-sm text-ink-soft">{text}</p>}
        {children && <div>{children}</div>}
      </div>
    </section>
  );
}
