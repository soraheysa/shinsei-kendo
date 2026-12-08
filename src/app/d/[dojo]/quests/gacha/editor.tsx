"use client";
import { useActionState, useState } from "react";
import { gachaStats, tableProblem, worstCase, type GachaPrize, type GachaRules } from "@/lib/engine/gacha";
import { saveGacha } from "./actions";

type S = { error?: string; ok?: string };
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const itemsText = (p: GachaPrize) => (p.items ?? []).map((i) => `${i.category}: ${i.name}`).join("\n");
const parseItems = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const m = l.match(/^(buff|nerf|item|hayasuburi)\s*:\s*(.+)$/i);
  return m ? { name: m[2].trim(), category: m[1].toLowerCase() } : { name: l, category: "item" };
});

/** Owner/admin: edit the gacha (stored in dojos.rules.gacha). Stats update as you type. */
export function GachaEditor({ dojo, rules, shop }: { dojo: string; rules: GachaRules; shop: { name: string; category: string; price: number | null }[] }) {
  const [state, action, pending] = useActionState(saveGacha, {} as S);
  const [rows, setRows] = useState<GachaPrize[]>(rules.table);
  const [cost, setCost] = useState(rules.cost);
  const set = (i: number, patch: Partial<GachaPrize>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const s = gachaStats(rows, cost);
  const total = rows.reduce((a, p) => a + (Number(p.weight) || 0), 0);
  const problem = tableProblem(rows, cost);
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="table" value={JSON.stringify(rows)} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">Ticket ({"SHC"})<input name="cost" type="number" min={1} className="input w-24" value={cost} onChange={(e) => setCost(Number(e.target.value))} /></label>
        <label className="space-y-1">Launch day<input name="launchOn" type="date" className="input" defaultValue={rules.launchOn} /></label>
        <label className="space-y-1">Pop-up days<input name="popupDays" type="number" min={0} max={60} className="input w-24" defaultValue={rules.popupDays} /></label>
        <label className="flex items-center gap-2 pb-2"><input name="enabled" type="checkbox" defaultChecked={rules.enabled} /> Gacha on</label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left">
          <thead className="text-xs uppercase tracking-wider text-ink-soft">
            <tr><th className="p-1">Icon</th><th className="p-1">Name</th><th className="p-1">Type</th><th className="p-1">Chance %</th><th className="p-1">Prize SHC / item value</th><th className="p-1">Items (one per line, buff: name)</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.key} className="border-t border-line align-top">
                <td className="p-1"><input className="input w-14" value={p.icon} onChange={(e) => set(i, { icon: e.target.value })} /></td>
                <td className="p-1"><input className="input w-36" value={p.label} onChange={(e) => set(i, { label: e.target.value })} /></td>
                <td className="p-1">
                  <select className="input" value={p.kind} onChange={(e) => set(i, e.target.value === "item" ? { kind: "item", items: p.items ?? [], qty: p.qty ?? 1, value: p.value ?? 0 } : e.target.value === "secret" ? { kind: "secret", prize: 0 } : { kind: "shc" })}>
                    <option value="shc">SHC</option><option value="item">Item</option><option value="secret">Secret (paid by hand)</option>
                  </select>
                </td>
                <td className="p-1"><input className="input w-28" type="number" step="any" min={0} value={p.weight} onChange={(e) => set(i, { weight: Number(e.target.value) })} /></td>
                <td className="p-1">
                  {p.kind === "secret" ? <span className="text-xs text-ink-soft">Handed over in person</span> : p.kind === "shc"
                    ? <input className="input w-24" type="number" step={1} value={p.prize} onChange={(e) => set(i, { prize: Number(e.target.value) })} />
                    : <input className="input w-24" type="number" step={1} min={0} value={p.value ?? 0} onChange={(e) => set(i, { value: Number(e.target.value) })} />}
                  {p.kind !== "secret" && <div className="mt-1 text-xs text-ink-soft">net {(p.kind === "shc" ? p.prize : p.value ?? 0) - cost}</div>}
                </td>
                <td className="p-1">{p.kind === "item" && <textarea className="input h-20 w-64" defaultValue={itemsText(p)} onBlur={(e) => set(i, { items: parseItems(e.target.value) })} />}</td>
                <td className="p-1"><button type="button" className="btn" onClick={() => setRows((r) => r.filter((_, j) => j !== i))} aria-label={`Remove ${p.label}`}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn" onClick={() => setRows((r) => [...r, { key: `p${Date.now().toString(36)}`, label: "New prize", icon: "🎁", kind: "shc", weight: 0, prize: 0 }])}>Add a prize</button>
      <p className={`rounded-lg border px-3 py-2 ${Math.abs(total - 100) > 0.001 ? "border-shu" : "border-line"}`}>
        Chances add up to <b className="num">{total.toFixed(1)}</b>{Math.abs(total - 100) > 0.001 ? " (they're scaled to 100% when drawn)" : ""}. Average net per pull <b className="num">{s.ev.toFixed(2)}</b>, house edge <b className="num">{pct(s.edge)}</b>, ahead on <b className="num">{pct(s.winChance)}</b>, items on <b className="num">{pct(s.itemChance)}</b>. Members need <b className="num">{worstCase(rows, cost)}</b> SHC to pull.
      </p>
      {shop.length > 0 && <details className="text-xs text-ink-soft"><summary className="cursor-pointer">Market buffs and nerfs</summary><ul className="mt-1 columns-2">{shop.map((x) => <li key={x.name}>{x.category}: {x.name}{x.price != null ? ` · ${x.price}` : ""}</li>)}</ul></details>}
      {problem && <p className="text-shu">{problem}</p>}
      <button className="btn btn-primary" disabled={pending || !!problem}>{pending ? "Saving…" : "Save gacha"}</button>
      {state.error && <p className="text-shu">{state.error}</p>}
      {state.ok && <p className="text-ok">{state.ok}</p>}
    </form>
  );
}
