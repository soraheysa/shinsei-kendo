"use client";
import { useActionState, useMemo, useState } from "react";
import type { ShopItem } from "@/lib/data";
import { placeOrder } from "../actions";

const SECTIONS: [ShopItem["category"], string, string][] = [
  ["buff", "Buffs", "Help yourself in your next internal shiai."],
  ["nerf", "Nerfs", "Handicap your opponent. Choose who below."],
  ["haya_skip", "Hayasuburi", "Skip reps you owe, or hand them to someone else."],
  ["haya_grant", "", ""],
  ["item", "Item exchange", "Real gear from the club store."],
];

export function ShopClient({ dojo, canBuy, balance, currency, items, members }: { dojo: string; canBuy: boolean; balance: number | null; currency: string; items: ShopItem[]; members: { id: string; name: string }[] }) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [state, action, pending] = useActionState(placeOrder, {} as { error?: string; ok?: boolean });
  const total = useMemo(() => Object.entries(cart).reduce((s, [id, q]) => s + q * (items.find((i) => i.id === id)?.price ?? 0), 0), [cart, items]);
  const needsTarget = Object.entries(cart).some(([id, q]) => q > 0 && ["nerf", "haya_grant"].includes(items.find((i) => i.id === id)?.category ?? ""));
  const bump = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="cart" value={JSON.stringify(cart)} />
      <div className="space-y-6">
        {SECTIONS.filter(([, title]) => title).map(([cat, title, blurb]) => {
          const list = items.filter((i) => i.category === cat || (cat === "haya_skip" && i.category === "haya_grant"));
          if (!list.length) return null;
          return (
            <section key={cat}>
              <h2 className="h-display text-2xl font-semibold">{title}</h2>
              <p className="text-sm text-ink-soft">{blurb}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {list.map((it) => (
                  <div key={it.id} className="card flex items-start justify-between gap-3 p-4">
                    <div>
                      <div className="font-semibold">{it.name}</div>
                      <div className="text-sm text-ink-soft">{it.description}</div>
                      <div className="mt-1 text-sm">
                        {it.price != null ? <b className="num">{it.price} {currency}</b> : <span className="text-ink-soft">Price not set yet</span>}
                        {it.unit && <span className="text-ink-soft"> · {it.unit}</span>}
                      </div>
                    </div>
                    {canBuy && it.price != null && (
                      <div className="flex items-center gap-1">
                        <button type="button" className="btn px-2 py-1" onClick={() => bump(it.id, -1)}>−</button>
                        <span className="num w-6 text-center">{cart[it.id] ?? 0}</span>
                        <button type="button" className="btn px-2 py-1" onClick={() => bump(it.id, 1)}>+</button>
                      </div>
                    )}
                  </div>
                ))}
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
            <div className="text-sm text-ink-soft">Balance: <b className="num text-ink">{balance}</b> {currency}</div>
            <div className="text-sm">Total: <b className="num">{total}</b> {currency}</div>
            {needsTarget && (
              <label className="block text-sm">Target member
                <select name="target" className="input mt-1" required>
                  <option value="">Choose</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
            )}
            <label className="block text-sm">Note<input name="note" className="input mt-1" placeholder="Which bout is this for?" /></label>
            {state?.error && <p className="text-sm text-shu">{state.error}</p>}
            {state?.ok && <p className="text-sm text-ok">Order sent. An admin will approve it.</p>}
            <button className="btn btn-primary w-full justify-center" disabled={pending || total === 0 || (balance ?? 0) < total}>Place order</button>
          </>
        )}
      </aside>
    </form>
  );
}
