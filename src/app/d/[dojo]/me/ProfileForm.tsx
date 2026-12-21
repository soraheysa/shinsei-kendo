"use client";
import { useActionState } from "react";
import { gradeLabel } from "@/lib/engine/access";
import { updateMemberAsAdmin, updateMyProfile } from "../actions";

export interface ProfileValues {
  displayName: string; pronouns: string; fullName: string; phone: string; dateOfBirth: string; studentId: string;
  kendoSince: string; grade: string; style: string; previousDojo: string;
  gradeVerified: boolean; gradeIssuedOn: string; gradeIssuedPlace: string; hasCertificate: boolean; vkfNumber: string;
  heightCm: string; weightKg: string; reachCm: string; leftHanded: string; emergencyName: string; emergencyPhone: string; medicalNotes: string;
}

const F = ({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}<div className="mt-1">{children}</div>{hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}</label>
);

/** admin: an owner/admin editing someone else's record (adds email). */
export function ProfileForm({ dojo, v, disabled, admin }: { dojo: string; v: ProfileValues; disabled?: boolean; admin?: { memberId: string; email: string; linked: boolean } }) {
  const [state, action, pending] = useActionState(admin ? updateMemberAsAdmin : updateMyProfile, {} as { error?: string; ok?: boolean });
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
          <F label="Pronouns" hint="Shown on your guild plate, e.g. she/her, he/him, they/them."><input className="input" name="pronouns" defaultValue={v.pronouns} maxLength={30} /></F>
          <F label="Full name"><input className="input" name="full_name" defaultValue={v.fullName} autoComplete="name" /></F>
          <F label="Phone"><input className="input" name="phone" type="tel" defaultValue={v.phone} autoComplete="tel" /></F>
          <F label="Date of birth" hint="Only your star sign is shown on your plate."><input className="input" name="date_of_birth" type="date" defaultValue={v.dateOfBirth} /></F>
          <F label="Student / staff ID"><input className="input" name="student_id" defaultValue={v.studentId} /></F>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Kendo background</h2>
          <F label="Started kendo (month)"><input className="input" name="kendo_since" type="month" defaultValue={v.kendoSince} /></F>
          <div className="text-sm">Grade (kyu / dan)
            <div className="mt-1 rounded-xl border border-line bg-washi px-3 py-2">
              <b>{gradeLabel(v.grade || null)}</b>
              {v.grade && <span className={`ml-2 text-xs ${v.gradeVerified ? "text-ok" : "text-ink-soft"}`}>{v.gradeVerified ? "✓ verified by the board" : "self-declared: counts as no grade until verified"}</span>}
            </div>
            <span className="mt-1 block text-xs text-ink-soft">{admin ? "Grades are set in the Admin panel (Grades), by the Board of Training and above." : "Grades are given by the Board of Training. Already 2 kyu or above? Send your certificate below."}</span>
          </div>
          <F label="VKF member number (optional)" hint="Vietnam Kendo Federation, so the board can update VKF records."><input className="input" name="vkf_number" defaultValue={v.vkfNumber} maxLength={40} /></F>
          <F label="Style"><select className="input" name="style" defaultValue={v.style}><option value="">Ittō (one sword)</option><option value="nito">Nitō (two swords)</option><option value="jodan">Jōdan</option></select></F>
          <F label="Previous dojo"><input className="input" name="previous_dojo" defaultValue={v.previousDojo} /></F>
          <F label="Height (cm)"><input className="input" name="height_cm" type="number" step="any" min={0} defaultValue={v.heightCm} /></F>
          <F label="Weight (kg)" hint="Coaches add strength and stamina tests."><input className="input" name="weight_kg" type="number" step="any" min={0} defaultValue={v.weightKg} /></F>
          <F label="Arm reach (cm, optional)" hint="Fingertip to fingertip, arms spread. Used to compare you with opponents."><input className="input" name="reach_cm" type="number" step="any" min={0} defaultValue={v.reachCm} /></F>
          <F label="Dominant hand (optional)"><select className="input" name="left_handed" defaultValue={v.leftHanded}><option value="">Not set</option><option value="0">Right</option><option value="1">Left</option></select></F>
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
