"use client";
import { useActionState } from "react";
import { GRADES, gradeLabel } from "@/lib/engine/access";
import { assignGrade } from "../actions";

/** BoT and above: give a member a grade, e.g. after a club exam. */
export function AssignGradeForm({ dojo, members }: { dojo: string; members: { id: string; name: string; grade: string | null }[] }) {
  const [state, action, pending] = useActionState(assignGrade, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm">Member
        <select name="member" className="input mt-1 w-auto" required defaultValue="">
          <option value="" disabled>Choose…</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name} · {gradeLabel(m.grade)}</option>)}
        </select>
      </label>
      <label className="text-sm">New grade
        <select name="grade" className="input mt-1 w-auto" defaultValue="">
          <option value="">No grade</option>
          {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
        </select>
      </label>
      <label className="flex-1 text-sm">Note<input name="note" className="input mt-1" maxLength={200} placeholder="e.g. Spring grading exam, 14 Mar" /></label>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Assign grade"}</button>
      {state?.error && <p className="w-full text-sm font-medium text-shu">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm font-medium text-ok">Saved: {state.ok}</p>}
    </form>
  );
}
