import { fmtElo } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, fmtNum, isListed, loadDojo, seatPositions, standings } from "@/lib/data";
import { semesterPay } from "@/lib/engine/payouts";
import { clubToday, incomeMemo, sortSemesters } from "@/lib/engine/semester";
import { describeTitle, seasonTitles, seasonLine, titleWinners, type TitleDef } from "@/lib/engine/season";
import { catalogOf } from "@/lib/achievementsData";
import { withShc } from "@/lib/shcData";
import { Notice, TierBadge } from "@/components/ui";
import { ResetForm } from "./ResetForm";

export default async function SeasonReset({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ semester?: string }> }) {
  const { dojo } = await params;
  const { semester } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!can(d.me, "manage")) return <Notice tone="warn">Only board members, admins and the owner can see the season reset.</Notice>;
  const today = clubToday();
  const sems = sortSemesters(d.rules.semesters ?? []);
  const closed = new Set(d.rules.closedSeasons ?? []);
  const sem = sems.find((s) => s.id === semester) ?? sems.filter((s) => s.endsOn < today && !closed.has(s.id)).pop() ?? sems.filter((s) => s.startsOn <= today).pop();
  const cur = d.dojo.currency;
  const back = <Link href={`/d/${dojo}/admin#semesters`} className="text-sm underline">← Semesters &amp; Season Reset</Link>;
  if (!sem) return <div className="space-y-4">{back}<h1 className="h-display text-4xl font-semibold">Season reset</h1><Notice>Set the semesters in Admin panel, Semesters &amp; Season Reset, first. Each season is one semester.</Notice></div>;

  const st = standings(d);
  const listed = d.members.filter((m) => isListed(m));
  const lines0 = listed.map((m) => st.get(m.id)).filter((x): x is NonNullable<typeof x> => !!x).map((x) => seasonLine(x, d.rules.tiers, sem.startsOn, sem.endsOn));
  const lines = withShc(d, lines0, sem.startsOn, sem.endsOn).sort((a, b) => b.ratingEnd - a.ratingEnd);
  const titles = seasonTitles(d.rules.titles as TitleDef[] | undefined);
  const winners = titleWinners(titles, lines);
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const next = sems.find((s) => s.startsOn > sem.endsOn);
  const incomePaid = next ? d.ledger.some((l) => l.kind === "income" && l.memo === incomeMemo(next)) : false;
  const bonusTotal = lines.reduce((n, l) => n + l.bonus, 0);
  const isClosed = closed.has(sem.id);
  const ended = sem.endsOn < today;
  const seasonal = catalogOf(d).filter((a) => a.seasonal);
  const given = (d.rules.titleAwards ?? []).filter((a) => a.season === sem.id);
  const pays = listed.map((m) => semesterPay(!!m.bogu, seatPositions(d, m.id), d.rules.shc.semesterIncome, d.rules.shc.seatBonus)).filter((p) => p.total > 0);
  const incomeTotal = pays.reduce((n, p) => n + p.total, 0);
  const summary = `Rank bonus ${bonusTotal} ${cur} to ${lines.filter((l) => l.bonus).length} members${next && !incomePaid ? `, plus ${fmtNum(incomeTotal)} ${cur} ${next.name} income to ${pays.length} members` : ""}.`;

  return (
    <div className="space-y-6">
      <div>
        {back}
        <h1 className="h-display text-4xl font-semibold">Season reset · {sem.name}</h1>
        <p className="text-ink-soft">{sem.startsOn} to {sem.endsOn}. Each season is one semester. Elo carries over to the next season.</p>
        {sems.length > 1 && (
          <p className="mt-1 text-sm">Other seasons: {sems.filter((s) => s.id !== sem.id).map((s, i) => <span key={s.id}>{i ? " · " : ""}<a className="underline" href={`?semester=${s.id}`}>{s.name}</a>{closed.has(s.id) ? " (closed)" : ""}</span>)}</p>
        )}
      </div>
      {isClosed ? <Notice>{sem.name} has been closed.</Notice>
        : !ended ? <Notice>{sem.name} is still running (ends {sem.endsOn}). This page is a live preview; you can close it once it has ended, or earlier if the board decides.</Notice> : null}

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">What closing does</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          <li><b>SHC granting:</b> {next ? (incomePaid ? <>{next.name} income was already paid.</> : <>{next.name} income, {fmtNum(incomeTotal)} {cur} to {pays.length} members: {d.rules.shc.semesterIncome} {cur} for each bogu member, plus a board seat bonus (member +{d.rules.shc.seatBonus?.member ?? 50}, deputy/CFO +{d.rules.shc.seatBonus?.deputy ?? 75}, head +{d.rules.shc.seatBonus?.head ?? 100}; highest seat only).</>) : <>no next semester is set up yet, so no income is paid. Add it under Semesters &amp; Season Reset first if you want it paid now.</>}</li>
          <li><b>Rank bonus:</b> {bonusTotal} {cur} in total, by the tier each member finished the season in (members with at least one bout this season). Amounts are set per tier in <Link className="underline" href={`/d/${dojo}/admin/ranks`}>Tiers &amp; achievements</Link>.</li>
          <li><b>Titles:</b> {titles.length} season titles (below).</li>
          <li><b>Achievements reset:</b> {seasonal.length ? seasonal.map((a) => a.name).join(", ") : "none"} start again from the next semester&apos;s start date. The others count the whole history. This happens by date, so it works even before you press the button.</li>
        </ol>
      </section>

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Titles</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {titles.map((t) => (
            <li key={t.key}><b>{t.name}</b> <span className="text-ink-soft">({describeTitle(t).toLowerCase()})</span>: {isClosed
              ? (given.filter((g) => g.title === t.key).map((g) => name(g.member)).join(", ") || <span className="text-ink-soft">nobody</span>)
              : t.metric === "manual" ? <span className="text-ink-soft">picked below</span>
              : (winners[t.key]?.map(name).join(", ") || <span className="text-ink-soft">nobody yet</span>)}</li>
          ))}
        </ul>
      </section>

      <section className="card p-4">
        <h2 className="h-display mb-2 text-xl font-semibold">Members this season</h2>
        <div className="overflow-x-auto">
          <table className="tbl min-w-[640px]">
            <thead><tr><th>Member</th><th>Tier at end</th><th className="text-right">Elo</th><th className="text-right">Change</th><th className="text-right">Bouts</th><th className="text-right">Wins</th><th className="text-right">Bonus</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className={l.bouts ? "" : "text-ink-soft"}>
                  <td>{l.name}</td>
                  <td><TierBadge tier={l.tier} small /></td>
                  <td className="num text-right">{fmtElo(l.ratingEnd)}</td>
                  <td className="num text-right">{l.gain > 0 ? "+" : ""}{l.gain}</td>
                  <td className="num text-right">{l.bouts}</td>
                  <td className="num text-right">{l.wins}</td>
                  <td className="num text-right">{l.bonus ? `+${l.bonus}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!isClosed && (
        <section className="card p-4">
          <h2 className="h-display mb-2 text-xl font-semibold">Close {sem.name}</h2>
          {can(d.me, "grant_shc") ? (
            <ResetForm dojo={dojo} semester={sem.id} semesterName={sem.name} summary={summary} disabled={d.mode !== "live"}
              manual={titles.filter((t) => t.metric === "manual").map((t) => ({ key: t.key, name: t.name }))}
              members={listed.map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))} />
          ) : <p className="text-sm text-ink-soft">Only people who can grant {cur} (owner, admins, EMB, BoA) can close a season.</p>}
        </section>
      )}
    </div>
  );
}
