import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum, isListed, loadDojo } from "@/lib/data";
import { Notice, Stat } from "@/components/ui";
import { KIND_LABELS, canSeeTransactions, vnDate } from "@/lib/transactionsData";
import { ACTION_LABEL, addDays, dashboard, type ActionKind, type DashAction } from "@/lib/engine/dashboard";
import { clubToday, currentSemester, sortSemesters } from "@/lib/engine/semester";

const PERIODS: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["sem", "This semester"], ["all", "All time"]];
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 && x > 0 ? 1 : 0)}%`;
const n1 = (x: number) => fmtNum(Math.round(x * 10) / 10);

/** Admin activity dashboard (Sò 2026-12-16): SHC volume, money flow, wealth spread, earnings and who is active. */
export default async function Dashboard({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ p?: string; all?: string }> }) {
  const { dojo } = await params;
  const sp = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!canSeeTransactions(d)) return <Notice tone="warn">The activity dashboard is for the owner, admins and the Executive Management Board.</Notice>;
  const cur = d.dojo.currency;
  const today = clubToday();
  const sem = currentSemester(sortSemesters(d.rules.semesters ?? []), today);
  const p = PERIODS.some(([k]) => k === sp.p) ? sp.p! : "30";
  const from = p === "all" ? null : p === "sem" ? (sem?.startsOn ?? addDays(today, -29)) : addDays(today, -(Number(p) - 1));

  const people = d.members.filter(isListed);
  const wallets = new Set(d.members.filter((m) => m.isBank).map((m) => m.id));
  const actions: DashAction[] = [];
  const add = (memberId: string, at: string | null | undefined, kind: ActionKind, vn = true) => { if (at) actions.push({ memberId, on: vn && at.length > 10 ? vnDate(at) : at.slice(0, 10), kind }); };
  for (const m of d.matches) { add(m.red, m.playedOn, "bout", false); add(m.white, m.playedOn, "bout", false); }
  for (const c of d.taskClaims) add(c.memberId, c.doneAt ?? c.createdAt, "quest");
  for (const c of d.practiceCheckIns ?? []) add(c.memberId, c.on, "practice", false);
  for (const c of d.trainingCheckIns) add(c.memberId, c.at, "training");
  for (const c of d.eventCheckIns) add(c.memberId, c.at, "event");
  for (const b of d.bets) add(b.memberId, b.createdAt, "bet");
  for (const l of d.ledger) {
    if (!l.from || wallets.has(l.from)) continue;
    const k: ActionKind | null = l.kind === "gacha" ? "gacha" : l.kind === "purchase" ? "market" : l.kind === "transfer" ? "transfer" : null;
    if (k) add(l.from, l.createdAt, k);
  }
  const moves = d.ledger.map((l) => ({ from: l.from, to: l.to, amount: l.amount, kind: l.kind, on: vnDate(l.createdAt) }));
  const x = dashboard({ moves, wallets, people, actions, from, to: today, today, decayAfter: d.rules.shc.decay?.graceDays ?? 14 });

  const nameOf = new Map(d.members.map((m) => [m.id, m]));
  const maxKind = Math.max(1, ...x.byKind.map((k) => k.amount));
  const maxMix = Math.max(1, ...x.activity.mix.map((k) => k.n));
  const showAll = sp.all === "1";
  const ranking = showAll ? x.ranking : x.ranking.slice(0, 15);
  const flowTotal = Math.max(1, x.flows.faucet + x.flows.sink + x.flows.p2p);
  const label = PERIODS.find(([k]) => k === p)![1];
  const href = (q: Record<string, string>) => `?${new URLSearchParams({ p, ...(showAll ? { all: "1" } : {}), ...q })}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Activity dashboard</h1>
        <p className="text-ink-soft">How the club economy and activity are doing. {from ? <>From <b>{from}</b> to <b>{today}</b> (Vietnam dates)</> : <>All time to <b>{today}</b></>}. Owner, admins and the EMB.</p>
        <nav aria-label="Period" className="mt-3 flex flex-wrap gap-2 text-sm">
          {PERIODS.map(([k, l]) => (
            <Link key={k} href={href({ p: k })} className={`rounded-full border px-3 py-1 ${k === p ? "border-brand bg-brand text-white" : "border-line hover:bg-washi"}`}>{l}{k === "sem" && !sem ? " (none set)" : ""}</Link>
          ))}
          <Link href={`/d/${dojo}/admin/transactions`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Transaction history →</Link>
        </nav>
      </div>

      <section aria-label="Headline numbers" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`${cur} volume`} value={fmtNum(x.volume.total)} hint={`${fmtNum(x.volume.count)} transactions · ${n1(x.volume.avgPerDay)}/day${x.volume.change !== null ? ` · ${x.volume.change >= 0 ? "+" : ""}${pct(x.volume.change)} vs previous ${x.span} days` : ""}`} />
        <Stat label="Active members" value={<>{x.activity.activeInWin}<span className="text-base text-ink-soft"> / {x.activity.members}</span></>} hint={`did something in ${label.toLowerCase()} · ${n1(x.activity.avgDailyActive)} a day on average`} />
        <Stat label={`Average earned`} value={`${n1(x.earnings.avgPerMember)} ${cur}`} hint={`per member · ${n1(x.earnings.avgPerActive)} per active member · median ${n1(x.earnings.median)} among ${x.earnings.earners} earners`} />
        <Stat label={`${cur} in members' hands`} value={fmtNum(x.supply.circulating)} hint={`median balance ${n1(x.wealth.median)} · average ${n1(x.wealth.mean)}`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Bars title={`Daily ${cur} volume`} unit={cur} rows={x.series.map((s) => ({ on: s.on, v: s.amount, sub: `${s.count} transactions` }))} />
        <Bars title="Daily active members" unit="members" rows={x.series.map((s) => ({ on: s.on, v: s.active }))} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="h-display text-xl font-semibold">Volume by type</h2>
          <p className="text-xs text-ink-soft">Where {cur} moved. Click a type to see its transactions.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {x.byKind.map((k) => (
              <li key={k.kind} title={`${fmtNum(k.amount)} ${cur} in ${k.count} transactions`}>
                <div className="flex justify-between gap-2"><Link className="hover:underline" href={`/d/${dojo}/admin/transactions?${new URLSearchParams({ kind: k.kind, ...(from ? { from } : {}) })}`}>{KIND_LABELS[k.kind] ?? k.kind}</Link><span className="num">{fmtNum(k.amount)} <span className="text-ink-soft">· {k.count}</span></span></div>
                <div className="mt-1 h-2 rounded bg-washi"><div className="h-2 rounded bg-brand" style={{ width: `${(k.amount / maxKind) * 100}%` }} /></div>
              </li>
            ))}
            {!x.byKind.length && <li className="text-ink-soft">No transactions in this period.</li>}
          </ul>
        </div>

        <div className="card space-y-4 p-4">
          <div>
            <h2 className="h-display text-xl font-semibold">Money flow</h2>
            <p className="text-xs text-ink-soft">Faucets = the bank, board wallets or new {cur} paying members. Sinks = members paying the bank or wallets, or {cur} burned (decay, wipe). Member to member = stakes and transfers.</p>
          </div>
          <div className="flex h-3 overflow-hidden rounded" aria-hidden>
            <div className="bg-ok" style={{ width: `${(x.flows.faucet / flowTotal) * 100}%` }} />
            <div className="ml-0.5 bg-shu" style={{ width: `${(x.flows.sink / flowTotal) * 100}%` }} />
            <div className="ml-0.5 bg-ai" style={{ width: `${(x.flows.p2p / flowTotal) * 100}%` }} />
          </div>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div><dt className="flex items-center gap-1 text-xs text-ink-soft"><span className="inline-block h-2 w-2 rounded-full bg-ok" />Faucets</dt><dd className="num font-semibold">{fmtNum(x.flows.faucet)}</dd></div>
            <div><dt className="flex items-center gap-1 text-xs text-ink-soft"><span className="inline-block h-2 w-2 rounded-full bg-shu" />Sinks</dt><dd className="num font-semibold">{fmtNum(x.flows.sink)}</dd></div>
            <div><dt className="flex items-center gap-1 text-xs text-ink-soft"><span className="inline-block h-2 w-2 rounded-full bg-ai" />Member to member</dt><dd className="num font-semibold">{fmtNum(x.flows.p2p)}</dd></div>
          </dl>
          <p className="text-sm">Net into members&apos; hands: <b className={`num ${x.flows.faucet - x.flows.sink >= 0 ? "text-ok" : "text-shu"}`}>{x.flows.faucet - x.flows.sink >= 0 ? "+" : ""}{fmtNum(x.flows.faucet - x.flows.sink)}</b> {cur}
            {" "}· newly created {fmtNum(x.flows.minted)} · burned {fmtNum(x.flows.burned)}</p>
          <div>
            <h3 className="text-sm font-semibold">Wallet balances</h3>
            <ul className="mt-1 text-sm">{x.supply.wallets.map((w) => <li key={w.id} className="flex justify-between"><span className="text-ai">{nameOf.get(w.id)?.name ?? w.id}</span><span className="num">{fmtNum(w.balance)}</span></li>)}</ul>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="h-display text-xl font-semibold">Wealth spread</h2>
          <p className="text-xs text-ink-soft">Balances of listed members at the end of the period.</p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-ink-soft">Top 10% hold</dt><dd className="num text-xl font-semibold">{pct(x.wealth.top10)}</dd></div>
            <div><dt className="text-xs text-ink-soft" title="0 = everyone holds the same, 1 = one member holds everything">Inequality (Gini)</dt><dd className="num text-xl font-semibold">{x.wealth.gini.toFixed(2)}</dd></div>
            <div><dt className="text-xs text-ink-soft">Median balance</dt><dd className="num text-xl font-semibold">{n1(x.wealth.median)}</dd></div>
            <div><dt className="text-xs text-ink-soft">Average net per member</dt><dd className="num text-xl font-semibold">{x.earnings.avgNet >= 0 ? "+" : ""}{n1(x.earnings.avgNet)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-ink-soft">Gini above 0.5 or the top 10% holding over half means a few members own most of the {cur}: a sign to tune taxes, income or prizes.</p>
        </div>

        <div className="card p-4">
          <h2 className="h-display text-xl font-semibold">Engagement</h2>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
            {([["Last 7 days", x.activity.active7], ["Last 14 days", x.activity.active14], ["Last 30 days", x.activity.active30]] as const).map(([l, v]) => (
              <div key={l}><dt className="text-xs text-ink-soft">{l}</dt><dd className="num text-xl font-semibold">{v}</dd><dd className="text-xs text-ink-soft">{x.activity.members ? pct(v / x.activity.members) : "0%"} of members</dd></div>
            ))}
          </dl>
          <h3 className="mt-4 text-sm font-semibold">What members did ({label.toLowerCase()})</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {x.activity.mix.map((m) => (
              <li key={m.kind} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-2">
                <span>{ACTION_LABEL[m.kind]}</span>
                <div className="h-2 rounded bg-washi"><div className="h-2 rounded bg-brand" style={{ width: `${(m.n / maxMix) * 100}%` }} /></div>
                <span className="num text-right">{fmtNum(m.n)}</span>
              </li>
            ))}
            {!x.activity.mix.length && <li className="text-ink-soft">Nothing yet.</li>}
          </ul>
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="h-display text-xl font-semibold">Lifetime value</h2>
            <p className="text-xs text-ink-soft">Everything a member has earned since joining (stakes, bets, quests, income, gacha prizes, grants…), whatever period is picked above. Opening balances are not counted. Lifetime spent and net are on hover.</p>
          </div>
          <p className="text-sm">Average <b className="num">{n1(x.lifetime.avg)}</b> {cur} · median <b className="num">{n1(x.lifetime.median)}</b></p>
        </div>
        <ol className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {x.lifetime.top.map((r, i) => {
            const m = nameOf.get(r.id);
            return (
              <li key={r.id} className="flex justify-between gap-2" title={`Lifetime earned ${fmtNum(r.lifeEarned)} · spent ${fmtNum(r.lifeSpent)} · net ${fmtNum(r.lifeEarned - r.lifeSpent)}`}>
                <span><span className="num text-ink-soft">{i + 1}.</span> {m ? <Link className="hover:underline" href={`/d/${dojo}/p/${m.slug}`}>{r.name}</Link> : r.name}</span>
                <span className="num"><b>{fmtNum(r.lifeEarned)}</b> <span className="text-ink-soft">· net {r.lifeEarned - r.lifeSpent >= 0 ? "+" : ""}{fmtNum(r.lifeEarned - r.lifeSpent)}</span></span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-end justify-between gap-2 p-4">
          <div>
            <h2 className="h-display text-xl font-semibold">Active ranking</h2>
            <p className="text-xs text-ink-soft">Score = bouts and quests 3 points, practice, special training and event check-ins 2, bets, gacha pulls, market buys and transfers 1.</p>
          </div>
          <Link className="btn py-1 text-xs" href={href({ all: showAll ? "" : "1" })}>{showAll ? "Top 15" : `Show all ${x.ranking.length}`}</Link>
        </div>
        <table className="tbl min-w-[940px]">
          <thead><tr><th>#</th><th>Member</th><th className="text-right">Score</th><th className="text-right">Active days</th><th className="text-right">Bouts</th><th className="text-right">Quests</th><th className="text-right">Check-ins</th><th className="text-right">Bets</th><th className="text-right">Gacha</th><th className="text-right">Earned</th><th className="text-right">Spent</th><th className="text-right">Balance</th><th className="text-right" title="Everything earned since joining, whatever the period (opening balance not counted)">Lifetime value</th><th>Last active</th></tr></thead>
          <tbody>
            {ranking.map((r, i) => {
              const m = nameOf.get(r.id);
              return (
                <tr key={r.id} className={r.score ? "" : "text-ink-soft"}>
                  <td className="num">{i + 1}</td>
                  <td>{m ? <Link className="hover:underline" href={`/d/${dojo}/p/${m.slug}`}>{r.name}</Link> : r.name}</td>
                  <td className="num text-right font-semibold">{r.score}</td>
                  <td className="num text-right">{r.activeDays}</td>
                  <td className="num text-right">{r.counts.bout ?? 0}</td>
                  <td className="num text-right">{r.counts.quest ?? 0}</td>
                  <td className="num text-right">{(r.counts.practice ?? 0) + (r.counts.training ?? 0) + (r.counts.event ?? 0)}</td>
                  <td className="num text-right">{r.counts.bet ?? 0}</td>
                  <td className="num text-right">{r.counts.gacha ?? 0}</td>
                  <td className="num text-right text-ok">{fmtNum(r.earned)}</td>
                  <td className="num text-right text-shu">{fmtNum(r.spent)}</td>
                  <td className="num text-right">{fmtNum(r.balance)}</td>
                  <td className="num text-right font-semibold">{fmtNum(r.lifeEarned)}</td>
                  <td className="num whitespace-nowrap text-ink-soft">{r.last ?? "never"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Going quiet</h2>
        <p className="text-xs text-ink-soft">Members with no activity for {(d.rules.shc.decay?.graceDays ?? 14) - 4}+ days, as of today. After {d.rules.shc.decay?.graceDays ?? 14} days their {cur} starts to decay. A nudge here keeps them in.</p>
        <ul className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {x.atRisk.map((r) => {
            const m = nameOf.get(r.id);
            const decaying = r.idle === null || r.idle >= (d.rules.shc.decay?.graceDays ?? 14);
            return (
              <li key={r.id} className="flex justify-between gap-2">
                {m ? <Link className="hover:underline" href={`/d/${dojo}/p/${m.slug}`}>{r.name}</Link> : r.name}
                <span className={`num ${decaying ? "text-shu" : "text-ink-soft"}`}>{r.idle === null ? "never active" : `${r.idle} days`} · {fmtNum(r.balance)}</span>
              </li>
            );
          })}
          {!x.atRisk.length && <li className="text-ink-soft">Everyone has been active recently.</li>}
        </ul>
      </section>
    </div>
  );
}

/** One-series daily column chart; each column has a hover tooltip. */
function Bars({ title, unit, rows }: { title: string; unit: string; rows: { on: string; v: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  const total = rows.reduce((s, r) => s + r.v, 0);
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="h-display text-xl font-semibold">{title}</h2>
        <span className="num text-xs text-ink-soft">peak {fmtNum(max)} {unit}</span>
      </div>
      <div className="mt-3 flex h-32 items-end gap-px border-b border-line" role="img" aria-label={`${title}: ${rows.length} days, total ${fmtNum(total)} ${unit}`}>
        {rows.map((r) => (
          <div key={r.on} className="group relative flex h-full flex-1 items-end" title={`${r.on}: ${fmtNum(r.v)} ${unit}${r.sub ? ` · ${r.sub}` : ""}`}>
            <div className="w-full rounded-t-sm bg-brand group-hover:bg-shu" style={{ height: r.v ? `${Math.max(2, (r.v / max) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="num mt-1 flex justify-between text-[10px] text-ink-soft"><span>{rows[0]?.on}</span><span>{rows[rows.length - 1]?.on}</span></div>
    </div>
  );
}
