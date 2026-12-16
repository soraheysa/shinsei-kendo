import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { fmtElo } from "@/lib/format";
import { Stat } from "@/components/ui";
import { defaultRecapSemester, recapFor, recapSemesters } from "@/lib/recapData";
import { ShareRecap } from "./ShareRecap";

const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const MEDAL_ICON: Record<string, string> = { bronze: "🥉", silver: "🥈", gold: "🥇" };

export default async function Recap({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ s?: string }> }) {
  const { dojo } = await params;
  const { s } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!d.me?.memberId) redirect(`/login?next=/d/${dojo}/me/recap`);
  const sems = recapSemesters(d);
  const sem = sems.find((x) => x.id === s) ?? defaultRecapSemester(d);
  if (!sem) return <p className="text-ink-soft">No semester has started yet. Admins set semesters in the Admin panel.</p>;
  const r = recapFor(d, d.me.memberId, sem);
  if (!r) notFound();
  const sign = r.eloChange > 0 ? "+" : "";
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-4xl font-semibold">Semester recap</h1>
          <p className="mt-1 text-ink-soft">{sem.name} · {dayLabel(sem.startsOn)} – {dayLabel(sem.endsOn)}</p>
        </div>
        <ShareRecap dojo={dojo} semesterId={sem.id} />
      </div>
      {sems.length > 1 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {sems.map((x) => <Link key={x.id} href={`/d/${dojo}/me/recap?s=${x.id}`} className={`rounded-full border px-3 py-1 ${x.id === sem.id ? "border-[var(--brand)] font-semibold" : "border-line text-ink-soft"}`}>{x.name}</Link>)}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Bouts" value={r.bouts} hint={`${r.wins} W · ${r.draws} D · ${r.losses} L`} />
        <Stat label="Elo" value={fmtElo(r.eloEnd)} hint={`${sign}${fmtElo(r.eloChange)} (from ${fmtElo(r.eloStart)}, peak ${fmtElo(r.peak)})`} />
        <Stat label="Win rate" value={r.winRate == null ? "–" : `${r.winRate}%`} hint={r.longestStreak > 1 ? `Best streak: ${r.longestStreak} wins` : undefined} />
        <Stat label="Ippon scored" value={r.ippons} hint={r.favourite ? `Favourite: ${r.favourite.target} (${r.favourite.count})` : `${r.conceded} conceded`} />
        <Stat label="Check-ins" value={r.checkIns} hint="Practice, special training, events" />
        <Stat label={`${d.dojo.currency} earned`} value={r.shcIn} hint={`${r.shcOut} spent or paid`} />
      </div>
      <section className="card space-y-2 p-4 text-sm">
        <h2 className="h-display text-xl font-semibold">Highlights</h2>
        {r.bestWin ? <p>🏆 <b>Best win:</b> beat {r.bestWin.opponent} on {dayLabel(r.bestWin.on)} when the rating gave you a {r.bestWin.chance}% chance.</p> : <p className="text-ink-soft">No wins yet this semester. Next one counts!</p>}
        {r.topRival && <p>⚔️ <b>Top rival:</b> {r.topRival.opponent}, {r.topRival.bouts} bouts ({r.topRival.wins} won).</p>}
        {r.medals.length > 0 && (
          <div>
            <p><b>Medals reached:</b></p>
            <ul className="mt-1 flex flex-wrap gap-2">{r.medals.map((m, i) => <li key={i} className="rounded-full border border-line px-2 py-0.5">{MEDAL_ICON[m.medal] ?? "🎖️"} {m.name}</li>)}</ul>
          </div>
        )}
      </section>
    </div>
  );
}
