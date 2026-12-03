"use client";
import { useActionState, useState } from "react";
import { saveMarket } from "../../actions";

export type Row = { id?: string; category: string; name: string; description: string | null; price: number | null; unit: string | null; stock: number | null; active: boolean; sort: number };
const CATS: [string, string][] = [["buff", "Buff"], ["nerf", "Nerf"], ["item", "Item"], ["haya_skip", "Skip hayasuburi"], ["haya_grant", "Grant hayasuburi"]];

export function MarketEditor({ dojo, initial, currency }: { dojo: string; initial: Row[]; currency: string }) {
  const [rows, setRows] = useState<Row[]>(initial);
  const [state, action, pending] = useActionState(saveMarket, {} as { error?: string; ok?: string });
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, by: number) => { const j = i + by; if (j < 0 || j >= rows.length) return; const n = [...rows]; [n[i], n[j]] = [n[j], n[i]]; setRows(n); };
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="items" value={JSON.stringify(rows)} />
      <div className="overflow-x-auto">
        <table className="tbl min-w-[1000px]">
          <thead><tr><th>Shown</th><th>Category</th><th>Name</th><th>Description</th><th>Price ({currency})</th><th>Unit</th><th>Stock</th><th>Order</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id ?? `new-${i}`} className={r.active ? "" : "opacity-50"}>
                <td><input type="checkbox" checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} aria-label="Shown in the market" /></td>
                <td><select className="input py-1 text-sm" value={r.category} onChange={(e) => set(i, { category: e.target.value })}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td><input className="input py-1 text-sm" value={r.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={80} required /></td>
                <td><input className="input py-1 text-sm" value={r.description ?? ""} onChange={(e) => set(i, { description: e.target.value })} maxLength={300} /></td>
                <td><input className="input w-24 py-1 text-sm" type="number" min={0} step={1} placeholder="not set" value={r.price ?? ""} onChange={(e) => set(i, { price: num(e.target.value) })} /></td>
                <td><input className="input w-28 py-1 text-sm" value={r.unit ?? ""} onChange={(e) => set(i, { unit: e.target.value })} maxLength={30} placeholder="per bout" /></td>
                <td><input className="input w-20 py-1 text-sm" type="number" min={0} step={1} placeholder="∞" value={r.stock ?? ""} onChange={(e) => set(i, { stock: num(e.target.value) })} /></td>
                <td className="whitespace-nowrap">
                  <button type="button" className="btn px-2 py-1 text-xs" onClick={() => move(i, -1)} aria-label="Move up">↑</button>{" "}
                  <button type="button" className="btn px-2 py-1 text-xs" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setRows([...rows, { category: "item", name: "", description: null, price: null, unit: "each", stock: null, active: true, sort: rows.length }])}>Add item</button>
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save market"}</button>
      </div>
      <p className="text-xs text-ink-soft">Leave the price empty for “price not set yet” (members can&apos;t buy it). Untick “Shown” to hide an item; it isn&apos;t deleted, so past orders keep their record. Stock empty = unlimited.</p>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
