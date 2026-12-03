"use client";
import { useActionState, useState } from "react";
import type { RegistrationParams } from "@/lib/engine/types";
import { applyToJoin, submitPayment } from "../actions";

const F = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}>{label}<div className="mt-1">{children}</div></label>
);

export const fmtFee = (n: number, cur: string) => (n <= 0 ? "Free" : `${new Intl.NumberFormat("en-US").format(n)} ${cur}`);

/** Bank details + the reference applicants should write on the transfer. */
export function BankDetails({ reg, fee, name }: { reg: RegistrationParams; fee: number; name?: string }) {
  if (fee <= 0) return null;
  return (
    <div className="rounded-xl border border-line bg-paper p-4 text-sm sm:col-span-2">
      <div className="font-semibold">Membership fee: {fmtFee(fee, reg.feeCurrency)}</div>
      {reg.bank ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-ink-soft">Bank</dt><dd>{reg.bank.bankName}</dd>
          <dt className="text-ink-soft">Account name</dt><dd>{reg.bank.accountName}</dd>
          <dt className="text-ink-soft">Account no.</dt><dd className="num font-semibold">{reg.bank.accountNumber}</dd>
          <dt className="text-ink-soft">Transfer note</dt><dd>{reg.bank.note.replace("{name}", name || "your full name")}</dd>
        </dl>
      ) : (
        <p className="mt-1 text-ink-soft">The club&apos;s bank details will appear here. Until then, ask the EMB team how to pay.</p>
      )}
      <p className="mt-2 text-ink-soft">After paying, paste the transaction reference from your banking app so the EMB team can match it.</p>
    </div>
  );
}

export function JoinForm({ dojo, email, reg, referral, disabled }: { dojo: string; email: string; reg: RegistrationParams; referral?: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(applyToJoin, {} as { error?: string; ok?: boolean });
  const [type, setType] = useState(reg.memberTypes[0]?.key ?? "student");
  const [name, setName] = useState("");
  const fee = reg.memberTypes.find((t) => t.key === type)?.fee ?? 0;
  if (state?.ok) return <div className="card p-5"><div className="h-display text-xl font-semibold">Application sent</div><p className="mt-1 text-ink-soft">Refresh this page to follow its progress.</p></div>;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="dojo" value={dojo} />
      <fieldset disabled={disabled || pending} className="space-y-5">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="h-display text-xl font-semibold sm:col-span-2">About you</h2>
          <F label="I am joining as *">
            <select className="input" name="member_type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              {reg.memberTypes.map((t) => <option key={t.key} value={t.key}>{t.label} · {fmtFee(t.fee, reg.feeCurrency)}</option>)}
            </select>
          </F>
          <F label={type === "student" ? "Student ID *" : "Student / staff ID"}><input className="input" name="student_id" required={type === "student"} /></F>
          <F label="Full name *"><input className="input" name="full_name" required value={name} onChange={(e) => setName(e.target.value)} /></F>
          <F label="Name on the ladder"><input className="input" name="preferred_name" placeholder="e.g. Khoa (itto)" /></F>
          <F label="Verified email"><input className="input opacity-70" value={email} readOnly /></F>
          <F label="Phone"><input className="input" name="phone" type="tel" /></F>
          <F label="Date of birth"><input className="input" name="date_of_birth" type="date" /></F>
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
          <h2 className="h-display text-xl font-semibold sm:col-span-2">Membership</h2>
          <F label={reg.requireReferralCode ? "Referral code from a member *" : "Referral code (if a member invited you)"}>
            <input className="input uppercase" name="referral_code" defaultValue={referral} required={reg.requireReferralCode} placeholder="e.g. KHOA-7Q3M" />
          </F>
          <F label="How did you hear about us?"><input className="input" name="how_heard" /></F>
          <BankDetails reg={reg} fee={fee} name={name} />
          {fee > 0 && <F label="Transfer reference (you can add it later)" wide><input className="input" name="payment_reference" placeholder="e.g. FT26337012345678" /></F>}
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="consent_data" required className="mt-1" /> I agree that the club stores these details to run training, shiai and the SHC program. Contact and medical details are visible only to the board.</label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="consent_safety" required className="mt-1" /> I will follow the dojo&apos;s safety rules and my instructors&apos; directions.</label>
        </section>
      </fieldset>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      <button className="btn btn-primary" disabled={disabled || pending}>{pending ? "Sending…" : "Send application"}</button>
    </form>
  );
}

export function PaymentForm({ dojo }: { dojo: string }) {
  const [state, action, pending] = useActionState(submitPayment, {} as { error?: string; ok?: boolean });
  if (state?.ok) return <p className="text-sm font-medium text-ok">Thanks. The EMB team has been notified.</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input className="input max-w-sm" name="payment_reference" placeholder="Transfer reference" required minLength={4} />
      <button className="btn btn-primary" disabled={pending}>{pending ? "Sending…" : "I've paid"}</button>
      {state?.error && <p className="w-full text-sm font-medium text-shu">{state.error}</p>}
    </form>
  );
}
