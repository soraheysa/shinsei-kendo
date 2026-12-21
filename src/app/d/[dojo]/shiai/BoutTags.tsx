"use client";
import { useActionState, useEffect, useState } from "react";
import type { IpponDetail, Kamae, Side } from "@/lib/engine/live";
import { CATEGORY_LABEL, KAMAE, KAMAE_LABEL, TIMING_LABEL, detailQuestions, wazaTags } from "@/lib/engine/tags";
import { confirmBoutTags } from "./tagActions";

type S = { error?: string; ok?: string };
export interface TagIppon { id: string; side: Side; target: "M" | "K" | "D" | "T"; clock: string; technique?: string; detail?: IpponDetail; kamae?: Kamae; oppKamae?: Kamae }
const STRIKE: Record<string, string> = { M: "Men", K: "Kote", D: "Dō", T: "Tsuki" };

/** BoT and above: check and confirm one bout's waza, detail and starting kamae (Sò 2026-12-19). */
export function BoutTags({ dojo, matchId, label, names, start, ippons, techniques, confirmed }: {
  dojo: string; matchId: string; label: string; names: Record<Side, string>; start: Record<Side, Kamae | null>;
  ippons: TagIppon[]; techniques: Record<string, string[]>; confirmed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(confirmBoutTags, {} as S);
  const [tech, setTech] = useState<Record<string, string>>(() => Object.fromEntries(ippons.map((i) => [i.id, i.technique ?? ""])));
  useEffect(() => { if (state?.ok) { const t = setTimeout(() => setOpen(false), 1200); return () => clearTimeout(t); } }, [state]);
  return (
    <>
      <button type="button" className={`text-xs hover:underline ${confirmed ? "text-ok" : "text-ai"}`} onClick={() => setOpen(true)}>{confirmed ? "Tags ✓" : "Tags"}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" data-no-pull onClick={() => setOpen(false)}>
          <form action={action} className="card max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto p-4 text-left" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="h-display text-lg font-semibold">Confirm tags</h3>
              <p className="text-xs text-ink-soft">{label}. The waza sets shikake / ōji and the timing.</p>
            </div>
            <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="match" value={matchId} />
            <div className="grid grid-cols-2 gap-2 text-sm">
              {(["red", "white"] as const).map((s) => (
                <label key={s}><span className={s === "red" ? "text-shu" : ""}>{names[s]}</span> starts in
                  <select name={`kamae:${s}`} className="input mt-1" defaultValue={start[s] ?? "chudan"}>{KAMAE.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
                </label>
              ))}
            </div>
            {ippons.length === 0 && <p className="text-sm text-ink-soft">No ippon from a strike in this bout.</p>}
            {ippons.map((i) => {
              const q = detailQuestions(i.target, i.kamae, i.oppKamae);
              const tg = wazaTags(tech[i.id]);
              const list = techniques[i.target] ?? [];
              const opts = i.technique && !list.includes(i.technique) ? [i.technique, ...list] : list;
              return (
                <fieldset key={i.id} className="space-y-2 rounded border border-line p-2 text-sm">
                  <legend className="px-1 text-xs"><span className={i.side === "red" ? "text-shu" : ""}>{names[i.side]}</span> · {STRIKE[i.target]} at {i.clock}{i.kamae ? ` · ${KAMAE_LABEL[i.kamae]}${i.oppKamae ? ` vs ${KAMAE_LABEL[i.oppKamae]}` : ""}` : ""}</legend>
                  <select name={`technique:${i.id}`} className="input" value={tech[i.id]} onChange={(e) => setTech((t) => ({ ...t, [i.id]: e.target.value }))}>
                    <option value="">Waza not set</option>{opts.map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <p className="text-xs text-ink-soft">{tg ? `${CATEGORY_LABEL[tg.category]} · ${TIMING_LABEL[tg.timing]}` : "No timing until a waza is set"}</p>
                  {(q.dou || q.grip || q.hand) && (
                    <div className="grid grid-cols-3 gap-2">
                      {q.dou && <select name={`dou:${i.id}`} className="input" defaultValue={i.detail?.dou ?? "sei"}><option value="sei">Sei dō</option><option value="gyaku">Gyaku dō</option></select>}
                      {q.grip && <select name={`grip:${i.id}`} className="input" defaultValue={i.detail?.grip ?? ""}><option value="">Hands –</option><option value="morote">Morote</option><option value="katate">Katate</option></select>}
                      {q.hand && <select name={`hand:${i.id}`} className="input" defaultValue={i.detail?.hand ?? ""}><option value="">Side –</option><option value="hidari">Hidari</option><option value="migi">Migi</option></select>}
                    </div>
                  )}
                </fieldset>
              );
            })}
            {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
            {state?.ok && <p className="text-sm font-medium text-ok">{state.ok}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
              <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Confirm tags"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
