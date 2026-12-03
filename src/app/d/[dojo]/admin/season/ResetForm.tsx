"use client";
import { useActionState } from "react";
import { runSeasonReset } from "../../actions";

export function ResetForm({ dojo, semester, semesterName, manual, members, disabled, summary }: {
  dojo: string; semester: string; semesterName: string; manual: { key: string; name: string }[]; members: { id: string; name: string }[]; disabled?: boolean; summary: string;
}) {
  const [state, action, pending] = useActionState(runSeasonReset, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="semester" value={semester} />
      {manual.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {manual.map((t) => (
            <label key={t.key} className="text-sm">{t.name} <span className="text-ink-soft">(board&apos;s pick, optional)</span>
              <select name={`title:${t.key}`} className="input mt-1" defaultValue="">
                <option value="">Nobody this season</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      <button className="btn btn-primary" disabled={pending || disabled || !!state.ok} aria-busy={pending}
        onClick={(e) => { if (!confirm(`Close ${semesterName}? ${summary} This can't be undone from here.`)) e.preventDefault(); }}>
        {pending ? "Closing…" : `Close ${semesterName}`}
      </button>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
