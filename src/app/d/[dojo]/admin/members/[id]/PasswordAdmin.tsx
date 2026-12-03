"use client";
import { useActionState } from "react";
import { setMemberPassword } from "../../../actions";

export function PasswordAdmin({ dojo, member, hasAccount, hasEmail }: { dojo: string; member: string; hasAccount: boolean; hasEmail: boolean }) {
  const [state, action, pending] = useActionState(setMemberPassword, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="member" value={member} />
      <p className="text-sm text-ink-soft">{hasAccount ? "Set a new sign-in password for this member." : hasEmail ? "No sign-in account yet: this creates one with their email and this password." : "No email on file, so no account can be made yet."}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input name="password" type="text" minLength={8} required autoComplete="off" className="input max-w-56" placeholder="New password (8+)" disabled={!hasAccount && !hasEmail} />
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="must_change" defaultChecked /> Must choose their own at next sign-in</label>
        <button className="btn btn-primary" disabled={pending || (!hasAccount && !hasEmail)} aria-busy={pending}>{pending ? "Saving…" : hasAccount ? "Set password" : "Create account"}</button>
      </div>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
