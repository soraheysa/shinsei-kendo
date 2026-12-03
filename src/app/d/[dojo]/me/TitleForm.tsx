"use client";
import { useActionState } from "react";
import { setShownTitle } from "../actions";

export function TitleForm({ dojo, options, current, disabled }: { dojo: string; options: { id: string; label: string }[]; current: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(setShownTitle, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm">Show next to my name
        <select name="award" className="input mt-1" defaultValue={current} disabled={disabled}>
          <option value="">No title</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <button className="btn btn-primary" disabled={pending || disabled} aria-busy={pending}>{pending ? "Saving…" : "Save"}</button>
      {state.error && <p className="w-full text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="w-full text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
