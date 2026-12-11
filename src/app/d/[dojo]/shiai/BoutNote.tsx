"use client";
import { useActionState, useEffect, useState } from "react";
import { addBoutRemark } from "../p/[slug]/remarkActions";

type S = { error?: string; ok?: string };

/** BoT and above: add a coach note (remark) about a bout for the red fighter, the white fighter, or both. */
export function BoutNote({ dojo, matchId, red, white, label }: { dojo: string; matchId: string; red: string; white: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addBoutRemark, {} as S);
  useEffect(() => { if (state?.ok) { const t = setTimeout(() => setOpen(false), 1500); return () => clearTimeout(t); } }, [state]);
  return (
    <>
      <button type="button" className="text-xs text-ai hover:underline" onClick={() => setOpen(true)}>Add note</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" data-no-pull onClick={() => setOpen(false)}>
          <form action={action} className="card w-full max-w-md space-y-3 p-4 text-left" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="h-display text-lg font-semibold">Coach note</h3>
              <p className="text-xs text-ink-soft">{label}</p>
            </div>
            <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="match" value={matchId} />
            <fieldset className="flex flex-wrap gap-3 text-sm">
              <legend className="mb-1 text-sm">For</legend>
              <label className="flex items-center gap-1.5"><input type="radio" name="fighter" value="red" required /> {red} (red)</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="fighter" value="white" /> {white} (white)</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="fighter" value="both" /> Both</label>
            </fieldset>
            <textarea name="body" className="input" rows={4} maxLength={4000} required placeholder="What went well, what to work on" />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="private" /> BoT only</label>
              <button type="button" className="btn ml-auto" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save note"}</button>
            </div>
            {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
            {state?.ok && <p className="text-sm font-medium text-ok">{state.ok}</p>}
          </form>
        </div>
      )}
    </>
  );
}
