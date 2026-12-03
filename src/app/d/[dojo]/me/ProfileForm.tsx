"use client";
import { useActionState, useState } from "react";
import { GRADES, gradeLabel, needsCertificate } from "@/lib/engine/access";
import { updateMemberAsAdmin, updateMyProfile } from "../actions";

export interface ProfileValues {
  displayName: string; fullName: string; phone: string; dateOfBirth: string; studentId: string;
  kendoSince: string; grade: string; style: string; previousDojo: string;
  gradeIssuedOn: string; gradeIssuedPlace: string; hasCertificate: boolean; vkfNumber: string;
  heightCm: string; weightKg: string; emergencyName: string; emergencyPhone: string; medicalNotes: string;
}

const F = ({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}<div className="mt-1">{children}</div>{hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}</label>
);

/** admin: an owner/admin editing someone else's record (adds email, relaxes the certificate rule). */
export function ProfileForm({ dojo, v, disabled, admin }: { dojo: string; v: ProfileValues; disabled?: boolean; admin?: { memberId: string; email: string; linked: boolean } }) {
  const [state, action, pending] = useActionState(admin ? updateMemberAsAdmin : updateMyProfile, {} as { error?: string; ok?: boolean });
  const [grade, setGrade] = useState(v.grade);
  const cert = needsCertificate(grade);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="dojo" value={dojo} />
      {admin && <input type="hidden" name="member" value={admin.memberId} />}
      <fieldset disabled={disabled || pending} className="space-y-5">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">{admin ? "Contact & identity" : "About you"}</h2>
          {admin && (
            <F label="Email" wide hint={admin.linked ? "This is their sign-in email. Changing it changes how they log in, so double-check it." : "They haven't signed in yet. They join this record when they sign in with this email."}>
              <input className="input" name="email" type="email" defaultValue={admin.email} />
            </F>
          )}
          <F label="Display name *" hint="Shown on the ladder."><input className="input" name="display_name" required defaultValue={v.displayName} /></F>
          <F label="Full name"><input className="input" name="full_name" defaultValue={v.fullName} autoComplete="name" /></F>
          <F label="Phone"><input className="input" name="phone" type="tel" defaultValue={v.phone} autoComplete="tel" /></F>
          <F label="Date of birth"><input className="input" name="date_of_birth" type="date" defaultValue={v.dateOfBirth} /></F>
          <F label="Student / staff ID"><input className="input" name="student_id" defaultValue={v.studentId} /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Kendo background</h2>
          <F label="Started kendo (month)"><input className="input" name="kendo_since" type="month" defaultValue={v.kendoSince} /></F>
          <F label="Grade (kyu / dan)" hint={cert ? "2 kyu and above: add the certificate below." : undefined}>
            <select className="input" name="grade" value={grade} onChange={(e) => setGrade(e.target.value)}>
              <option value="">No grade yet</option>
              {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
            </select>
          </F>
          {cert && (
            <div className="grid gap-4 rounded-xl border border-line bg-washi p-3 sm:col-span-2 sm:grid-cols-3">
              <F label="Certificate image *" hint={v.hasCertificate ? "Already uploaded. Choose a file only to replace it." : "JPG, PNG or PDF, up to 5 MB."}>
                <input className="input" name="certificate" type="file" accept="image/*,application/pdf" required={!admin && !v.hasCertificate} />
              </F>
              <F label="Date issued *"><input className="input" name="grade_issued_on" type="date" required={!admin} defaultValue={v.gradeIssuedOn} /></F>
              <F label="Place issued *" hint="e.g. VKF, Ho Chi Minh City"><input className="input" name="grade_issued_place" required={!admin} defaultValue={v.gradeIssuedPlace} /></F>
            </div>
          )}
          {!cert && <><input type="hidden" name="grade_issued_on" value={v.gradeIssuedOn} /><input type="hidden" name="grade_issued_place" value={v.gradeIssuedPlace} /></>}
          <F label="VKF member number (optional)" hint="Vietnam Kendo Federation, so the board can update VKF records."><input className="input" name="vkf_number" defaultValue={v.vkfNumber} maxLength={40} /></F>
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
      <p className="text-xs text-ink-soft">Contact, ID, VKF number, certificate, emergency and medical details are visible only to you and the board. Display name, grade, style and start date are public on the ladder.</p>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      {state?.ok && <p className="text-sm font-medium text-ok">Saved.</p>}
      <button className="btn btn-primary" disabled={disabled || pending} aria-busy={pending}>{pending ? "Saving…" : admin ? "Save member" : "Save profile"}</button>
    </form>
  );
}
