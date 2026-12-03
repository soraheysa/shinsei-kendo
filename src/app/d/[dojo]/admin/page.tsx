import { notFound } from "next/navigation";
import { balances, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { decideOrder, grantShc } from "../actions";

export default async function Admin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!d.me?.role || !["owner", "admin", "recorder"].includes(d.me.role)) return <Notice tone="warn">Admins only.</Notice>;
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const bal = balances(d);
  const pendingOrders = d.orders.filter((o) => o.status === "pending");
  const isAdmin = ["owner", "admin"].includes(d.me.role);

  return (
    <div className="space-y-6">
      <h1 className="h-display text-4xl font-semibold">Admin desk</h1>
      <p className="text-ink-soft">Pending bouts are confirmed on the Shiai page. Prices, roster and seasons are edited in the Supabase dashboard for now.</p>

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
