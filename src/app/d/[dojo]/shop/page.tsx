import { notFound } from "next/navigation";
import { balances, can, fmtNum, loadDojo, rentedPeriods } from "@/lib/data";
import { isBoguRental } from "@/lib/data";
import { boguRentQuote, DEFAULT_BOGU_RENT } from "@/lib/engine/payouts";
import { clubToday } from "@/lib/engine/semester";
import { RentBoguForm } from "../shc-forms";
import Link from "next/link";
import { ShopClient } from "./ShopClient";
import { SkinsMarket } from "./Skins";

export default async function Shop({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const myBal = d.me?.memberId ? balances(d).get(d.me.memberId) ?? 0 : null;
  const meM = d.me?.memberId ? d.members.find((m) => m.id === d.me!.memberId) : undefined;
  const fees = d.rules.shc.boguRent?.length ? d.rules.shc.boguRent : DEFAULT_BOGU_RENT;
  const quote = meM ? boguRentQuote({ bogu: !!meM.bogu, boguSince: meM.boguSince ?? null, today: clubToday(), semesters: d.rules.semesters ?? [], fees, rented: rentedPeriods(d, meM.id) }) : null;
  const myOrders = d.me?.memberId ? d.orders.filter((o) => o.memberId === d.me!.memberId) : [];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Challenger Market</h1>
        <p className="mt-2 text-ink-soft">Spend {d.dojo.currency} on gear, buffs for your next bout, nerfs for your opponent, or hayasuburi deals, and <a className="underline" href="#skins">skins</a> to change how you look. Buffs, nerfs and hayasuburi go through straight away and land in your wallet; club items need EMB approval.{can(d.me, "grant_shc") && <> <Link className="underline" href={`/d/${dojo}/admin/market`}>Edit items &amp; prices</Link></>}</p>
      </div>
      <ShopClient
        dojo={dojo}
        canBuy={d.mode === "live" && Boolean(d.me?.memberId)}
        balance={myBal}
        currency={d.dojo.currency}
        items={d.shop}
      />
      <SkinsMarket d={d} dojo={dojo} />
      <section className="card space-y-2 p-4">
        <h2 className="h-display text-2xl font-semibold">Bogu rental</h2>
        <p className="text-sm text-ink-soft">For new bogu members: {fees.map((f, i) => `${fmtNum(f)} ${d.dojo.currency} for the ${["first", "second", "third", "fourth"][i] ?? `${i + 1}th`} semester`).join(", ")} after you get bogu status. After {fees.length} semesters (about {fees.length * 4} months) bogu can&apos;t be rented any more. The club has a limited number of sets, so a rental is a request: the fee is held when you ask, and the EMB confirms when a set is free (or gives the fee back).</p>
        {!meM ? <p className="text-sm text-ink-soft">Sign in as a member to rent.</p>
          : myOrders.some((o) => o.status === "pending" && isBoguRental(o)) ? <p className="text-sm"><b>Waiting for the EMB</b> to confirm your bogu rental. The fee is held until then.</p>
          : quote?.ok ? <RentBoguForm dojo={dojo} fee={quote.fee} label={quote.periodName} currency={d.dojo.currency} disabled={d.mode !== "live" || (myBal ?? 0) < quote.fee} />
          : <p className="text-sm">{quote?.reason}</p>}
      </section>
      {myOrders.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">My orders</h2>
          <table className="tbl mt-2"><tbody>
            {myOrders.map((o) => (
              <tr key={o.id}><td className="num text-ink-soft">{o.createdAt.slice(0, 10)}</td><td>{o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</td><td className="num text-right">{fmtNum(o.total)}</td><td className="capitalize">{o.status === "pending" ? (o.stage === "cfo" ? "Waiting for EMB CFO" : "Waiting for Head of EMB") : o.status}</td></tr>
            ))}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
