"use client";
import { useActionState } from "react";
import { setGameLink } from "../actions";

export function GameLinkForm({ dojo, url, note }: { dojo: string; url: string; note: string }) {
  const [state, action, pending] = useActionState(setGameLink, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input name="url" type="url" className="input" placeholder="https://… (leave empty for “coming soon”)" defaultValue={url} />
      <input name="note" className="input" placeholder="Short description (optional)" defaultValue={note} maxLength={280} />
      <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save</button>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
