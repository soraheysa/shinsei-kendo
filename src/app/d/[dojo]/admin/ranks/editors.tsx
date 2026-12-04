"use client";
import { useActionState, useState } from "react";
import { awardAchievement, awardTitle, saveAchievements, saveTiers, saveTitles, setTitleIcon } from "../../actions";
import { TitleIcon } from "@/components/TitleIcon";
import { TITLE_METRICS, TITLE_TARGETS, titleMetricOf, titleMinLabel, type TitleDef } from "@/lib/engine/season";
import { DECREE_PLACEHOLDERS, DEFAULT_DECREE_MESSAGE, METRICS, decreeMessage, metricOf, rewardsOf, type AchievementDef } from "@/lib/engine/achievements";
import { needText } from "@/components/Achievements";
import { Fragment } from "react";
import { TierBadge, TIER_COLORS } from "@/components/ui";

type Res = { error?: string; ok?: string };
type TierRow = { name: string; role: string; min: number; color?: string; bonus?: number };

export function TierEditor({ dojo, initial }: { dojo: string; initial: TierRow[] }) {
  const [rows, setRows] = useState<TierRow[]>(initial);
  const [state, action, pending] = useActionState(saveTiers, {} as Res);
  const set = (i: number, patch: Partial<TierRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const sorted = [...rows].map((r, i) => ({ r, i })).sort((a, b) => b.r.min - a.r.min);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="tiers" value={JSON.stringify(rows)} />
      <div className="overflow-x-auto">
        <table className="tbl min-w-[720px]">
          <thead><tr><th>Badge</th><th>Tier name</th><th>Training role</th><th>From Elo</th><th>Season bonus</th><th>Colour</th><th /></tr></thead>
          <tbody>
            {sorted.map(({ r, i }, pos) => (
              <tr key={i}>
                <td><TierBadge tier={{ rank: pos + 1, name: r.name || "—", role: r.role, min: r.min, color: r.color }} small /></td>
                <td><input className="input py-1 text-sm" value={r.name} onChange={(e) => set(i, { name: e.target.value })} required maxLength={30} /></td>
                <td><input className="input py-1 text-sm" value={r.role} onChange={(e) => set(i, { role: e.target.value })} maxLength={40} /></td>
                <td>{pos === sorted.length - 1 ? <span className="text-xs text-ink-soft">0 (everyone below)</span>
                  : <input className="input w-24 py-1 text-sm" type="number" min={1} value={r.min} onChange={(e) => set(i, { min: Number(e.target.value) })} />}</td>
                <td><input className="input w-20 py-1 text-sm" type="number" min={0} step={1} value={r.bonus ?? 0} onChange={(e) => set(i, { bonus: Number(e.target.value) })} aria-label="Season bonus" /></td>
                <td>
                  <select className="input py-1 text-sm" value={r.color ?? ""} onChange={(e) => set(i, { color: e.target.value || undefined })}>
                    <option value="">By name</option>
                    {TIER_COLORS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
                  </select>
                </td>
                <td><button type="button" className="btn py-1 text-xs" disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setRows([...rows, { name: "", role: "", min: Math.max(...rows.map((r) => r.min)) + 80 }])}>Add tier</button>
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save tiers"}</button>
      </div>
      <p className="text-xs text-ink-soft">Tiers are ordered by their starting Elo; the lowest one always starts at 0. Changing bands re-tiers everyone immediately (Elo itself doesn&apos;t change). Season bonus = SHC paid at the season reset to members who finish the season in that tier (with at least one bout that season).</p>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

export function AchievementEditor({ dojo, initial, decreeDefault }: { dojo: string; initial: AchievementDef[]; custom?: boolean; decreeDefault?: string | null }) {
  const [decree, setDecree] = useState(decreeDefault || DEFAULT_DECREE_MESSAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<AchievementDef[]>(initial.map((a) => ({ ...a, enabled: a.enabled !== false })));
  const [saved, action, saving] = useActionState(saveAchievements, {} as Res);
  // No "reset to defaults" button (Sò, 2026-12-04: too easy to misclick).
  const state = saved;
  const pending = saving;
  const set = (i: number, patch: Partial<AchievementDef>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setLevel = (i: number, l: number, v: number) => set(i, { levels: rows[i].levels.map((x, k) => (k === l ? v : x)) as [number, number, number] });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="catalog" value={JSON.stringify(rows)} />
      {/* Congratulation decree message (Sò, 2026-12-04): the club default here, per achievement and per medal under "Message". */}
      <label className="block text-sm font-medium">Decree message (default for every achievement)
        <textarea name="decree_message" className="input mt-1 min-h-[4.5rem] text-sm font-normal" maxLength={400} value={decree} onChange={(e) => setDecree(e.target.value)} />
      </label>
      <p className="text-xs text-ink-soft">Shown on the congratulation decree when a member unlocks a medal. Use {DECREE_PLACEHOLDERS.map((p) => `{${p}}`).join(" ")} to fill in the member, achievement, medal, what they did, group and reward. Give an achievement its own message, or one per medal, with its “Message” button.{decree !== DEFAULT_DECREE_MESSAGE && <> <button type="button" className="underline" onClick={() => setDecree(DEFAULT_DECREE_MESSAGE)}>Use the original wording</button></>}</p>
      <div className="overflow-x-auto">
        <table className="tbl min-w-[1380px]">
          <thead><tr><th>On</th><th title="Resets each season">Season</th><th>Name</th><th>Group</th><th>Counts</th><th>Bronze</th><th>Silver</th><th>Gold</th><th title="SHC paid the first time a member reaches bronze / silver / gold">Unlock reward (SHC)</th><th /><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const m = metricOf(r.metric);
              const custom = !!(r.message?.trim() || r.medalMessages?.some((x) => x?.trim()));
              const setMedalMsg = (l: number, v: string) => set(i, { medalMessages: [0, 1, 2].map((k) => (k === l ? v : r.medalMessages?.[k] ?? "")) as [string, string, string] });
              const sample = (l: 1 | 2 | 3) => decreeMessage(r, l, { member: "Minh Anh", name: r.name || "this achievement", medal: ["Bronze", "Silver", "Gold"][l - 1], feat: m ? needText(m, r.levels[l - 1], []) : "", group: r.group, reward: String(rewardsOf(r)[l - 1]), currency: "SHC" }, decree);
              return (
                <Fragment key={r.key}>
                <tr className={r.enabled === false ? "opacity-50" : ""}>
                  <td><input type="checkbox" checked={r.enabled !== false} onChange={(e) => set(i, { enabled: e.target.checked })} aria-label="Enabled" /></td>
                  <td><input type="checkbox" checked={!!r.seasonal} onChange={(e) => set(i, { seasonal: e.target.checked })} aria-label="Resets each season" /></td>
                  <td><input className="input min-w-[14rem] py-1 text-sm" aria-label="Name" value={r.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={40} /></td>
                  <td><input className="input w-32 py-1 text-sm" value={r.group} onChange={(e) => set(i, { group: e.target.value })} maxLength={30} list="ach-groups" /></td>
                  <td>
                    <select className="input min-w-[13rem] py-1 text-sm" value={r.metric} onChange={(e) => set(i, { metric: e.target.value })}>
                      {METRICS.map((x) => <option key={x.key} value={x.key}>{x.unit}</option>)}
                    </select>
                  </td>
                  {[0, 1, 2].map((l) => (
                    <td key={l}>{m?.kind === "manual" ? <span className="text-xs text-ink-soft">by hand</span>
                      : <input className="input w-20 py-1 text-sm" type="number" step="any" min={0} value={r.levels[l]} onChange={(e) => setLevel(i, l, Number(e.target.value))} />}</td>
                  ))}
                  <td><div className="flex gap-1">{[0, 1, 2].map((l) => (
                    <input key={l} className="input w-16 py-1 text-sm" type="number" min={0} step={1} aria-label={["Bronze", "Silver", "Gold"][l] + " unlock reward"} value={rewardsOf(r)[l]}
                      onChange={(e) => set(i, { rewards: rewardsOf(r).map((x, k) => (k === l ? Math.max(0, Math.round(Number(e.target.value) || 0)) : x)) as [number, number, number] })} />))}</div></td>
                  <td><button type="button" className={`btn py-1 text-xs ${custom ? "border-ai text-ai" : ""}`} aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>Message{custom ? " ✎" : ""}</button></td>
                  <td><button type="button" className="btn py-1 text-xs" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Delete</button></td>
                </tr>
                {open === r.key && (
                  <tr>
                    <td colSpan={11} className="bg-[color-mix(in_srgb,var(--ai)_5%,transparent)]">
                      <div className="grid gap-2 py-2 md:grid-cols-2">
                        <label className="text-xs text-ink-soft md:col-span-2">Message for all medals of {r.name || "this achievement"} (empty = the default above)
                          <textarea className="input mt-1 min-h-[3.5rem] text-sm" maxLength={400} value={r.message ?? ""} placeholder={decree} onChange={(e) => set(i, { message: e.target.value })} />
                        </label>
                        {(["Bronze", "Silver", "Gold"] as const).map((label, l) => (
                          <label key={label} className="text-xs text-ink-soft">{label} only (optional)
                            <textarea className="input mt-1 min-h-[3rem] text-sm" maxLength={400} value={r.medalMessages?.[l] ?? ""} placeholder="Same as above" onChange={(e) => setMedalMsg(l, e.target.value)} />
                            <span className="mt-1 block italic">Preview: {sample((l + 1) as 1 | 2 | 3)}</span>
                          </label>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <datalist id="ach-groups">{[...new Set(rows.map((r) => r.group))].map((g) => <option key={g} value={g} />)}</datalist>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setRows([...rows, { key: `a${Date.now().toString(36)}`, name: "", group: "Shiai", metric: "wins", levels: [1, 5, 10], enabled: true }])}>Add achievement</button>
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save achievements"}</button>
      </div>
      <p className="text-xs text-ink-soft">For “peak tier”, use tier numbers (1 = top tier), going down from bronze to gold. “Awarded by the board” achievements are given by hand below. Turning one off hides it without losing its settings. Ticked “Season” achievements count only the current semester and start again at each season reset; the rest count the whole history. The unlock reward is paid once per medal, the first time a member reaches it, and shows on their congratulation decree.</p>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

export function AwardForm({ dojo, achievements, members }: { dojo: string; achievements: { key: string; name: string }[]; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(awardAchievement, {} as Res);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-xs text-ink-soft">Achievement<select name="achievement" className="input mt-1 text-sm" required>{achievements.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}</select></label>
      <label className="text-xs text-ink-soft">Member<select name="member" className="input mt-1 text-sm" required defaultValue=""><option value="" disabled>Choose</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label className="text-xs text-ink-soft">Medal<select name="level" className="input mt-1 text-sm" defaultValue="1"><option value="1">Bronze</option><option value="2">Silver</option><option value="3">Gold</option><option value="0">Take back</option></select></label>
      <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save</button>
      {state.error && <p className="w-full text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="w-full text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

const GROUPS = ["Elo", "W/D/L", "Ippon", "Bouts", "SHC", "Board"] as const;

export function TitleEditor({ dojo, initial }: { dojo: string; initial: TitleDef[]; custom?: boolean }) {
  const [rows, setRows] = useState<TitleDef[]>(initial.map((t) => ({ ...t, enabled: t.enabled !== false })));
  const [saved, action, saving] = useActionState(saveTitles, {} as Res);
  // No "reset to defaults" button (Sò, 2026-12-04: too easy to misclick).
  const state = saved;
  const pending = saving;
  const set = (i: number, patch: Partial<TitleDef>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="titles" value={JSON.stringify(rows)} />
      <div className="overflow-x-auto">
        <table className="tbl min-w-[760px]">
          <thead><tr><th>On</th><th>Title</th><th>Won by</th><th>When</th><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={r.enabled === false ? "opacity-50" : ""}>
                <td><input type="checkbox" checked={r.enabled !== false} onChange={(e) => set(i, { enabled: e.target.checked })} aria-label="Enabled" /></td>
                <td><input className="input min-w-[14rem] py-1 text-sm" aria-label="Name" value={r.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={40} /></td>
                <td className="space-y-1">
                  <select className="input min-w-[13rem] py-1 text-sm" value={r.metric} onChange={(e) => set(i, { metric: e.target.value, chance: null, target: null, min: null })}>
                    {GROUPS.map((g) => (
                      <optgroup key={g} label={g}>
                        {TITLE_METRICS.filter((m) => m.group === g && (!m.hidden || m.key === r.metric)).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {titleMetricOf(r.metric)?.chance && (
                    <div className="flex items-center gap-1 text-xs">
                      <select className="input w-auto py-0.5 text-xs" value={r.chance?.op ?? ""} onChange={(e) => set(i, { chance: e.target.value ? { op: e.target.value as "under" | "over", pct: r.chance?.pct ?? 35 } : null })}>
                        <option value="">In total</option><option value="under">With win chance under</option><option value="over">With win chance over</option>
                      </select>
                      {r.chance && <><input className="input num w-14 py-0.5 text-xs" inputMode="numeric" value={r.chance.pct} onChange={(e) => set(i, { chance: { op: r.chance!.op, pct: Number(e.target.value.replace(/\D/g, "")) || 0 } })} />%</>}
                    </div>
                  )}
                  {!titleMetricOf(r.metric)?.manual && (
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                      <select className="input w-auto py-0.5 text-xs" value={r.min != null ? "min" : "top"} onChange={(e) => set(i, { min: e.target.value === "min" ? (r.min ?? 50) : null })}>
                        <option value="top">Top member only</option><option value="min">Everyone reaching an amount</option>
                      </select>
                      {r.min != null && <><span className="text-ink-soft">{titleMinLabel(r.metric)} ≥</span><input className="input num w-16 py-0.5 text-xs" inputMode="numeric" value={r.min} onChange={(e) => set(i, { min: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></>}
                    </div>
                  )}
                  {titleMetricOf(r.metric)?.target && (
                    <select className="input w-auto py-0.5 text-xs" value={r.target ?? ""} onChange={(e) => set(i, { target: e.target.value || null })}>
                      <option value="">All ippon</option>{TITLE_TARGETS.map(([k, l]) => <option key={k} value={k}>{l} only</option>)}
                    </select>
                  )}
                </td>
                <td>{r.metric === "manual"
                  ? <select className="input py-1 text-sm" value={r.anytime ? "any" : "season"} onChange={(e) => set(i, { anytime: e.target.value === "any" })}><option value="season">At season end</option><option value="any">Any time</option></select>
                  : <span className="text-xs text-ink-soft">At season end</span>}</td>
                <td><button type="button" className="btn py-1 text-xs" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setRows([...rows, { key: `t${Date.now().toString(36)}`, name: "", metric: "manual", enabled: true }])}>Add title</button>
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save titles"}</button>
      </div>
      <p className="text-xs text-ink-soft">Titles are given once per season at the season reset. Automatic titles go to the top member that season (ties share it), or, if you set an amount, to everyone who reaches it (for example Elo gained ≥ 100). At least one bout that season is needed. Win chance is each member&apos;s pre-bout Elo chance; a drawn-out bout ran to the end of the timer or into encho. “Picked by the board” titles are chosen on the season reset page, or, if set to “Any time”, given below whenever the board decides (for example a taikai medal). Titles already given stay on profiles.</p>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

export function TitleAwardForm({ dojo, titles, members }: { dojo: string; titles: { key: string; name: string }[]; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(awardTitle, {} as Res);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-xs text-ink-soft">Title<select name="title" className="input mt-1 text-sm" required>{titles.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
      <label className="text-xs text-ink-soft">Member<select name="member" className="input mt-1 text-sm" required defaultValue=""><option value="" disabled>Choose</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label className="text-xs text-ink-soft">Action<select name="take" className="input mt-1 text-sm" defaultValue="0"><option value="0">Give</option><option value="1">Take back</option></select></label>
      <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save</button>
      {state.error && <p className="w-full text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="w-full text-sm text-ok">{state.ok}</p>}
    </form>
  );
}

const ICON_PICKS = ["🏆", "👑", "🔥", "⚡", "🐉", "🦅", "🗡️", "🛡️", "🎯", "💎", "🌸", "🌙", "☀️", "🥷", "🐯", "💪"];

/** One title's icon: tap an emoji, type your own, or upload a small image (Sò, 2026-12-04: Level 3+). */
export function TitleIconForm({ dojo, title, current }: { dojo: string; title: { key: string; name: string }; current: string | null }) {
  const [state, action, pending] = useActionState(setTitleIcon, {} as Res);
  const [emoji, setEmoji] = useState(current && !current.startsWith("https://") ? current : "");
  return (
    <form action={action} className="space-y-2 rounded-xl border border-line p-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="title" value={title.key} />
      <div className="flex items-center gap-2 font-semibold"><span className="text-xl"><TitleIcon icon={current} /></span>{title.name}</div>
      <div className="flex flex-wrap gap-1">
        {ICON_PICKS.map((e) => (
          <button key={e} type="button" onClick={() => setEmoji(e)} className={`press grid h-8 w-8 place-items-center rounded-lg border text-lg ${emoji === e ? "border-brand bg-[color-mix(in_srgb,var(--brand)_12%,transparent)]" : "border-line"}`} aria-label={`Use ${e}`}>{e}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2 text-xs text-ink-soft">
        <label>Emoji<input name="emoji" value={emoji} onChange={(e) => setEmoji(e.target.value)} className="input mt-1 w-20 text-center text-base" placeholder="★" maxLength={16} /></label>
        <label>or an image (PNG, JPG, WebP, GIF, under 512 KB)<input name="image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="input mt-1 text-sm" /></label>
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save icon</button>
        {current && <button className="btn" name="clear" value="1" disabled={pending}>Reset to ★</button>}
      </div>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
