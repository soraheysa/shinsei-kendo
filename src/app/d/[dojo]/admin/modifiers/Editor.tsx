"use client";
import { useActionState, useState } from "react";
import { saveModifierCatalog } from "../../actions";
import type { ModifierDef, ModifierEffect, ModifierGroup } from "@/lib/engine/modifiers";

type Res = { error?: string; ok?: string };
const TARGETS = [["M", "Men"], ["K", "Kote"], ["D", "Dō"], ["T", "Tsuki"]] as const;
const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

/**
 * Buff/nerf catalog editor (Sò, 2026-12-04): named groups with a per-fighter limit (1 = OR),
 * and each buff/nerf's effect as rules the shiai recorder enforces.
 */
export function ModifierEditor({ dojo, initial, groups: initialGroups }: { dojo: string; initial: ModifierDef[]; groups: ModifierGroup[] }) {
  const [state, action, pending] = useActionState(saveModifierCatalog, {} as Res);
  const [defs, setDefs] = useState<ModifierDef[]>(initial);
  const [groups, setGroups] = useState<ModifierGroup[]>(initialGroups);
  const setDef = (i: number, p: Partial<ModifierDef>) => setDefs(defs.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const setEff = (i: number, p: Partial<ModifierEffect>) => {
    const e: ModifierEffect = { ...defs[i].effect, ...p };
    for (const k of Object.keys(e) as (keyof ModifierEffect)[]) if (e[k] === undefined || e[k] === "" || (Array.isArray(e[k]) && !(e[k] as unknown[]).length)) delete e[k];
    setDef(i, { effect: e });
  };
  const setGroup = (i: number, p: Partial<ModifierGroup>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const add = (kind: "buff" | "nerf") => {
    let key = `${kind}_${defs.length + 1}`;
    while (defs.some((d) => d.key === key)) key += "x";
    setDefs([...defs, { key, label: kind === "buff" ? "New buff" : "New nerf", kind, effect: {}, group: null, enabled: true }]);
  };
  const addGroup = () => {
    let key = `group_${groups.length + 1}`;
    while (groups.some((g) => g.key === key)) key += "x";
    setGroups([...groups, { key, name: "New group", max: 1 }]);
  };
  const delGroup = (i: number) => { const k = groups[i].key; setGroups(groups.filter((_, j) => j !== i)); setDefs(defs.map((d) => (d.group === k ? { ...d, group: null } : d))); };
  const label = (cls: string, text: string, el: React.ReactNode) => <label className={`text-xs text-ink-soft ${cls}`}>{text}{el}</label>;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="catalog" value={JSON.stringify({ defs, groups })} />

      <section className="card space-y-3 p-4">
        <h2 className="h-display text-xl font-semibold">Groups</h2>
        <p className="text-sm text-ink-soft">A group limits how many <i>different</i> buffs or nerfs from it can land on the same fighter in one bout. Limit <b>1</b> makes it an OR group (only one of them; in the recorder the new pick replaces the old one). Leave it blank for no limit.</p>
        <div className="space-y-2">
          {groups.map((g, i) => (
            <div key={g.key} className="flex flex-wrap items-end gap-2">
              {label("flex-1 min-w-[160px]", "Name", <input className="input mt-1 text-sm" value={g.name} onChange={(e) => setGroup(i, { name: e.target.value })} />)}
              {label("w-28", "Limit per fighter", <input className="input num mt-1 text-sm" inputMode="numeric" value={g.max ?? ""} placeholder="No limit" onChange={(e) => setGroup(i, { max: num(e.target.value) ?? null })} />)}
              <span className="pb-2 text-xs text-ink-soft">{g.max === 1 ? "OR" : g.max ? `max ${g.max}` : "no limit"} · {defs.filter((d) => d.group === g.key).map((d) => d.label).join(", ") || "empty"}</span>
              <button type="button" className="btn py-1 text-xs" onClick={() => delGroup(i)}>Remove</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn py-1 text-sm" onClick={addGroup}>+ Add a group</button>
      </section>

      {(["buff", "nerf"] as const).map((kind) => (
        <section key={kind} className="card space-y-3 p-4">
          <h2 className="h-display text-xl font-semibold">{kind === "buff" ? "Buffs (on the buyer)" : "Nerfs (on the opponent)"}</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {defs.map((d, i) => d.kind !== kind ? null : (
              <div key={d.key} className={`space-y-2 rounded-xl border border-line p-3 ${d.enabled === false ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-end gap-2">
                  {label("flex-1 min-w-[160px]", "Name", <input className="input mt-1 text-sm" value={d.label} onChange={(e) => setDef(i, { label: e.target.value })} />)}
                  {label("", "Group", <select className="input mt-1 text-sm" value={d.group ?? ""} onChange={(e) => setDef(i, { group: e.target.value || null })}><option value="">None</option>{groups.map((g) => <option key={g.key} value={g.key}>{g.name}</option>)}</select>)}
                  <label className="flex items-center gap-1 pb-2 text-xs"><input type="checkbox" checked={d.enabled !== false} onChange={(e) => setDef(i, { enabled: e.target.checked })} /> On</label>
                </div>
                {label("block", "Market item it comes from (exact name; blank = recorder only)", <input className="input mt-1 text-sm" value={d.shopItem ?? ""} onChange={(e) => setDef(i, { shopItem: e.target.value || undefined })} />)}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {label("", "Points per ippon", <input className="input num mt-1 text-sm" inputMode="numeric" value={d.effect.ipponValue ?? ""} placeholder="1" onChange={(e) => setEff(i, { ipponValue: num(e.target.value) })} />)}
                  {label("", "Ippon needed to win", <input className="input num mt-1 text-sm" inputMode="numeric" value={d.effect.ipponToWin ?? ""} placeholder="2" onChange={(e) => setEff(i, { ipponToWin: num(e.target.value) })} />)}
                  {label("", "Head start (ippon)", <input className="input num mt-1 text-sm" inputMode="numeric" value={d.effect.headStart ?? ""} placeholder="0" onChange={(e) => setEff(i, { headStart: num(e.target.value) })} />)}
                  {label("", "Starts with hansoku", <input className="input num mt-1 text-sm" inputMode="numeric" value={d.effect.startHansoku ?? ""} placeholder="0" onChange={(e) => setEff(i, { startHansoku: num(e.target.value) })} />)}
                  {label("", "Toriketsu (ippon cancelled)", <input className="input num mt-1 text-sm" inputMode="numeric" value={d.effect.toriketsu ?? ""} placeholder="0" onChange={(e) => setEff(i, { toriketsu: num(e.target.value) })} />)}
                  <label className="flex items-end gap-1 pb-2 text-xs"><input type="checkbox" checked={!!d.effect.halfPoint} onChange={(e) => setEff(i, { halfPoint: e.target.checked || undefined })} /> ½ ippon tiebreak</label>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs"><span className="text-ink-soft">Doesn&apos;t score:</span>
                  {TARGETS.map(([t, n]) => (
                    <label key={t} className="flex items-center gap-1"><input type="checkbox" checked={!!d.effect.bannedTargets?.includes(t)} onChange={(e) => setEff(i, { bannedTargets: e.target.checked ? [...(d.effect.bannedTargets ?? []), t] : (d.effect.bannedTargets ?? []).filter((x) => x !== t) })} /> {n}</label>
                  ))}
                </div>
                {label("block", "Shinpan note (rules the recorder can't score, e.g. no hiki waza)", <input className="input mt-1 text-sm" value={d.effect.note ?? ""} onChange={(e) => setEff(i, { note: e.target.value || undefined })} />)}
                <div className="flex items-center justify-between text-xs text-ink-soft">
                  <span>id: {d.key}</span>
                  <button type="button" className="text-shu underline" onClick={() => setDefs(defs.filter((_, j) => j !== i))}>Delete</button>
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="btn py-1 text-sm" onClick={() => add(kind)}>+ Add a {kind}</button>
        </section>
      ))}

      <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-xl bg-paper/90 p-2 backdrop-blur">
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save buffs &amp; nerfs</button>
        {state.error && <p className="text-sm text-shu">{state.error}</p>}
        {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
      </div>
    </form>
  );
}

