"use client";
import { useActionState } from "react";
import { GRADES, gradeLabel } from "@/lib/engine/access";
import { assignGrade } from "../../actions";

/** BoT and above: change or verify this player's grade from their profile (Sò, 2026-12-04). */
export function QuickGrade({ dojo, member, grade, verified }: { dojo: string; member: string; grade: string | null; verified: boolean }) {
  const [state, action, pending] = useActionState(assignGrade, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="member" value={member} />
      <label className="text-sm">Grade
        <select name="grade" className="input mt-1 w-auto" defaultValue={grade ?? ""}>
          <option value="">No grade</option>
          {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
        </select>
      </label>
      <label className="min-w-[12rem] flex-1 text-sm">Note<input name="note" className="input mt-1" maxLength={200} placeholder="e.g. Spring grading exam, 14 Mar" /></label>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : grade && !verified ? "Save and verify" : "Save grade"}</button>
      {state?.error && <p className="w-full text-sm font-medium text-shu">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm font-medium text-ok">Saved: {state.ok}</p>}
    </form>
  );
}
