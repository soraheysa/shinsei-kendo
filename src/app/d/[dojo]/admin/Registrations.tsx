import type { DojoData } from "@/lib/data";
import { fmtFee } from "../join/JoinForm";
import { gradeLabel } from "@/lib/engine/access";
import { confirmRegistration, unpaidRegistration, rejectRegistration, decideRegistration } from "../actions";

/** EMB: registrations waiting for confirmation ("Approve members"). */
export function Registrations({ d, dojo }: { d: DojoData; dojo: string }) {
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const toConfirm = d.registrations.filter((r) => r.status === "payment_submitted").reverse();
  const awaitingPayment = d.registrations.filter((r) => r.status === "pending_payment");
  const reg = d.rules.registration;
  const typeLabel = (k: string) => reg.memberTypes.find((t) => t.key === k)?.label ?? k;
  return (
        <section id="applications" className="card h-full overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Approve members ({toConfirm.length})</h2>
          <p className="px-4 text-xs text-ink-soft">Check the person is a club member (and the transfer, if a fee applies), then confirm. Confirming gives a member number and referral code{reg.referralReward > 0 ? `, and pays the referrer ${reg.referralReward} ${d.dojo.currency}` : ""}.</p>
          <div className="space-y-3 p-4">
            {toConfirm.length === 0 && <p className="text-sm text-ink-soft">Nobody waiting.</p>}
            {toConfirm.map((r) => {
              const referrer = r.referredBy ? byId.get(r.referredBy) : undefined;
              return (
                <div key={r.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <b className="text-lg">{r.displayName}</b>{r.fullName && <span className="text-ink-soft">{r.fullName}</span>}
                    <span className="rounded-full border border-line px-2 text-xs">{typeLabel(r.memberType)}</span>
                    <span className="rounded-full border border-line px-2 text-xs text-ok">✓ email verified</span>
                    {r.rmitEmail ? <span className="rounded-full border border-line px-2 text-xs text-ok">✓ RMIT email</span> : <span className="rounded-full border border-line px-2 text-xs text-ink-soft">personal email</span>}
                    {referrer && <span className="rounded-full border border-line px-2 text-xs text-ai">referred by {referrer.name}</span>}
                    {d.gradeClaims.filter((c) => c.registrationId === r.id && c.status === "pending").map((c) => <span key={c.id} className="rounded-full border border-line px-2 text-xs">claims {gradeLabel(c.grade)}, BoT verifies after you confirm</span>)}
                    {r.declaredGrade && <span className="rounded-full border border-line px-2 text-xs text-ink-soft">says {gradeLabel(r.declaredGrade)}, no certificate yet (counts as ungraded until verified)</span>}
                  </div>
                  <div className="mt-2 text-sm">{r.email} · registered {r.createdAt.slice(0, 10)}</div>
                  {r.feeDue > 0 && (
                    <div className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">Fee <b>{fmtFee(r.feeDue, reg.feeCurrency)}</b> · transfer ref <b className="num">{r.paymentReference}</b> · submitted {r.paymentSubmittedAt?.slice(0, 10)}</div>
                  )}
                  <form action={decideRegistration} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={r.id} />
                    <span className="text-xs text-ink-soft">Joins as L5. Bogu (4 kyu+), shiaisha (3 kyu+) and entry Elo follow the grade once BoT verifies it.</span>
                    <label className="text-sm">Welcome {d.dojo.currency} <input name="welcome" type="number" min={0} className="input inline w-24" defaultValue={d.rules.shc.semesterIncome} /></label>
                    <input name="note" className="input max-w-xs" placeholder="Note to applicant (optional)" />
                    <button formAction={confirmRegistration} className="btn btn-primary">{r.feeDue > 0 ? "Payment received: confirm" : "Confirm"}</button>
                    {r.feeDue > 0 && <button formAction={unpaidRegistration} className="btn">Can&apos;t find payment</button>}
                    <button formAction={rejectRegistration} className="btn">Reject</button>
                  </form>
                </div>
              );
            })}
            {awaitingPayment.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-ink-soft">Applied, waiting for payment ({awaitingPayment.length})</summary>
                <ul className="mt-2 space-y-1">
                  {awaitingPayment.map((r) => <li key={r.id}>{r.displayName} · {typeLabel(r.memberType)} · {fmtFee(r.feeDue, reg.feeCurrency)} · applied {r.createdAt.slice(0, 10)}{r.adminNote && <span className="text-shu"> · {r.adminNote}</span>}</li>)}
                </ul>
              </details>
            )}
          </div>
        </section>
  );
}
