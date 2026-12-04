"use client";
import { useActionState } from "react";
import { gradeDecide, inboxDecide } from "./actions";

type State = { error?: string; ok?: string };
const ACTIONS = { inbox: inboxDecide, grade: gradeDecide };

/**
 * Approve / Deny buttons that run a decision in place (Sò, 2026-12-04): on inbox notifications
 * and for grade claims on a player's profile. A submit button's own value isn't sent to a server
 * action, so each button sets the decision field before submitting.
 */
export function DecideButtons({ kind, fields, approve, deny, blocked }: { kind: keyof typeof ACTIONS; fields: Record<string, string>; approve: string; deny: string; blocked?: string }) {
  const [state, action, pending] = useActionState(ACTIONS[kind], {} as State);
  if (state?.ok) return <p className="mt-2 text-sm font-medium text-ok">{state.ok}</p>;
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="decision" defaultValue="" />
      <button className="btn btn-primary text-xs" disabled={pending || !!blocked} title={blocked}
        onClick={(e) => { (e.currentTarget.form!.elements.namedItem("decision") as HTMLInputElement).value = "approve"; }}>{approve}</button>
      <button className="btn text-xs" disabled={pending}
        onClick={(e) => { (e.currentTarget.form!.elements.namedItem("decision") as HTMLInputElement).value = "reject"; }}>{deny}</button>
      {pending && <span className="text-xs text-ink-soft">Working…</span>}
      {blocked && <span className="text-xs text-ink-soft">{blocked}</span>}
      {state?.error && <p className="w-full text-sm font-medium text-shu">{state.error}</p>}
    </form>
  );
}
