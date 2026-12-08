import Link from "next/link";
import { notFound } from "next/navigation";
import { Koban, KobanIcon } from "@/components/Koban";
import { lookOf } from "@/lib/skinData";
import { balances, fmtNum, holdings, isListed, lastActive, loadDojo } from "@/lib/data";
import { modifierCatalog, modifierForItem } from "@/lib/engine/modifiers";
import { HayaUse } from "./Inventory";
import { TransferForm } from "../shc-forms";
import { DEFAULT_TRANSFER_FEE } from "@/lib/engine/payouts";
import { buyBackLevel, decayOwed } from "@/lib/engine/shc";
import { requestBuyBack } from "../actions";
import { Notice, Stat } from "@/components/ui";

const KIND: Record<string, string> = { opening: "Opening balance", match: "Shiai stake", purchase: "Market purchase", grant: "Grant", buy_in: "Buy-back reward", refund: "Refund", adjustment: "Adjustment", transfer: "Transfer", income: "Semester income", referral: "Referral reward", decay: "Inactivity decay", expiry: "Expired", bet: "Spectator bet", gacha: "Daily gacha" };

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
  const who = (id: string | null) => (id ? byId.get(id)?.name ?? d.boardWallets.find((w) => w.id === id)?.name ?? "?" : "Central Bank");
  const now = new Date();
  const last = lastActive(d).get(memberId) ?? null;
  const decay = d.rules.shc.decay;
  const clockFrom = last && decay?.startsOn && last < decay.startsOn ? decay.startsOn : last;
  const inactiveDays = clockFrom ? Math.floor((now.getTime() - new Date(clockFrom).getTime()) / 86_400_000) : null;
  const owed = decayOwed(last, d.ledger.filter((l) => l.kind === "decay" && l.from === memberId).map((l) => l.createdAt).sort().pop() ?? null, now, bal, d.rules.shc);
  const isMe = d.me?.memberId === memberId;
  const inv = holdings(d, memberId).filter((h) => h.qty > 0);
  const meRow = byId.get(memberId);
  const referred = d.members.filter((x) => x.referredBy === memberId);
  const referralEarned = rows.filter((l) => l.to === memberId && l.kind === "referral").reduce((s, l) => s + l.amount, 0);
  const openBB = d.buyBacks.find((b) => b.memberId === memberId && ["requested", "assigned"].includes(b.status));
  const nextBB = buyBackLevel(d.buyBacks.filter((b) => b.memberId === memberId && b.status === "completed").map((b) => b.completedAt ?? b.createdAt), now, d.rules.shc);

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
      {/* The balance as a koban (Sò, 2026-12-04). */}
      <section className="card flex flex-wrap items-center gap-5 p-4 sm:p-6">
        <Koban amount={fmtNum(bal)} currency={d.dojo.currency} className="w-[130px] shrink-0 sm:w-[150px]" face={lookOf(d, memberId)?.koban} />
        <div className="min-w-[180px] flex-1 space-y-3">
          <div>
            <div className="text-xs uppercase tracking-wider text-ink-soft">Balance</div>
            <div className="num h-display text-4xl font-semibold"><KobanIcon /> {fmtNum(bal)} <span className="text-lg text-ink-soft">{d.dojo.currency}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Earned" value={<><KobanIcon /> {fmtNum(inflow)}</>} />
            <Stat label="Spent / lost" value={<><KobanIcon /> {fmtNum(outflow)}</>} />
          </div>
        </div>
      </section>
      {isMe && d.mode === "live" && (
        <section className="card p-4">
          <div className="h-display text-xl font-semibold">Send {d.dojo.currency}</div>
          <div className="mt-2"><TransferForm dojo={dojo} balance={bal} currency={d.dojo.currency} rate={d.rules.shc.transferFee ?? DEFAULT_TRANSFER_FEE} members={[...d.members.filter((x) => isListed(x) && x.id !== memberId).map((x) => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name)), ...d.boardWallets.map((w) => ({ id: w.id, name: `${w.name} (board quest fund)` }))]} /></div>
        </section>
      )}
      <section className="card p-4">
        <div className="h-display text-xl font-semibold">Inventory</div>
        {inv.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">Nothing yet. Buffs, nerfs and hayasuburi you buy in the market land here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {inv.map((h) => {
              const haya = h.category.startsWith("haya");
              const mod = modifierForItem(h.name, modifierCatalog(d.rules).defs);
              return (
                <li key={h.itemId ?? h.name} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">{h.name}</span>
                    <span className="num text-sm">{haya ? `${h.qty} block${h.qty === 1 ? "" : "s"} · ${fmtNum(h.qty * 10)} hayasuburi` : `× ${h.qty}`}</span>
                  </div>
                  {!haya && <p className="text-xs text-ink-soft">{mod ? `Use it from Challenges once your opponent accepts${mod.kind === "nerf" ? " (it hits your opponent)" : ""}.` : h.category === "skin" ? <>A skin: wear it from your <Link className="underline" href={`/d/${dojo}/shop#skins`}>locker</Link>.</> : h.category === "item" ? "Club gear: collect it from the EMB." : h.category === "bogu_rent" ? "Collect the bogu set from the EMB." : "Ask a recorder to apply it in your next shiai."}</p>}
                  {haya && isMe && d.mode === "live" && <HayaUse dojo={dojo} item={{ key: h.itemId ?? h.name, name: h.name, category: h.category, qty: h.qty }} members={d.members.filter((x) => isListed(x) && x.id !== memberId && !x.isBank).map((x) => ({ id: x.id, name: x.name }))} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {isMe && meRow?.referralCode && (
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
          <div>
            <div className="text-xs uppercase tracking-wider text-ink-soft">Your referral code{meRow.membershipNo ? ` · member #${meRow.membershipNo}` : ""}</div>
            <div className="num mt-1 text-2xl font-semibold tracking-wider">{meRow.referralCode}</div>
          </div>
          <p className="flex-1 text-ink-soft">
            Recruit a newcomer: they enter this code when they apply (or open <span className="num">/d/{dojo}/join?ref={meRow.referralCode}</span>). When the EMB team activates them you earn <b>{d.rules.registration.referralReward} {d.dojo.currency}</b>.
            {referred.length > 0 && <> So far: {referred.map((x) => x.name).join(", ")} (+{referralEarned}).</>}
          </p>
        </div>
      )}
      {decay && (
        <div className="card p-4 text-sm">
          <b>Stay active.</b> After {decay.graceDays} days without a bout or a quest (taking or completing one) you lose {decay.percentPerDay}% of your balance per day{decay.wipeAfterDays ? `, and ${decay.wipeAfterDays} days without activity wipes it` : ""}.{" "}
          {inactiveDays != null && (
            <span className={inactiveDays > decay.graceDays ? "font-semibold text-shu" : "text-ink-soft"}>
              {clockFrom === last ? "Last activity" : "Clock started at launch,"} {inactiveDays} day{inactiveDays === 1 ? "" : "s"} ago{owed.amount > 0 ? `: ${owed.amount} ${d.dojo.currency} decay pending.` : "."}
            </span>
          )}
        </div>
      )}

      {bal <= 0 && (
        <div className="card border-shu p-4 text-sm">
          <div className="h-display text-lg font-semibold">Buy back in</div>
          {openBB ? (
            <p className="mt-1">Your level {openBB.level} buy-back is <b>{openBB.status}</b>: {openBB.challenge}. An admin credits {openBB.reward} {d.dojo.currency} when it&apos;s done.</p>
          ) : (
            <>
              <p className="mt-1">Your next buy-back is level {nextBB.level}: <b>{nextBB.challenge}</b> for {nextBB.reward} {d.dojo.currency}. Each buy-back within {d.rules.shc.buyBack.windowDays} days makes the next challenge harder.</p>
              {isMe && d.mode === "live" && (
                <form action={requestBuyBack} className="mt-3"><input type="hidden" name="dojo" value={dojo} /><button className="btn btn-primary">Request buy-back</button></form>
              )}
            </>
          )}
        </div>
      )}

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
                  <td className={`num text-right font-semibold ${incoming ? "text-ok" : "text-shu"}`}>{incoming ? "+" : "−"}{fmtNum(l.amount)} <KobanIcon /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
