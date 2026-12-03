import { notFound } from "next/navigation";
import { balances, isEmb, isOfficial, lastActive, loadDojo, standings } from "@/lib/data";
import { RecalibrateForm } from "./RecalibrateForm";
import { decayOwed } from "@/lib/engine/shc";
import { Notice } from "@/components/ui";
import { fmtFee } from "../join/JoinForm";
import { addMember, decideBuyBack, decideOrder, decideRegistration, grantShc, paySemesterIncome, runDecay, setMemberRole } from "../actions";

export default async function Admin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isOfficial(d.me?.role)) return <Notice tone="warn">Admins only.</Notice>;
  const emb = isEmb(d.me!.role);
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const bal = balances(d);
  const pendingOrders = d.orders.filter((o) => o.status === "pending");
  const isAdmin = ["owner", "admin"].includes(d.me!.role!);
  const now = new Date();
  const active = lastActive(d);
  const decayRows = d.members.filter((m) => !m.isBank).map((m) => ({
    m,
    last: active.get(m.id) ?? null,
    owed: decayOwed(active.get(m.id) ?? d.ledger.find((l) => l.to === m.id)?.createdAt ?? null, d.ledger.filter((l) => l.kind === "decay" && l.from === m.id).map((l) => l.createdAt).sort().pop() ?? null, now, bal.get(m.id) ?? 0, d.rules.shc),
  })).filter((r) => r.owed.amount > 0);
  const toConfirm = d.registrations.filter((r) => r.status === "payment_submitted").reverse();
  const awaitingPayment = d.registrations.filter((r) => r.status === "pending_payment");
  const reg = d.rules.registration;
  const typeLabel = (k: string) => reg.memberTypes.find((t) => t.key === k)?.label ?? k;
  const openBuyBacks = d.buyBacks.filter((b) => ["requested", "assigned"].includes(b.status));

  return (
    <div className="space-y-6">
      <h1 className="h-display text-4xl font-semibold">Admin desk</h1>
      <p className="text-ink-soft">Log bouts with the <a className="underline" href={`/d/${dojo}/shiai/live`}>live recorder</a>. Prices, roster, roles and rule numbers are edited in the Supabase dashboard for now.</p>

      {emb && (
        <section id="applications" className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">EMB: registrations to confirm ({toConfirm.length})</h2>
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
                  </div>
                  <div className="mt-2 text-sm">{r.email} · registered {r.createdAt.slice(0, 10)}</div>
                  {r.feeDue > 0 && (
                    <div className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">Fee <b>{fmtFee(r.feeDue, reg.feeCurrency)}</b> · transfer ref <b className="num">{r.paymentReference}</b> · submitted {r.paymentSubmittedAt?.slice(0, 10)}</div>
                  )}
                  <form action={decideRegistration} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={r.id} />
                    <label className="text-sm">Welcome {d.dojo.currency} <input name="welcome" type="number" min={0} className="input inline w-24" defaultValue={d.rules.shc.semesterIncome} /></label>
                    <input name="note" className="input max-w-xs" placeholder="Note to applicant (optional)" />
                    <button name="decision" value="approve" className="btn btn-primary">{r.feeDue > 0 ? "Payment received: confirm" : "Confirm"}</button>
                    {r.feeDue > 0 && <button name="decision" value="unpaid" className="btn">Can&apos;t find payment</button>}
                    <button name="decision" value="reject" className="btn">Reject</button>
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
      )}

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <section className="card overflow-x-auto">
            <h2 className="h-display px-4 pt-4 text-xl font-semibold">Roster &amp; roles</h2>
            <p className="px-4 text-xs text-ink-soft">Recorders log shiai results. Coaches write assessments. EMB confirms membership payments. Admins do all of that plus orders and SHC.</p>
            <table className="tbl mt-2"><tbody>
              {d.members.filter((m) => !m.isBank).map((m) => (
                <tr key={m.id}>
                  <td>{m.membershipNo ? <span className="num text-ink-soft">#{m.membershipNo} </span> : null}{m.name}{m.referralCode && <span className="ml-2 text-xs text-ink-soft">{m.referralCode}</span>}</td>
                  <td className="text-right">
                    <form action={setMemberRole} className="inline-flex gap-1">
                      <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={m.id} />
                      <select name="role" defaultValue={m.role} className="input py-1 text-sm">
                        {["member", "recorder", "coach", "emb", "admin", "owner"].map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <button className="btn py-1 text-xs">Set</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody></table>
          </section>
          <div className="space-y-6">
            <section className="card p-4">
              <h2 className="h-display text-xl font-semibold">Add member directly</h2>
              <form action={addMember} className="mt-2 space-y-2">
                <input type="hidden" name="dojo" value={dojo} />
                <input name="name" className="input" placeholder="Name on the ladder" required />
                <input name="email" type="email" className="input" placeholder="Email (links on first sign-in)" />
                <button className="btn btn-primary">Add</button>
              </form>
            </section>
          </div>
        </div>
      )}

      {isAdmin && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Orders to approve ({pendingOrders.length})</h2>
          <table className="tbl mt-2"><tbody>
            {pendingOrders.length === 0 && <tr><td className="text-ink-soft">Nothing waiting.</td></tr>}
            {pendingOrders.map((o) => (
              <tr key={o.id}>
                <td className="num text-ink-soft">{o.createdAt.slice(0, 10)}</td>
                <td><b>{byId.get(o.memberId)?.name}</b> <span className="text-ink-soft">({bal.get(o.memberId) ?? 0} {d.dojo.currency})</span></td>
                <td>{o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}{o.targetId && <span className="text-ink-soft"> → {byId.get(o.targetId)?.name}</span>}{o.note && <div className="text-xs text-ink-soft">{o.note}</div>}</td>
                <td className="num text-right font-semibold">{o.total}</td>
                <td className="text-right whitespace-nowrap">
                  <form action={decideOrder} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="approve" /><button className="btn btn-primary py-1 text-xs">Approve</button></form>{" "}
                  <form action={decideOrder} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="reject" /><button className="btn py-1 text-xs">Reject</button></form>
                </td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card p-4">
            <h2 className="h-display text-xl font-semibold">Semester income</h2>
            <p className="text-sm text-ink-soft">Credits every member once, at the start of a semester.</p>
            <form action={paySemesterIncome} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="dojo" value={dojo} />
              <input name="amount" type="number" min={1} className="input max-w-28" defaultValue={d.rules.shc.semesterIncome} />
              <input name="label" className="input max-w-56" placeholder="e.g. Semester 1, 2027 income" required />
              <button className="btn btn-primary">Pay everyone</button>
            </form>
          </section>
          <section className="card p-4">
            <h2 className="h-display text-xl font-semibold">Inactivity decay</h2>
            {d.rules.shc.decay ? (
              <>
                <p className="text-sm text-ink-soft">{d.rules.shc.decay.percentPerDay}%/day after {d.rules.shc.decay.graceDays} days without a bout; wiped after {d.rules.shc.decay.wipeAfterDays ?? "∞"} days. Decayed credit returns to the Central Bank.</p>
                <ul className="mt-2 text-sm">
                  {decayRows.length === 0 && <li className="text-ink-soft">Nobody owes decay right now.</li>}
                  {decayRows.map((r) => <li key={r.m.id}>{r.m.name}: <b className="num">−{r.owed.amount}</b> <span className="text-ink-soft">(last bout {r.last ?? "never"})</span></li>)}
                </ul>
                {decayRows.length > 0 && (
                  <form action={runDecay} className="mt-3"><input type="hidden" name="dojo" value={dojo} /><button className="btn btn-danger">Post decay</button></form>
                )}
              </>
            ) : <p className="text-sm text-ink-soft">Switched off.</p>}
          </section>
        </div>
      )}

      {isAdmin && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Buy-backs ({openBuyBacks.length})</h2>
          <table className="tbl mt-2"><tbody>
            {openBuyBacks.length === 0 && <tr><td className="text-ink-soft">No open buy-backs.</td></tr>}
            {openBuyBacks.map((b) => (
              <tr key={b.id}>
                <td><b>{byId.get(b.memberId)?.name}</b></td>
                <td>Level {b.level}: {b.challenge}</td>
                <td className="num text-right">+{b.reward}</td>
                <td className="whitespace-nowrap text-right">
                  <form action={decideBuyBack} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={b.id} /><input type="hidden" name="decision" value="completed" /><button className="btn btn-primary py-1 text-xs">Completed</button></form>{" "}
                  <form action={decideBuyBack} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={b.id} /><input type="hidden" name="decision" value="failed" /><button className="btn py-1 text-xs">Failed</button></form>
                </td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}

      {isAdmin && (() => {
        const t = standings(d);
        const rows = d.members.filter((m) => !m.isBank).map((m) => ({ id: m.id, name: m.name, rating: t.get(m.id)?.rating ?? d.rules.elo.defaultRating, tier: t.get(m.id)?.tier.name ?? "", balance: bal.get(m.id) ?? 0 })).sort((a, b) => b.rating - a.rating);
        return (
          <section id="recalibrate" className="card">
            <div className="p-4 pb-2">
              <h2 className="h-display text-xl font-semibold">Recalibrate Elo and {d.dojo.currency}</h2>
              <p className="text-sm text-ink-soft">Type the new value next to any player and leave the rest blank. Each change is saved as a logged adjustment with your reason, so bout history stays intact.</p>
            </div>
            <RecalibrateForm dojo={dojo} rows={rows} currency={d.dojo.currency} disabled={d.mode !== "live"} />
          </section>
        );
      })()}

      {isAdmin && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Grant or charge {d.dojo.currency}</h2>
          <p className="text-sm text-ink-soft">For hayasuburi rewards, attendance, buy-ins or corrections. Every entry is logged with your name.</p>
          <form action={grantShc} className="mt-3 grid gap-3 sm:grid-cols-5">
            <input type="hidden" name="dojo" value={dojo} />
            <select name="direction" className="input"><option value="grant">Grant to</option><option value="charge">Charge from</option></select>
            <select name="member" className="input" required><option value="">Member</option>{d.members.filter((m) => !m.isBank).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            <input name="amount" type="number" min={1} step={1} className="input" placeholder="Amount" required />
            <input name="memo" className="input" placeholder="Reason" required />
            <button className="btn btn-primary justify-center">Post</button>
          </form>
        </section>
      )}
    </div>
  );
}
