"use client";
import { useActionState } from "react";
import { createDefaultLogins } from "../../actions";

export function DefaultLogins({ dojo, count }: { dojo: string; count: number }) {
  const [state, action, pending] = useActionState(createDefaultLogins, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <p className="text-sm text-ink-soft">{count} member{count === 1 ? " has" : "s have"} an email on file but no sign-in account yet. Give them a temporary password; at first sign-in they must choose their own before they can use the site.</p>
      <div className="flex flex-wrap gap-2">
        <input name="password" type="text" minLength={8} required className="input max-w-56" placeholder="Temporary password (8+)" autoComplete="off" />
        <button className="btn btn-primary" disabled={pending || count === 0} aria-busy={pending}>{pending ? "Creating…" : `Create ${count} account${count === 1 ? "" : "s"}`}</button>
      </div>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
