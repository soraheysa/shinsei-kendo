"use client";
import { useActionState } from "react";
import { applyToJoin } from "../actions";

const F = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}<div className="mt-1">{children}</div></label>
);

export function JoinForm({ dojo, email, requireCode, disabled }: { dojo: string; email: string; requireCode: boolean; disabled?: boolean }) {
  const [state, action, pending] = useActionState(applyToJoin, {} as { error?: string; ok?: boolean });
  if (state?.ok) return <div className="card p-5"><div className="h-display text-xl font-semibold">Application sent</div><p className="mt-1 text-ink-soft">A board member will review it. You&apos;ll see the ladder as soon as you&apos;re approved.</p></div>;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="dojo" value={dojo} />
      <fieldset disabled={disabled || pending} className="space-y-5">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">About you</h2>
          <F label="Full name *"><input className="input" name="full_name" required /></F>
          <F label="Name on the ladder"><input className="input" name="preferred_name" placeholder="e.g. Khoa (itto)" /></F>
          <F label="Verified email"><input className="input opacity-70" value={email} readOnly /></F>
          <F label="Phone"><input className="input" name="phone" type="tel" /></F>
          <F label="Date of birth"><input className="input" name="date_of_birth" type="date" /></F>
          <F label="Student ID"><input className="input" name="student_id" placeholder="If you are a student" /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Kendo background</h2>
          <F label="Started kendo (month)"><input className="input" name="kendo_since" type="month" /></F>
          <F label="Grade">
            <select className="input" name="dan" defaultValue="">
              <option value="">Mudansha / no grade</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}-dan</option>)}
            </select>
          </F>
          <F label="Previous dojo"><input className="input" name="previous_dojo" /></F>
          <F label="Style"><select className="input" name="style" defaultValue=""><option value="">Ittō (one sword)</option><option value="nito">Nitō (two swords)</option><option value="jodan">Jōdan</option></select></F>
          <F label="Height (cm)"><input className="input" name="height_cm" type="number" step="any" /></F>
          <F label="Weight (kg)"><input className="input" name="weight_kg" type="number" step="any" /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Safety</h2>
          <F label="Emergency contact name *"><input className="input" name="emergency_name" required /></F>
          <F label="Emergency contact phone *"><input className="input" name="emergency_phone" type="tel" required /></F>
          <F label="Injuries or medical notes the instructors should know" wide><textarea className="input" name="medical_notes" rows={2} /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <F label={requireCode ? "Semester invite code *" : "Semester invite code (if you have one)"}><input className="input uppercase" name="invite_code" required={requireCode} /></F>
          <F label="How did you hear about us?"><input className="input" name="how_heard" /></F>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="consent_data" required className="mt-1" /> I agree that the club stores these details to run training, shiai and the SHC program. Contact and medical details are visible only to the board.</label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="consent_safety" required className="mt-1" /> I will follow the dojo&apos;s safety rules and my instructors&apos; directions.</label>
        </section>
      </fieldset>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      <button className="btn btn-primary" disabled={disabled || pending}>{pending ? "Sending…" : "Send application"}</button>
    </form>
  );
}
