import { lookOf } from "@/lib/skinData";
import { notFound } from "next/navigation";
import { isListed, loadDojo, standings, titleIconOf, titleOf, materialOf } from "@/lib/data";
import { TitleIcon } from "@/components/TitleIcon";
import { achievementsFor, catalogOf, seasonStartOf } from "@/lib/achievementsData";
import { MEDALS, medalPoints, metricOf, METRICS } from "@/lib/engine/achievements";
import { MedalDot, needText } from "@/components/Achievements";
import { PlayerLink } from "@/components/ui";

export default async function Achievements({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const t = standings(d);
  const people = d.members.filter((m) => isListed(m) && !m.isBank).map((m) => {
    const st = t.get(m.id);
    const ach = st ? achievementsFor(d, st) : [];
    return { m, ach, pts: ach.reduce((s, a) => s + medalPoints(a.medal), 0), count: ach.filter((a) => a.medal).length };
  });
  const board = [...people].filter((p) => p.pts > 0).sort((a, b) => b.pts - a.pts || b.count - a.count || a.m.name.localeCompare(b.m.name));
  const catalog = catalogOf(d);
  const groups = [...new Set(catalog.map((a) => a.group))];
  const seasonStart = seasonStartOf(d);
  const awards = d.rules.titleAwards ?? [];
  const seasons = [...new Map(awards.map((a) => [a.season, a.seasonName])).entries()].reverse();
  const memberOf = (id: string) => d.members.find((m) => m.id === id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Achievements</h1>
        <p className="text-ink-soft">Earned automatically from bouts, challenges and bets. Each one has bronze, silver and gold. Points: bronze 1, silver 2, gold 3. Achievements marked “this season” count only the current semester{seasonStart ? ` (from ${seasonStart})` : ""} and start again at each season reset; the rest count the whole history.</p>
      </div>
      {seasons.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Season titles</h2>
          <div className="mt-2 space-y-2 text-sm">
            {seasons.map(([id, sname]) => (
              <div key={id}><b>{sname}:</b> {awards.filter((a) => a.season === id).map((a, i) => {
                const m = memberOf(a.member);
                return <span key={i}>{i ? " · " : ""}<TitleIcon icon={titleIconOf(d, a.title)} /> {a.titleName}: {m ? <PlayerLink dojo={dojo} slug={m.slug} name={m.name} /> : "?"}</span>;
              })}</div>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Leaderboard</h2>
          <table className="tbl mt-2">
            <thead><tr><th>#</th><th>Member</th><th className="text-right">Medals</th><th className="text-right">Pts</th></tr></thead>
            <tbody>
              {board.map((p, i) => (
                <tr key={p.m.id}>
                  <td className="num text-ink-soft">{i + 1}</td>
                  <td><PlayerLink dojo={dojo} slug={p.m.slug} name={p.m.name} title={titleOf(d, p.m.id)} badge={materialOf(d, p.m.id)} look={lookOf(d, p.m.id)} /></td>
                  <td className="text-right"><span className="inline-flex gap-0.5">{MEDALS.slice().reverse().map((md) => {
                    const n = p.ach.filter((a) => a.medal === md).length;
                    return n ? <span key={md} className="inline-flex items-center gap-0.5 text-xs"><MedalDot medal={md} size="sm" />{n}</span> : null;
                  })}</span></td>
                  <td className="num text-right font-semibold">{p.pts}</td>
                </tr>
              ))}
              {board.length === 0 && <tr><td colSpan={4} className="text-ink-soft">No medals yet.</td></tr>}
            </tbody>
          </table>
        </section>
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g} className="card p-4">
              <h2 className="h-display text-xl font-semibold">{g}</h2>
              <div className="mt-2 divide-y divide-line">
                {catalog.filter((a) => a.group === g).map((def) => (
                  <div key={def.key} className="py-3">
                    <div className="font-semibold">{def.name}{def.seasonal && <span className="ml-2 rounded-full border border-line px-2 py-0.5 text-xs font-normal text-ink-soft">this season</span>}</div>
                    <div className="mt-1 grid gap-1 text-sm sm:grid-cols-3">
                      {MEDALS.map((md, i) => {
                        const holders = people.filter((p) => { const a = p.ach.find((x) => x.def.key === def.key); return a?.medal && MEDALS.indexOf(a.medal) >= i; });
                        const need = needText(metricOf(def.metric) ?? METRICS[0], def.levels[i], d.rules.tiers);
                        return (
                          <div key={md} className="flex items-start gap-2">
                            <MedalDot medal={md} size="sm" />
                            <div><div className="text-xs text-ink-soft">{need}</div><div className="text-xs">{holders.length ? holders.map((p) => p.m.name).join(", ") : <span className="text-ink-soft">nobody yet</span>}</div></div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
