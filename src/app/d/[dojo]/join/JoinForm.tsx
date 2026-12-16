"use client";
import { useActionState, useState } from "react";
import type { RegistrationParams } from "@/lib/engine/types";
import { applyToJoin, submitPayment } from "../actions";
import { ClaimFields } from "../me/GradeClaimForm";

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
  const [type, setType] = useState<string>(reg.memberTypes[0]?.key ?? "rmit");
  const rmit = type === "rmit";
  const domains = reg.studentDomains.map((x) => "@" + x).join(" / ");
  const emailOk = !rmit || reg.studentDomains.some((dom) => email.toLowerCase().endsWith("@" + dom.toLowerCase()));
  const fee = reg.memberTypes.find((t) => t.key === type)?.fee ?? 0;
  if (state?.ok) return <div className="card p-5"><div className="h-display text-xl font-semibold">Registration sent</div><p className="mt-1 text-ink-soft">The EMB team will confirm it. Refresh this page to follow its progress.</p></div>;
  return (
    <form action={action} className="card space-y-5 p-5">
      <input type="hidden" name="dojo" value={dojo} />
      <fieldset disabled={disabled || pending} className="space-y-5">
        <div>
          <div className="text-sm">I am</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {reg.memberTypes.map((t) => (
              <label key={t.key} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${type === t.key ? "border-ai bg-paper font-semibold" : "border-line"}`}>
                <input type="radio" name="member_type" value={t.key} checked={type === t.key} onChange={() => setType(t.key)} />
                {t.label}{t.fee > 0 && <span className="ml-auto text-xs font-normal text-ink-soft">{fmtFee(t.fee, reg.feeCurrency)}</span>}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <F label={rmit ? `RMIT email (${domains})` : "Email"} wide>
            <input className="input opacity-70" value={email} readOnly />
            {!emailOk && <span className="mt-1 block text-xs font-medium text-shu">This isn&apos;t an RMIT address. Sign out and sign in with your {domains} email, or pick another option.</span>}
          </F>
          {!rmit && <F label="Full name *"><input className="input" name="full_name" required autoComplete="name" /></F>}
          <F label="Display name *"><input className="input" name="display_name" required placeholder="How you appear on the ladder, e.g. Khoa (itto)" /></F>
          <F label={reg.requireReferralCode ? "Invitation code *" : "Invitation code (optional)"}>
            <input className="input uppercase" name="referral_code" defaultValue={referral} required={reg.requireReferralCode} placeholder="e.g. KHOA-7Q3M" />
          </F>
          <BankDetails reg={reg} fee={fee} />
        </div>
        <details className="rounded-xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">I already hold 4 kyu or above</summary>
          <p className="mt-2 text-xs text-ink-soft">Pick your grade. Once the Board of Training verifies it, 4 kyu and above get bogu status, 3 kyu and above can fight as shiaisha, and your starting Elo is set by your grade (3 kyu 100, 2 kyu 200, 1 kyu 400, Shodan 700, 2 dan 1,000, 3 dan 1,400, 4 dan 1,700, 5 dan+ 2,000). For 2 kyu and above, the certificate, date and place are optional now, but until a certificate is verified your grade counts as none. You can send it from your profile later. Lower kyu are given by the board after a club exam.</p>
          <div className="mt-3"><ClaimFields optional /></div>
        </details>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1" /> <span>I agree to the <a href={`/d/${dojo}/terms`} target="_blank" rel="noopener" className="underline">Terms &amp; Club Charter</a>, the Shinsei Challengers rules, and the club storing my details to run the program.</span></label>
      </fieldset>
      <p className="text-xs text-ink-soft">Contact and emergency details, and body stats go on your profile after you&apos;re confirmed.</p>
      {state?.error && <p className="text-sm font-medium text-shu">{state.error}</p>}
      <button className="btn btn-primary" disabled={disabled || pending || !emailOk}>{pending ? "Sending…" : "Register"}</button>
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
