import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum, isAdmin, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { TIER_LABEL, chance, gachaStats, grossValue, simulatePity, type GachaPrize } from "@/lib/engine/gacha";
import { loadGacha, rulesOf } from "@/lib/gachaData";
import { GachaEditor } from "./editor";
import { resetGacha } from "./actions";

const pct = (n: number) => `${(n * 100).toFixed(n < 0.01 ? 1 : n < 0.1 ? 1 : 0)}%`;
const signed = (n: number) => (n > 0 ? `+${fmtNum(n)}` : fmtNum(n));

function RateTable({ title, table, cost }: { title: string; table: GachaPrize[]; cost: number }) {
  return (
    <section className="space-y-3">
      <h2 className="h-display text-2xl font-semibold">{title}</h2>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-ink-soft"><tr><th className="p-3">Prize</th><th className="p-3">Tier</th><th className="p-3 text-right">Pays</th><th className="p-3 text-right">Net</th><th className="p-3 text-right">Chance</th></tr></thead>
          <tbody>
            {table.map((p) => (
              <tr key={p.key} className="border-t border-line align-top">
                <td className="p-3"><span className="mr-1" aria-hidden>{p.icon}</span><b>{p.label}</b>
                  {p.kind === "item" && <div className="text-xs text-ink-soft">One of: {(p.items ?? []).map((i) => i.name).join(", ")}{(p.qty ?? 1) > 1 ? ` (×${p.qty})` : ""}</div>}
                  {p.kind === "skin" && <div className="text-xs text-ink-soft">A published skin they don&apos;t own yet</div>}
                </td>
                <td className="p-3 text-ink-soft">{TIER_LABEL[p.tier ?? "blank"]}</td>
                <td className="num p-3 text-right">{p.kind === "secret" ? <>paid by Sò</> : p.kind === "duty" ? <>{p.reps} hayasuburi</> : p.kind === "ticket" ? <>{p.qty} ticket{(p.qty ?? 1) > 1 ? "s" : ""}</> : p.kind === "item" || p.kind === "skin" ? <>{p.kind} <span className="text-ink-soft">({fmtNum(p.value ?? 0)})</span></> : signed(p.prize)}</td>
                <td className={`num p-3 text-right ${grossValue(p) - cost > 0 ? "text-ok" : grossValue(p) - cost < 0 ? "text-shu" : ""}`}>{p.kind === "secret" ? "🌟" : signed(grossValue(p) - cost)}</td>
                <td className="num p-3 text-right">{chance(table, p) < 0.001 ? `${+(chance(table, p) * 100).toPrecision(2)}%` : pct(chance(table, p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function GachaPage({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  // Rates are secret (Sò, 2026-12-08): owner and admins only.
  if (!d || !isAdmin(d.me)) notFound();
  const g = await loadGacha(d);
  const r = g.ready ? g.rules : rulesOf(d);
  const cur = d.dojo.currency;
  const s = gachaStats(r.table, r.cost);
  const sim = simulatePity(r.table, r.pity);
  const perBundle = r.bundle.price / Math.max(1, r.bundle.count);
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const icon = (k: string) => [...r.table, ...r.free.table].find((p) => p.key === k)?.icon ?? "🎐";
  const highlights = g.recent.filter((p) => p.tier === "epic" || p.tier === "legend" || p.tier === "mythic" || p.net >= 40).slice(0, 15);
  return (
    <div className="space-y-8">
      <div>
        <Link href={`/d/${dojo}/quests#gacha`} className="text-sm text-ink-soft hover:underline">← Quest board</Link>
        <h1 className="h-display text-4xl font-semibold">Gacha: rates <span className="align-middle text-sm font-normal text-ink-soft">(owner and admins only)</span></h1>
        <p className="mt-1 max-w-3xl text-ink-soft">
          Keep this page secret: members only see the pull buttons, the pity bar and their own history. Every member gets one free pull a day (resets at midnight Vietnam time) from the lighter free table. Extra pulls cost {r.cost} {cur}, or {r.bundle.count} for {r.bundle.price} {cur}, paid to the Central Bank, then pay the prize on top. A curse is capped at what the member has left.
          Scrolls hold a random buff or nerf for shiaisha (bogu members); other members get the scroll&apos;s {cur} value. Pulling doesn&apos;t count as activity for inactivity decay.
        </p>
      </div>
      {!g.ready && d.mode === "live" && <Notice tone="warn">The gacha opens once SQL 29 has run in Supabase.</Notice>}
      {g.ready && !g.v2 && <Notice tone="warn">The new gacha (free pull, bundles, pity) needs SQL 35 to run in Supabase.</Notice>}
      {!r.enabled && <Notice>The gacha is switched off right now.</Notice>}

      <RateTable title="Paid pulls" table={r.table} cost={r.cost} />
      <p className="text-sm text-ink-soft">
        Without pity a paid pull returns <b className="num text-ink">{(r.cost + s.ev).toFixed(2)}</b> of {r.cost} {cur}. {r.pity.enabled ? <>With pity (Rare item within every {r.pity.rareEvery} pulls; Epic odds rise after {r.pity.epicSoftFrom} pulls, certain at {r.pity.epicHard}) it returns <b className="num text-ink">{sim.avg.toFixed(2)}</b>: the bank keeps {pct(1 - sim.avg / r.cost)} on a single pull and {pct(1 - sim.avg / perBundle)} in a bundle.</> : <>Pity is off.</>} Items count at their Market price; the secret prize isn&apos;t in the bank&apos;s maths because Sò pays for it.
      </p>
      {r.free.enabled && <RateTable title="Daily free pull" table={r.free.table} cost={0} />}
      {r.free.enabled && <p className="text-sm text-ink-soft">A free pull is worth <b className="num text-ink">{gachaStats(r.free.table, 0).ev.toFixed(2)}</b> {cur} on average, printed by the bank for every member who pulls each day.</p>}

      {highlights.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Lucky pulls</h2>
          <ul className="card divide-y divide-line text-sm">
            {highlights.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span><b>{name(p.memberId)}</b> · {icon(p.prizeKey)} {p.prizeLabel}{p.item ? ` · ${p.item.name}` : ""}</span>
                <span className="num text-ink-soft">{p.pulledOn}{p.pity ? " · pity" : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.mode === "live" && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Gacha settings</h2>
          <p className="text-sm text-ink-soft">Owner and admins. Changes apply to the next pull.</p>
          <div className="card p-4"><GachaEditor dojo={dojo} rules={r} shop={d.shop.filter((x) => x.category === "buff" || x.category === "nerf" || x.category === "haya_skip").map((x) => ({ name: x.name, category: x.category, price: x.price }))} /></div>
          <form action={resetGacha}><input type="hidden" name="dojo" value={dojo} /><button className="btn">Back to the default tables</button></form>
        </section>
      )}
    </div>
  );
}
