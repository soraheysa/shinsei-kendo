import { notFound } from "next/navigation";
import { isListed, loadDojo, standings } from "@/lib/data";
import { achievementsFor } from "@/lib/achievementsData";
import { ACHIEVEMENTS, MEDALS, medalPoints } from "@/lib/engine/achievements";
import { MedalDot } from "@/components/Achievements";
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
  const tierName = (rank: number) => d.rules.tiers.find((x) => x.rank === rank)?.name ?? rank;
  const groups = [...new Set(ACHIEVEMENTS.map((a) => a.group))];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Achievements</h1>
        <p className="text-ink-soft">Earned automatically from bouts, challenges and bets, including the whole history. Each one has bronze, silver and gold. Points: bronze 1, silver 2, gold 3.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Leaderboard</h2>
          <table className="tbl mt-2">
            <thead><tr><th>#</th><th>Member</th><th className="text-right">Medals</th><th className="text-right">Pts</th></tr></thead>
            <tbody>
              {board.map((p, i) => (
                <tr key={p.m.id}>
                  <td className="num text-ink-soft">{i + 1}</td>
                  <td><PlayerLink dojo={dojo} slug={p.m.slug} name={p.m.name} /></td>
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
                {ACHIEVEMENTS.filter((a) => a.group === g).map((def) => (
                  <div key={def.key} className="py-3">
                    <div className="font-semibold">{def.name}</div>
                    <div className="mt-1 grid gap-1 text-sm sm:grid-cols-3">
                      {MEDALS.map((md, i) => {
                        const holders = people.filter((p) => { const a = p.ach.find((x) => x.def.key === def.key); return a?.medal && MEDALS.indexOf(a.medal) >= i; });
                        const need = def.key === "climber" ? `reach ${tierName(def.levels[i])}` : def.key === "longshot" ? `win a bet at ×${def.levels[i]}+` : `${def.levels[i]} ${def.unit}`;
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
