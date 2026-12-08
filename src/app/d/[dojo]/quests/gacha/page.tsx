import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum, isAdmin, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { chance, gachaStats, grossValue, worstCase } from "@/lib/engine/gacha";
import { loadGacha, rulesOf } from "@/lib/gachaData";
import { GachaEditor } from "./editor";
import { resetGacha } from "./actions";

const pct = (n: number) => `${(n * 100).toFixed(n < 0.01 ? 1 : n < 0.1 ? 1 : 0)}%`;
const signed = (n: number) => (n > 0 ? `+${fmtNum(n)}` : fmtNum(n));

export default async function GachaPage({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const g = await loadGacha(d);
  const r = g.ready ? g.rules : rulesOf(d);
  const cur = d.dojo.currency;
  const s = gachaStats(r.table, r.cost);
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const icon = (k: string) => r.table.find((p) => p.key === k)?.icon ?? "🎐";
  const highlights = g.recent.filter((p) => p.net >= 40 || p.kind === "item").slice(0, 15);
  return (
    <div className="space-y-8">
      <div>
        <Link href={`/d/${dojo}/quests#gacha`} className="text-sm text-ink-soft hover:underline">← Quest board</Link>
        <h1 className="h-display text-4xl font-semibold">🎐 Daily gacha</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">
          One pull per member per day, resetting at midnight Vietnam time. Each pull costs a {r.cost} {cur} ticket paid to the Central Bank, then pays the prize below on top. A curse takes more {cur}, so you need at least {fmtNum(Math.max(r.minBalance, worstCase(r.table, r.cost)))} {cur} to pull.
          Scrolls hold a random buff or nerf from the list for shiaisha (bogu members), which lands in your wallet inventory; other members get the scroll&apos;s {cur} value instead. Pulling doesn&apos;t count as activity for inactivity decay.
        </p>
      </div>
      {!g.ready && d.mode === "live" && <Notice tone="warn">The gacha opens once SQL 29 has run in Supabase.</Notice>}
      {!r.enabled && <Notice>The gacha is switched off right now.</Notice>}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Rates</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-ink-soft"><tr><th className="p-3">Prize</th><th className="p-3 text-right">Pays</th><th className="p-3 text-right">Net</th><th className="p-3 text-right">Chance</th></tr></thead>
            <tbody>
              {r.table.map((p) => (
                <tr key={p.key} className="border-t border-line align-top">
                  <td className="p-3"><span className="mr-1" aria-hidden>{p.icon}</span><b>{p.label}</b>
                    {p.kind === "item" && <div className="text-xs text-ink-soft">One of: {(p.items ?? []).map((i) => i.name).join(", ")}{(p.qty ?? 1) > 1 ? ` (×${p.qty})` : ""}</div>}
                  </td>
                  <td className="num p-3 text-right">{p.kind === "item" ? <>item <span className="text-ink-soft">(or {fmtNum(p.value ?? 0)})</span></> : signed(p.prize)}</td>
                  <td className={`num p-3 text-right ${grossValue(p) - r.cost > 0 ? "text-ok" : grossValue(p) - r.cost < 0 ? "text-shu" : ""}`}>{signed(grossValue(p) - r.cost)}</td>
                  <td className="num p-3 text-right">{pct(chance(r.table, p))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-soft">
          On average a pull returns <b className="num text-ink">{(r.cost + s.ev).toFixed(2)}</b> of every {r.cost} {cur} (house edge {(s.edge * 100).toFixed(1)}%). You come out ahead on {pct(s.winChance)} of pulls and win an item on {pct(s.itemChance)}. Items count at their Market price.
        </p>
      </section>

      {d.me?.memberId && g.mine.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">My pulls <span className="num text-ink-soft">{signed(g.mine.reduce((a, p) => a + p.net, 0))} {cur}</span></h2>
          <ul className="card divide-y divide-line text-sm">
            {g.mine.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span><span className="num text-ink-soft">{p.pulledOn}</span> · {icon(p.prizeKey)} {p.prizeLabel}{p.item ? ` · ${p.item.name}` : ""}</span>
                <span className={`num font-semibold ${p.net > 0 ? "text-ok" : p.net < 0 ? "text-shu" : ""}`}>{signed(p.net)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {highlights.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Lucky pulls</h2>
          <ul className="card divide-y divide-line text-sm">
            {highlights.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span><b>{name(p.memberId)}</b> · {icon(p.prizeKey)} {p.prizeLabel}{p.item ? ` · ${p.item.name}` : ""}</span>
                <span className="num text-ink-soft">{p.pulledOn}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isAdmin(d.me) && d.mode === "live" && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Gacha settings</h2>
          <p className="text-sm text-ink-soft">Owner and admins. Changes apply to the next pull.</p>
          <div className="card p-4"><GachaEditor dojo={dojo} rules={r} shop={d.shop.filter((x) => x.category === "buff" || x.category === "nerf").map((x) => ({ name: x.name, category: x.category, price: x.price }))} /></div>
          <form action={resetGacha}><input type="hidden" name="dojo" value={dojo} /><button className="btn">Back to the approved table</button></form>
        </section>
      )}
    </div>
  );
}
