import { lookOf } from "@/lib/skinData";
import { fmtElo } from "@/lib/format";
import { notFound } from "next/navigation";
import Link from "next/link";
import { balances, fmtNum, loadDojo, loadPublicTop, standings, isListed, titleOf, materialOf } from "@/lib/data";
import { PlayerLink, Stat, TierBadge } from "@/components/ui";
import { plateFor } from "@/lib/plateData";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];

/** The full Ladder (was the dojo home until Sò's member home, 2026-12-16). */
export async function LadderView({ dojo }: { dojo: string }) {
  const d = await loadDojo(dojo);
  if (!d) notFound();
  // Signed-out visitors (and logins that aren't members) can't read members under RLS: show the top 3 and ask them to sign in.
  if (d.mode === "live" && !d.me?.memberId) return <PublicLadder dojo={dojo} top={await loadPublicTop(dojo, 3)} signedIn={Boolean(d.me)} />;
  const table = standings(d);
  const plate = (id: string) => plateFor(d, id, table);
  const bal = balances(d);
  const slugOf = new Map(d.members.map((m) => [m.id, m.slug]));
  const listed = new Set(d.members.filter((m) => isListed(m)).map((m) => m.id));
  const rows = [...table.values()].filter((r) => listed.has(r.id)).sort((a, b) => b.rating - a.rating);
  const active = rows.filter((r) => r.matches > 0);
  const shcRows = d.members.filter((m) => isListed(m)).map((m) => ({ m, b: bal.get(m.id) ?? 0 })).sort((a, b) => b.b - a.b);
  const totalBouts = d.matches.length;
  const top = rows[0];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h-display text-4xl font-semibold">The Ladder</h1>
        <p className="mt-2 text-ink-soft">Official rank is the Kendo Elo rating. Tiers follow the rating bands set by the dojo.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Bouts recorded" value={totalBouts} />
        <Stat label="Active challengers" value={active.length} hint={`${rows.length} on the roster`} />
        <Stat label="Top rating" value={top ? fmtElo(top.rating) : "–"} hint={top?.name} />
        <Stat label={`${d.dojo.currency} in circulation`} value={fmtNum([...shcRows].reduce((s, r) => s + r.b, 0))} />
      </div>

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Tiers</h2>
        <p className="text-xs text-ink-soft">Your tier comes from your Elo. Each tier unlocks a training role.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[...d.rules.tiers].sort((a, b) => a.rank - b.rank).map((tier, i, all) => {
            const upper = i > 0 ? all[i - 1].min : null;
            const n = rows.filter((r) => r.tier.name === tier.name).length;
            return (
              <div key={tier.name} className="rounded-xl border border-line p-2.5">
                <TierBadge tier={tier} small />
                <div className="mt-1 text-xs"><b className="num">{tier.min > 0 ? `${fmtElo(tier.min)}${upper ? `–${fmtElo(upper - 1)}` : "+"}` : `under ${fmtElo(upper ?? 0)}`}</b> Elo</div>
                <div className="text-xs text-ink-soft">{tier.role} · {n} {n === 1 ? "member" : "members"}</div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card overflow-x-auto">
        <div className="flex items-baseline justify-between px-4 pt-4">
          <h2 className="h-display text-2xl font-semibold">Shiai rank</h2>
        </div>
        <table className="tbl mt-2">
          <thead>
            <tr><th>#</th><th>Name</th><th>Tier</th><th className="text-right">Elo</th><th className="text-right">W-D-L</th><th className="text-right">Win rate</th><th className="text-right">Ippon</th><th className="text-right">{d.dojo.currency}</th></tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={s.id}>
                <td className="h-display text-ink-soft">{ROMAN[i] ?? i + 1}</td>
                <td><PlayerLink dojo={dojo} slug={slugOf.get(s.id) ?? s.id} name={s.name} title={titleOf(d, s.id)} badge={materialOf(d, s.id)} look={lookOf(d, s.id)} plate={plate(s.id)} /><div className="text-xs text-ink-soft">{s.tier.role}</div></td>
                <td><TierBadge tier={s.tier} /></td>
                <td className="num text-right font-semibold">{fmtElo(s.rating)}</td>
                <td className="num text-right">{s.wins}-{s.draws}-{s.losses}</td>
                <td className="num text-right">{s.matches ? Math.round((s.wins / s.matches) * 100) + "%" : "–"}</td>
                <td className="num text-right">{s.ipponsFor}</td>
                <td className="num text-right">{fmtNum(bal.get(s.id) ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-2xl font-semibold">{d.dojo.currency} rich list</h2>
          <table className="tbl mt-2">
            <thead><tr><th>#</th><th>Name</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {shcRows.map(({ m, b }, i) => (
                <tr key={m.id}><td className="h-display text-ink-soft">{ROMAN[i] ?? i + 1}</td><td><PlayerLink dojo={dojo} slug={m.slug} name={m.name} title={titleOf(d, m.id)} badge={materialOf(d, m.id)} look={lookOf(d, m.id)} plate={plate(m.id)} /></td><td className="num text-right font-semibold">{b}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-2xl font-semibold">Ippon leaders</h2>
          <table className="tbl mt-2">
            <thead><tr><th>Name</th><th className="text-right">Men</th><th className="text-right">Kote</th><th className="text-right">Do</th><th className="text-right">Tsuki</th><th className="text-right">Per bout</th></tr></thead>
            <tbody>
              {[...active].sort((a, b) => b.ipponsFor - a.ipponsFor).map((s) => (
                <tr key={s.id}>
                  <td><PlayerLink dojo={dojo} slug={slugOf.get(s.id) ?? s.id} name={s.name} title={titleOf(d, s.id)} badge={materialOf(d, s.id)} look={lookOf(d, s.id)} plate={plate(s.id)} /></td>
                  <td className="num text-right">{s.targets.men}</td>
                  <td className="num text-right">{s.targets.kote}</td>
                  <td className="num text-right">{s.targets.do}</td>
                  <td className="num text-right">{s.targets.tsuki}</td>
                  <td className="num text-right">{(s.ipponsFor / s.matches).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

export function PublicLadder({ dojo, top, signedIn }: { dojo: string; top: Awaited<ReturnType<typeof loadPublicTop>>; signedIn: boolean }) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="h-display text-4xl font-semibold">The Ladder</h1>
        <p className="mt-2 text-ink-soft">Official rank is the Kendo Elo rating. Here are the top three right now.</p>
      </div>
      {top.length ? (
        <ol className="grid gap-3 sm:grid-cols-3">
          {top.map((r, i) => (
            <li key={r.name + i} className="card flex items-center gap-3 p-4">
              <span className="h-display text-3xl text-ink-soft">{ROMAN[i]}</span>
              <div className="min-w-0">
                <div className="truncate font-semibold">{r.name}</div>
                <div className="mt-1 flex items-center gap-2"><TierBadge tier={r.tier} small /><span className="num text-sm font-semibold">{fmtElo(r.rating)} Elo</span></div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <section className="card p-6 text-center">
        <h2 className="h-display text-2xl font-semibold">See the whole ladder</h2>
        <p className="mt-2 text-sm text-ink-soft">The full rank list, SHC rich list, ippon leaders and every player profile are for club members.</p>
        {signedIn ? (
          <div className="mt-4"><Link href={`/d/${dojo}/join`} className="btn btn-primary">Apply to join</Link></div>
        ) : (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href={`/login?next=/d/${dojo}`} className="btn btn-primary">Sign in to see all of the ladder</Link>
            <Link href={`/login?mode=join&next=/d/${dojo}/join`} className="btn">Join Shinsei Challengers</Link>
          </div>
        )}
      </section>
    </div>
  );
}
