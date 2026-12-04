"use client";
import { useActionState, useMemo, useState } from "react";
import type { ShopItem } from "@/lib/data";
import { placeOrder } from "../actions";

const SECTIONS: [ShopItem["category"][], string, string][] = [
  [["buff"], "Buffs", "Help yourself in an internal shiai. Bought straight away and kept in your wallet; use one on a challenge once your opponent accepts."],
  [["nerf"], "Nerfs", "Handicap your opponent. Kept in your wallet; it hits your opponent when you use it on an accepted challenge."],
  [["haya_skip", "haya_grant"], "Hayasuburi", "Sold in blocks of 10. Skip reps you owe, or grant them to someone, from your wallet."],
  [["item"], "Item exchange", "Real club gear. Approved by the EMB CFO, then the Head of EMB; credit is taken on approval."],
];
const fmt = (n: number) => n.toLocaleString("en-US");
const isHaya = (c: string) => c === "haya_skip" || c === "haya_grant";

export function ShopClient({ dojo, canBuy, balance, currency, items }: { dojo: string; canBuy: boolean; balance: number | null; currency: string; items: ShopItem[] }) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [state, action, pending] = useActionState(placeOrder, {} as { error?: string; ok?: string });
  const total = useMemo(() => Object.entries(cart).reduce((s, [id, q]) => s + q * (items.find((i) => i.id === id)?.price ?? 0), 0), [cart, items]);
  const setQty = (id: string, q: number) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(999, Math.floor(q) || 0)) }));
  const picked = Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => ({ it: items.find((i) => i.id === id)!, q })).filter((x) => x.it);
  const hasGear = picked.some((x) => x.it.category === "item");

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_320px]" onSubmit={() => setTimeout(() => setCart({}), 0)}>
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="cart" value={JSON.stringify(cart)} />
      <div className="space-y-6">
        {SECTIONS.map(([cats, title, blurb]) => {
          const list = items.filter((i) => cats.includes(i.category));
          if (!list.length) return null;
          return (
            <section key={title}>
              <h2 className="h-display text-2xl font-semibold">{title}</h2>
              <p className="text-sm text-ink-soft">{blurb}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {list.map((it) => {
                  const q = cart[it.id] ?? 0;
                  return (
                    <div key={it.id} className="card flex items-start justify-between gap-3 p-4">
                      <div>
                        <div className="font-semibold">{it.name}</div>
                        <div className="text-sm text-ink-soft">{it.description}</div>
                        <div className="mt-1 text-sm">
                          {it.price != null ? <b className="num">{fmt(it.price)} {currency}</b> : <span className="text-ink-soft">Price not set yet</span>}
                          <span className="text-ink-soft"> · {isHaya(it.category) ? "per block of 10" : it.unit ?? ""}</span>
                        </div>
                        {isHaya(it.category) && q > 0 && <div className="mt-1 text-xs"><b className="num">{q}</b> × 10 = <b className="num">{fmt(q * 10)}</b> hayasuburi</div>}
                      </div>
                      {canBuy && it.price != null && (
                        <div className="flex items-center gap-1">
                          <button type="button" className="btn px-2 py-1" onClick={() => setQty(it.id, q - 1)} aria-label={`One less ${it.name}`}>−</button>
                          <input className="input num w-14 px-1 py-1 text-center" inputMode="numeric" value={q} aria-label={`${it.name} quantity${isHaya(it.category) ? " (blocks of 10)" : ""}`}
                            onChange={(e) => setQty(it.id, Number(e.target.value.replace(/\D/g, "")))} />
                          <button type="button" className="btn px-2 py-1" onClick={() => setQty(it.id, q + 1)} aria-label={`One more ${it.name}`}>+</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <aside className="card h-fit space-y-3 p-4 lg:sticky lg:top-20">
        <div className="h-display text-xl font-semibold">Your order</div>
        {!canBuy && <p className="text-sm text-ink-soft">Sign in as a member to buy.</p>}
        {canBuy && (
          <>
            <div className="text-sm text-ink-soft">Balance: <b className="num text-ink">{fmt(balance ?? 0)}</b> {currency}</div>
            {picked.length > 0 && (
              <ul className="space-y-1 text-sm">
                {picked.map(({ it, q }) => (
                  <li key={it.id} className="flex justify-between gap-2"><span>{q}× {it.name}{isHaya(it.category) ? ` (${fmt(q * 10)} haya)` : ""}</span><span className="num">{fmt(q * (it.price ?? 0))}</span></li>
                ))}
              </ul>
            )}
            <div className="text-sm">Total: <b className="num">{fmt(total)}</b> {currency}</div>
            {(balance ?? 0) < total && <p className="text-sm text-shu">Not enough {currency}.</p>}
            {hasGear && <p className="text-xs text-ink-soft">Items need approval (EMB CFO, then Head of EMB). Everything else goes through now.</p>}
            <label className="block text-sm">Note (optional)<input name="note" className="input mt-1" maxLength={200} /></label>
            {state?.error && <p className="text-sm text-shu">{state.error}</p>}
            {state?.ok && <p className="text-sm text-ok">{state.ok}</p>}
            <button className="btn btn-primary w-full justify-center" disabled={pending || total === 0 || (balance ?? 0) < total} aria-busy={pending}>{pending ? "Buying…" : "Buy"}</button>
          </>
        )}
      </aside>
    </form>
  );
}
