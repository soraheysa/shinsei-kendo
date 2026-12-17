"use client";
import { useActionState, useState } from "react";
import { assignQuest, createTask, finishQuest, pickQuest, updateTask } from "../actions";
import { QUEST_TYPES, questType } from "@/lib/engine/quests";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="w-full text-sm text-shu">{s.error}</p>}{s?.ok && <p className="w-full text-sm text-ok">{s.ok}</p>}</>);

export interface QuestInfo { id: string; title: string; description: string | null; reward: number; repeatable: boolean; category: string; subtype: string | null; postedAs?: string; unitLabel?: string | null; maxUnits?: number | null; forMembers?: string[]; eventOn?: string | null }

/** A tappable icon tile backed by a radio input (Sò, 2026-12-04: icons instead of dropdowns). */
function Tile({ name, value, checked, onChange, icon, label, small, color }: { name: string; value: string; checked: boolean; onChange: () => void; icon: string; label: string; small?: boolean; color?: string }) {
  return (
    <label style={color && checked ? { borderColor: color, background: `color-mix(in srgb, ${color} 14%, transparent)` } : undefined} className={`press flex cursor-pointer items-center gap-2 rounded-xl border-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${small ? "px-3 py-1.5 text-sm" : "flex-col justify-center px-2 py-3 text-center text-sm"} ${checked ? "border-brand bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] font-semibold" : "border-line hover:border-ink-soft"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
      <span aria-hidden className={small ? "text-lg leading-none" : "text-3xl leading-none"}>{icon}</span>
      <span>{label}</span>
    </label>
  );
}

export function QuestEditor({ dojo, quest, postAs, choreNote, feeRate = 0.05, balance, currency = "SHC", players = [], roster = players }: { dojo: string; quest?: QuestInfo; postAs?: { key: string; label: string }[]; choreNote?: string; feeRate?: number; balance?: number; currency?: string; players?: { id: string; name: string }[]; roster?: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(quest ? updateTask : createTask, {} as S);
  const [cat, setCat] = useState(quest?.category ?? "stamina");
  const [as, setAs] = useState(quest?.postedAs ?? postAs?.[0]?.key ?? "self");
  const [reward, setReward] = useState(quest?.reward ?? 0);
  const [maxUnits, setMaxUnits] = useState(quest?.maxUnits ?? 0);
  // Taikai quests are for the members the board picks (Sò, 2026-12-05), never personal.
  const taikai = cat === "taikai";
  const [picked, setPicked] = useState<string[]>(quest?.forMembers ?? []);
  const boardAs = postAs?.filter((o) => o.key !== "self") ?? [];
  const asShown = taikai && as === "self" ? boardAs[0]?.key ?? "self" : as;
  const personal = asShown === "self";
  // A donation quest pays per unit (Sò, 2026-12-04); a personal one holds the reward for every unit it can pay.
  const donation = cat === "donation";
  const hold = donation ? reward * maxUnits : reward;
  const fee = hold > 0 ? Math.max(1, Math.ceil(hold * feeRate - 1e-9)) : 0;
  const locked = !!quest && personal;
  const subs = questType(cat).subtypes;
  const [sub, setSub] = useState(quest?.subtype ?? questType(quest?.category ?? "stamina").subtypes[0]?.key ?? "");
  return (
    <form action={action} className="grid gap-2 text-sm sm:grid-cols-2">
      <input type="hidden" name="dojo" value={dojo} />
      {quest && <input type="hidden" name="id" value={quest.id} />}
      {!quest && postAs && cat === "chore" && (
        <p className="text-xs text-ink-soft sm:col-span-2"><input type="hidden" name="as" value="emb" />🧹 {choreNote ?? "Chores are EMB quests, paid from the EMB wallet."}</p>
      )}
      {!quest && postAs && cat !== "chore" && (
        <label className="space-y-1 sm:col-span-2">Given by
          <select name="as" className="input" value={asShown} onChange={(e) => setAs(e.target.value)}>
            {(taikai ? boardAs : postAs).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      )}
      <fieldset className="space-y-1 sm:col-span-2">
        <legend>Type</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {QUEST_TYPES.filter((t) => t.key !== "creative" && (!quest || ((t.key === "bounty") === (quest.category === "bounty") && (t.key === "taikai") === (quest.category === "taikai"))) && (t.key !== "taikai" || !!quest || boardAs.length > 0)).map((t) => (
            <Tile key={t.key} name="category" value={t.key} checked={cat === t.key} onChange={() => { setCat(t.key); setSub(t.subtypes[0]?.key ?? ""); }} icon={t.icon} label={t.label} color={t.color} />
          ))}
        </div>
      </fieldset>
      {subs.length > 0 && (
        <fieldset className="space-y-1 sm:col-span-2" key={cat}>
          <legend>{cat === "bounty" ? "Bounty for" : taikai ? "Goal" : "Kind"}</legend>
          <div className="flex flex-wrap gap-2">
            {subs.map((x) => <Tile key={x.key} small name="subtype" value={x.key} checked={sub === x.key} onChange={() => setSub(x.key)} icon={x.icon ?? "•"} label={x.label} />)}
          </div>
        </fieldset>
      )}
      {cat === "bounty" && !quest && (
        <label className="space-y-1 sm:col-span-2">Bounty on
          <select name="target" className="input" required defaultValue="">
            <option value="" disabled>Pick a player…</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="block text-xs text-ink-soft">Nobody picks a bounty: only fighters with a lower Elo than this player can collect it. The first one whose recorded bout meets it gets the claim, and you (the giver) confirm it.</span>
        </label>
      )}
      {taikai && (
        <>
          <fieldset className="space-y-1 sm:col-span-2">
            <legend>For these members <span className="text-xs text-ink-soft">({picked.length} picked; each gets it straight away and is paid once)</span></legend>
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line p-2">
              {roster.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <label key={p.id} className={`press cursor-pointer rounded-full border px-2.5 py-1 text-xs ${on ? "border-brand bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] font-semibold" : "border-line"}`}>
                    <input type="checkbox" name="for" value={p.id} checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])} className="sr-only" />{p.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="space-y-1 sm:col-span-2">Tournament day (optional)<input name="event_on" type="date" className="input" defaultValue={quest?.eventOn ?? ""} /><span className="block text-xs text-ink-soft">Members report it from this day on. After the day the quest expires: it leaves the board but can still be reported.</span></label>
        </>
      )}
      <label className="space-y-1 sm:col-span-2">Title<input name="title" className="input" defaultValue={quest?.title} placeholder={taikai ? "e.g. Saigon Open 2027: fight in the individual division" : "e.g. 300 hayasuburi after practice"} required maxLength={120} /></label>
      <label className="space-y-1 sm:col-span-2">Details<textarea name="description" className="input" rows={3} defaultValue={quest?.description ?? ""} placeholder="What counts as done, who to show it to, deadline…" maxLength={1000} /></label>
      {donation && (
        <>
          <label className="space-y-1">Unit<input name="unit_label" className="input" defaultValue={quest?.unitLabel ?? ""} placeholder="e.g. kendogi, snack box (default: item)" maxLength={40} /></label>
          <label className="space-y-1">Most units paid{personal ? "" : " (optional)"}<input name="max_units" className="input num" inputMode="numeric" defaultValue={quest?.maxUnits ?? ""} required={personal} readOnly={locked} placeholder={personal ? "e.g. 5" : "No limit"} onChange={(e) => setMaxUnits(Math.floor(Number(e.target.value.replace(/\D/g, ""))) || 0)} /></label>
        </>
      )}
      <label className="space-y-1">{donation ? `Reward per unit (${currency})` : `Reward (${currency})`}<input name="reward" className="input num" inputMode="numeric" defaultValue={quest?.reward} required readOnly={locked} onChange={(e) => setReward(Math.floor(Number(e.target.value.replace(/\D/g, ""))) || 0)} /></label>
      {personal
        ? <p className="self-end pb-2 text-xs text-ink-soft">{quest ? `A personal quest's reward${donation ? " and unit cap are" : " is"} fixed once posted. It pays out once.` : <>Paid from your wallet: <b className="num">{hold.toLocaleString("en-US")}</b> held for the reward{donation ? <> ({reward.toLocaleString("en-US")} × {maxUnits || 0} units)</> : null} + <b className="num">{fee.toLocaleString("en-US")}</b> fee ({Math.round(feeRate * 100)}%) = <b className="num">{(hold + fee).toLocaleString("en-US")}</b> {currency}{balance != null && hold + fee > balance ? <span className="text-shu"> (you have {balance.toLocaleString("en-US")})</span> : null}. Pays out once{donation ? "; units you don't confirm come back to you" : ""}; withdraw it before anyone takes it to get the reward back.</>}</p>
        : cat === "bounty" ? <p className="self-end pb-2 text-xs text-ink-soft">A bounty pays once.</p>
        : taikai ? <p className="self-end pb-2 text-xs text-ink-soft">Pays each picked member once: <b className="num">{(reward * picked.length).toLocaleString("en-US")}</b> {currency} in all if everyone makes it.</p>
        : <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="repeatable" defaultChecked={quest?.repeatable} /> Can be done more than once</label>}
      <button className="btn btn-primary sm:col-span-2" disabled={pending}>{quest ? "Save quest" : "Post quest"}</button>
      <Msg s={state} />
    </form>
  );
}

export function PickQuest({ dojo, task, disabled, reason, compact }: { dojo: string; task: string; disabled?: boolean; reason?: string | null; compact?: boolean }) {
  const [state, action, pending] = useActionState(pickQuest, {} as S);
  // Home page row (Sò 2026-12-16): a small "Take" button; errors show as its tooltip-sized line.
  if (compact) return (
    <form action={action} className="shrink-0 text-right">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <button className="btn btn-primary px-3 py-1 text-sm" disabled={pending || disabled || Boolean(state.ok)}>{state.ok ? "Taken ✓" : pending ? "Taking…" : "Take"}</button>
      {state.error && <p className="max-w-40 text-xs text-shu">{state.error}</p>}
    </form>
  );
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <button className="btn btn-primary w-full justify-center" disabled={pending || disabled} title={reason ?? undefined}>Take quest</button>
      {reason && <p className="text-xs text-ink-soft">{reason}</p>}
      <Msg s={state} />
    </form>
  );
}

export function FinishQuest({ dojo, claim, units, locked }: { dojo: string; claim: string; units?: { name: string; max: number | null }; locked?: boolean }) {
  const [state, action, pending] = useActionState(finishQuest, {} as S);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={claim} />
      {units && (
        <label className="flex w-full items-center gap-2 text-sm">How many {units.name}s
          <input name="units" type="number" min={1} max={units.max ?? undefined} defaultValue={1} required className="input num w-24 py-1" />
          {units.max ? <span className="text-xs text-ink-soft">up to {units.max}</span> : null}
        </label>
      )}
      <input name="note" className="input min-w-0 flex-1 py-1 text-sm" placeholder="What you did (optional)" maxLength={300} />
      <button className="btn btn-primary py-1" disabled={pending || locked}>Done</button>
      <Msg s={state} />
    </form>
  );
}

export function AssignQuest({ dojo, task, members }: { dojo: string; task: string; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(assignQuest, {} as S);
  return (
    <form action={action} className="flex flex-wrap gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <select name="member" className="input min-w-0 flex-1 py-1" required defaultValue="">
        <option value="" disabled>Give to a member…</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <button className="btn py-1" disabled={pending}>Give</button>
      <Msg s={state} />
    </form>
  );
}
