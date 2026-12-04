"use client";
import { fmtElo } from "@/lib/format";
import { useActionState, useState } from "react";
import { recalibrate } from "../actions";

export interface RecalRow { id: string; name: string; rating: number; tier: string; balance: number }

/** Bulk set Elo and SHC. Blank = unchanged. Saved as logged adjustments. */
export function RecalibrateForm({ dojo, rows, currency, disabled, showElo = true, showShc = true, eloNeedsApproval = false }: { dojo: string; rows: RecalRow[]; currency: string; disabled?: boolean; showElo?: boolean; showShc?: boolean; eloNeedsApproval?: boolean }) {
  const [state, action, pending] = useActionState(recalibrate, {} as { error?: string; ok?: string });
  const [q, setQ] = useState("");
  const shown = rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <div className="flex flex-wrap gap-2 px-4">
        <input className="input max-w-xs" placeholder="Filter players" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter players" />
      </div>
      <div className="max-h-[28rem] overflow-auto">
        <table className="tbl">
          <thead><tr><th>Player</th><th className="text-right">Elo now</th>{showElo && <th>New Elo{eloNeedsApproval ? " (needs Admin approval)" : ""}</th>}<th className="text-right">{currency} now</th>{showShc && <th>New {currency}</th>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={shown.includes(r) ? "" : "hidden"}>
                <td>{r.name} <span className="text-xs text-ink-soft">{r.tier}</span></td>
                <td className="num text-right">{fmtElo(r.rating)}</td>
                {showElo && <td><input name={`elo_${r.id}`} type="number" step="1" min={0} max={4000} className="input w-28 py-1" placeholder={String(Math.round(r.rating))} aria-label={`New Elo for ${r.name}`} /></td>}
                <td className="num text-right">{r.balance}</td>
                {showShc && <td><input name={`shc_${r.id}`} type="number" step="1" min={0} className="input w-28 py-1" placeholder={String(r.balance)} aria-label={`New ${currency} for ${r.name}`} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
        <input name="reason" className="input max-w-md" placeholder="Reason (e.g. Season reset, sheet correction)" required minLength={3} disabled={disabled} />
        <button className="btn btn-primary" disabled={pending || disabled} aria-busy={pending}>{pending ? "Saving…" : "Save changes"}</button>
        {state.error && <span className="text-sm text-shu">{state.error}</span>}
        {state.ok && <span className="text-sm text-ok">{state.ok}</span>}
      </div>
    </form>
  );
}
