"use client";
import { useActionState, useState } from "react";
import { TIERS, TIER_LABEL, gachaStats, pityProblem, simulatePity, tableProblem, type GachaPity, type GachaPrize, type GachaRules } from "@/lib/engine/gacha";
import { saveGacha } from "./actions";

type S = { error?: string; ok?: string };
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const itemsText = (p: GachaPrize) => (p.items ?? []).map((i) => `${i.category}: ${i.name}`).join("\n");
const parseItems = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const m = l.match(/^(buff|nerf|item|haya_skip|haya_grant)\s*:\s*(.+)$/i);
  return m ? { name: m[2].trim(), category: m[1].toLowerCase() } : { name: l, category: "item" };
});
const KINDS: { v: GachaPrize["kind"]; label: string }[] = [
  { v: "shc", label: "SHC" }, { v: "item", label: "Item" }, { v: "ticket", label: "Free pull tickets" }, { v: "skin", label: "Random skin" },
  { v: "duty", label: "Hayasuburi duty" }, { v: "secret", label: "Secret (paid by hand)" },
];
const forKind = (p: GachaPrize, kind: GachaPrize["kind"]): Partial<GachaPrize> =>
  kind === "item" ? { kind, items: p.items ?? [], qty: p.qty ?? 1, value: p.value ?? 0 }
  : kind === "ticket" ? { kind, qty: p.qty ?? 1, value: p.value ?? 10 }
  : kind === "skin" ? { kind, value: p.value ?? 60 }
  : kind === "duty" ? { kind, reps: p.reps ?? 100, prize: 0 }
  : kind === "secret" ? { kind, prize: 0 } : { kind };

/** One prize table (paid or free), edited in place. */
function TableEditor({ rows, setRows, cost, title, note }: { rows: GachaPrize[]; setRows: (f: (r: GachaPrize[]) => GachaPrize[]) => void; cost: number; title: string; note: string }) {
  const set = (i: number, patch: Partial<GachaPrize>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const total = rows.reduce((a, p) => a + (Number(p.weight) || 0), 0);
  const s = gachaStats(rows, cost);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-xs text-ink-soft">{note}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left">
          <thead className="text-xs uppercase tracking-wider text-ink-soft">
            <tr><th className="p-1">Icon</th><th className="p-1">Name</th><th className="p-1">Tier</th><th className="p-1">Type</th><th className="p-1">Chance %</th><th className="p-1">SHC / value</th><th className="p-1">Details</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.key} className="border-t border-line align-top">
                <td className="p-1"><input className="input w-14" value={p.icon} onChange={(e) => set(i, { icon: e.target.value })} /></td>
                <td className="p-1"><input className="input w-36" value={p.label} onChange={(e) => set(i, { label: e.target.value })} /></td>
                <td className="p-1"><select className="input" value={p.tier ?? "blank"} onChange={(e) => set(i, { tier: e.target.value as GachaPrize["tier"] })}>{TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}</select></td>
                <td className="p-1"><select className="input" value={p.kind} onChange={(e) => set(i, forKind(p, e.target.value as GachaPrize["kind"]))}>{KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}</select></td>
                <td className="p-1"><input className="input w-24" type="number" step="any" min={0} value={p.weight} onChange={(e) => set(i, { weight: Number(e.target.value) })} /></td>
                <td className="p-1">
                  {p.kind === "secret" || p.kind === "duty" ? <span className="text-xs text-ink-soft">{p.kind === "duty" ? "no SHC" : "in person"}</span> : p.kind === "shc"
                    ? <input className="input w-20" type="number" step={1} value={p.prize} onChange={(e) => set(i, { prize: Number(e.target.value) })} />
                    : <input className="input w-20" type="number" step={1} min={0} value={p.value ?? 0} onChange={(e) => set(i, { value: Number(e.target.value) })} />}
                </td>
                <td className="p-1 text-xs">
                  {p.kind === "item" && <><textarea className="input h-20 w-60" defaultValue={itemsText(p)} onBlur={(e) => set(i, { items: parseItems(e.target.value) })} /><label className="mt-1 flex items-center gap-1">qty <input className="input w-16" type="number" min={1} value={p.qty ?? 1} onChange={(e) => set(i, { qty: Number(e.target.value) })} /></label></>}
                  {p.kind === "ticket" && <label className="flex items-center gap-1">tickets <input className="input w-16" type="number" min={1} value={p.qty ?? 1} onChange={(e) => set(i, { qty: Number(e.target.value) })} /></label>}
                  {p.kind === "duty" && <label className="flex items-center gap-1">reps <input className="input w-20" type="number" min={1} value={p.reps ?? 100} onChange={(e) => set(i, { reps: Number(e.target.value) })} /></label>}
                  {p.kind === "skin" && <span className="text-ink-soft">A published skin they don&apos;t own; the value if none is left.</span>}
                </td>
                <td className="p-1"><button type="button" className="btn" onClick={() => setRows((r) => r.filter((_, j) => j !== i))} aria-label={`Remove ${p.label}`}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn" onClick={() => setRows((r) => [...r, { key: `p${Date.now().toString(36)}`, label: "New prize", icon: "🎁", kind: "shc", tier: "common", weight: 0, prize: 0 }])}>Add a prize</button>
      <p className={`rounded-lg border px-3 py-2 text-xs ${Math.abs(total - 100) > 0.001 ? "border-shu" : "border-line"}`}>
        Chances add up to <b className="num">{total.toFixed(2)}</b>{Math.abs(total - 100) > 0.001 ? " (scaled to 100% when drawn)" : ""}. Without pity a pull returns <b className="num">{(cost + s.ev).toFixed(2)}</b> {cost ? `of ${cost}` : "SHC on average"}; ahead on <b className="num">{pct(s.winChance)}</b>.
      </p>
    </div>
  );
}

/** Owner/admin: edit the gacha (stored in dojos.rules.gacha). Stats update as you type. */
export function GachaEditor({ dojo, rules, shop }: { dojo: string; rules: GachaRules; shop: { name: string; category: string; price: number | null }[] }) {
  const [state, action, pending] = useActionState(saveGacha, {} as S);
  const [rows, setRows] = useState<GachaPrize[]>(rules.table);
  const [freeRows, setFreeRows] = useState<GachaPrize[]>(rules.free.table);
  const [cost, setCost] = useState(rules.cost);
  const [bundle, setBundle] = useState(rules.bundle);
  const [pity, setPity] = useState<GachaPity>(rules.pity);
  const sim = simulatePity(rows, pity, 60_000);
  const problem = tableProblem(rows, cost) ?? tableProblem(freeRows, cost) ?? pityProblem(pity);
  const perBundle = bundle.price / Math.max(1, bundle.count);
  return (
    <form action={action} className="space-y-5 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="table" value={JSON.stringify(rows)} />
      <input type="hidden" name="freeTable" value={JSON.stringify(freeRows)} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">One pull (SHC)<input name="cost" type="number" min={1} className="input w-24" value={cost} onChange={(e) => setCost(Number(e.target.value))} /></label>
        <label className="space-y-1">Bundle pulls<input name="bundleCount" type="number" min={2} max={20} className="input w-20" value={bundle.count} onChange={(e) => setBundle({ ...bundle, count: Number(e.target.value) })} /></label>
        <label className="space-y-1">Bundle price<input name="bundlePrice" type="number" min={1} className="input w-24" value={bundle.price} onChange={(e) => setBundle({ ...bundle, price: Number(e.target.value) })} /></label>
        <label className="space-y-1">Launch day<input name="launchOn" type="date" className="input" defaultValue={rules.launchOn} /></label>
        <label className="space-y-1">Pop-up days<input name="popupDays" type="number" min={0} max={60} className="input w-20" defaultValue={rules.popupDays} /></label>
        <label className="flex items-center gap-2 pb-2"><input name="enabled" type="checkbox" defaultChecked={rules.enabled} /> Gacha on</label>
        <label className="flex items-center gap-2 pb-2"><input name="freeOn" type="checkbox" defaultChecked={rules.free.enabled} /> Daily free pull</label>
      </div>

      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 font-semibold">Pity (paid pulls)</legend>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 pb-2"><input name="pityOn" type="checkbox" checked={pity.enabled} onChange={(e) => setPity({ ...pity, enabled: e.target.checked })} /> Pity on</label>
          <label className="space-y-1">Rare item every<input name="rareEvery" type="number" min={2} className="input w-20" value={pity.rareEvery} onChange={(e) => setPity({ ...pity, rareEvery: Number(e.target.value) })} /></label>
          <label className="space-y-1">Epic soft pity after<input name="epicSoftFrom" type="number" min={0} className="input w-20" value={pity.epicSoftFrom} onChange={(e) => setPity({ ...pity, epicSoftFrom: Number(e.target.value) })} /></label>
          <label className="space-y-1">+ per pull (%)<input name="epicStep" type="number" step="any" min={0} max={100} className="input w-20" value={+(pity.epicStep * 100).toFixed(4)} onChange={(e) => setPity({ ...pity, epicStep: Number(e.target.value) / 100 })} /></label>
          <label className="space-y-1">Epic certain at<input name="epicHard" type="number" min={2} className="input w-20" value={pity.epicHard} onChange={(e) => setPity({ ...pity, epicHard: Number(e.target.value) })} /></label>
          <label className="flex items-center gap-2 pb-2"><input name="pityShow" type="checkbox" checked={pity.show} onChange={(e) => setPity({ ...pity, show: e.target.checked })} /> Show the pity bar to members</label>
        </div>
        <p className="text-xs text-ink-soft">
          Rare pity gives a Rare-tier item; Epic pity gives any Epic-tier prize (item or SHC). Legendary and Mythic are never forced. Free pulls move the counters but pity only lands on paid pulls.
          With pity a paid pull returns <b className="num text-ink">{sim.avg.toFixed(2)}</b> {cost ? `of ${cost}` : ""} on average: the bank keeps <b className="num text-ink">{pct(1 - sim.avg / cost)}</b> on a single pull and <b className="num text-ink">{pct(1 - sim.avg / perBundle)}</b> in a bundle. Pity gives {pct(sim.pityRare)} of pulls (Rare) and {pct(sim.pityEpic)} (Epic).
        </p>
      </fieldset>

      <TableEditor rows={rows} setRows={setRows} cost={cost} title="Paid pulls" note="Single pulls, bundles and tickets. A curse is capped at what the member has left." />
      <TableEditor rows={freeRows} setRows={setFreeRows} cost={0} title="Daily free pull" note="One a day per member, no SHC cost. Keep it light: every member can take this daily." />

      {shop.length > 0 && <details className="text-xs text-ink-soft"><summary className="cursor-pointer">Market buffs, nerfs and hayasuburi items</summary><ul className="mt-1 columns-2">{shop.map((x) => <li key={x.name}>{x.category}: {x.name}{x.price != null ? ` · ${x.price}` : ""}</li>)}</ul></details>}
      {problem && <p className="text-shu">{problem}</p>}
      <button className="btn btn-primary" disabled={pending || !!problem}>{pending ? "Saving…" : "Save gacha"}</button>
      {state.error && <p className="text-shu">{state.error}</p>}
      {state.ok && <p className="text-ok">{state.ok}</p>}
    </form>
  );
}
