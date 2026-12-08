"use client";
import { useActionState } from "react";
import { CLAIMABLE_GRADES, gradeLabel } from "@/lib/engine/access";
import { declarableGrades } from "@/lib/engine/entry";
import { requestGradeVerification } from "../actions";

/** Fields for claiming a 2 kyu+ grade with a certificate. On the join form (optional) 4 kyu and 3 kyu can be declared too. */
export function ClaimFields({ optional }: { optional?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm">Grade{optional ? "" : " *"}
        <select className="input mt-1" name={optional ? "claim_grade" : "grade"} required={!optional} defaultValue="">
          <option value="">{optional ? "No, or below 4 kyu" : "Choose…"}</option>
          {(optional ? declarableGrades() : CLAIMABLE_GRADES).map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
        </select>
      </label>
      <label className="block text-sm">Certificate (photo or PDF, up to 5 MB){optional ? ", 2 kyu and above" : " *"}
        <input className="input mt-1" name="certificate" type="file" accept="image/*,application/pdf" required={!optional} />
      </label>
      <label className="block text-sm">Date issued{optional ? "" : " *"}<input className="input mt-1" name="grade_issued_on" type="date" required={!optional} /></label>
      <label className="block text-sm">Place issued{optional ? "" : " *"}<input className="input mt-1" name="grade_issued_place" required={!optional} placeholder="e.g. VKF, Ho Chi Minh City" /></label>
    </div>
  );
}

export function GradeClaimForm({ dojo, disabled }: { dojo: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(requestGradeVerification, {} as { error?: string; ok?: boolean });
  if (state?.ok) return <p className="text-sm font-medium text-ok">Sent. The Board of Training will check your certificate.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <fieldset disabled={disabled || pending}><ClaimFields /></fieldset>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      <button className="btn btn-primary" disabled={disabled || pending}>{pending ? "Sending…" : "Send for verification"}</button>
    </form>
  );
}
