import { notFound } from "next/navigation";
import { balances, loadDojo } from "@/lib/data";
import { Notice, Stat } from "@/components/ui";

const KIND: Record<string, string> = { opening: "Opening balance", match: "Shiai stake", purchase: "Market purchase", grant: "Grant", buy_in: "Buy-in", refund: "Refund", adjustment: "Adjustment", transfer: "Transfer" };

export default async function Wallet({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ m?: string }> }) {
  const { dojo } = await params;
  const { m } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const byId = new Map(d.members.map((x) => [x.id, x]));
  const memberId = d.me?.memberId ?? (d.mode === "demo" ? (m ?? d.members[0]?.id) : null);
  if (!memberId) return <Notice>Sign in as a member to see your wallet.</Notice>;
  const bal = balances(d).get(memberId) ?? 0;
  const rows = d.ledger.filter((l) => l.from === memberId || l.to === memberId);
  const inflow = rows.filter((l) => l.to === memberId).reduce((s, l) => s + l.amount, 0);
  const outflow = rows.filter((l) => l.from === memberId).reduce((s, l) => s + l.amount, 0);
  const who = (id: string | null) => (id ? byId.get(id)?.name ?? "?" : "Central Bank");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">{byId.get(memberId)?.name}&apos;s wallet</h1>
        {d.mode === "demo" && (
          <form className="mt-3 flex gap-2">
            <select name="m" defaultValue={memberId} className="input max-w-xs">
              {d.members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <button className="btn">View</button>
          </form>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Balance" value={`${bal} ${d.dojo.currency}`} />
        <Stat label="Earned" value={inflow} />
        <Stat label="Spent / lost" value={outflow} />
      </div>
      <section className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Date</th><th>What</th><th>Counterparty</th><th>Memo</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {rows.map((l) => {
              const incoming = l.to === memberId;
              return (
                <tr key={l.id}>
                  <td className="num text-ink-soft">{l.createdAt.slice(0, 10)}</td>
                  <td>{KIND[l.kind] ?? l.kind}</td>
                  <td>{who(incoming ? l.from : l.to)}</td>
                  <td className="text-ink-soft">{l.memo}</td>
                  <td className={`num text-right font-semibold ${incoming ? "text-ok" : "text-shu"}`}>{incoming ? "+" : "−"}{l.amount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
