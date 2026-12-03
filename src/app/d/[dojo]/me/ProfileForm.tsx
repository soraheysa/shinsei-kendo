"use client";
import { useActionState } from "react";
import { updateMyProfile } from "../actions";

export interface ProfileValues {
  displayName: string; fullName: string; phone: string; dateOfBirth: string; studentId: string;
  kendoSince: string; dan: string; style: string; previousDojo: string;
  heightCm: string; weightKg: string; emergencyName: string; emergencyPhone: string; medicalNotes: string;
}

const F = ({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}<div className="mt-1">{children}</div>{hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}</label>
);

export function ProfileForm({ dojo, v, disabled }: { dojo: string; v: ProfileValues; disabled?: boolean }) {
  const [state, action, pending] = useActionState(updateMyProfile, {} as { error?: string; ok?: boolean });
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="dojo" value={dojo} />
      <fieldset disabled={disabled || pending} className="space-y-5">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">About you</h2>
          <F label="Display name *" hint="Shown on the ladder."><input className="input" name="display_name" required defaultValue={v.displayName} /></F>
          <F label="Full name"><input className="input" name="full_name" defaultValue={v.fullName} autoComplete="name" /></F>
          <F label="Phone"><input className="input" name="phone" type="tel" defaultValue={v.phone} autoComplete="tel" /></F>
          <F label="Date of birth"><input className="input" name="date_of_birth" type="date" defaultValue={v.dateOfBirth} /></F>
          <F label="Student / staff ID"><input className="input" name="student_id" defaultValue={v.studentId} /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Kendo background</h2>
          <F label="Started kendo (month)"><input className="input" name="kendo_since" type="month" defaultValue={v.kendoSince} /></F>
          <F label="Grade">
            <select className="input" name="dan" defaultValue={v.dan}>
              <option value="">Mudansha / no grade</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}-dan</option>)}
            </select>
          </F>
          <F label="Style"><select className="input" name="style" defaultValue={v.style}><option value="">Ittō (one sword)</option><option value="nito">Nitō (two swords)</option><option value="jodan">Jōdan</option></select></F>
          <F label="Previous dojo"><input className="input" name="previous_dojo" defaultValue={v.previousDojo} /></F>
          <F label="Height (cm)"><input className="input" name="height_cm" type="number" step="any" min={0} defaultValue={v.heightCm} /></F>
          <F label="Weight (kg)" hint="Coaches add strength and stamina tests."><input className="input" name="weight_kg" type="number" step="any" min={0} defaultValue={v.weightKg} /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Safety</h2>
          <F label="Emergency contact name"><input className="input" name="emergency_name" defaultValue={v.emergencyName} /></F>
          <F label="Emergency contact phone"><input className="input" name="emergency_phone" type="tel" defaultValue={v.emergencyPhone} /></F>
          <F label="Injuries or medical notes the instructors should know" wide><textarea className="input" name="medical_notes" rows={2} defaultValue={v.medicalNotes} /></F>
        </section>
      </fieldset>
      <p className="text-xs text-ink-soft">Contact, ID, emergency and medical details are visible only to you, the board and coaches. Display name, grade, style and start date are public on the ladder.</p>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      {state?.ok && <p className="text-sm font-medium text-ok">Saved.</p>}
      <button className="btn btn-primary" disabled={disabled || pending} aria-busy={pending}>{pending ? "Saving…" : "Save profile"}</button>
    </form>
  );
}
