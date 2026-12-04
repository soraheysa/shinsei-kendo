"use client";
import { useActionState, useState } from "react";
import { spendHayasuburi } from "../actions";

type Hold = { key: string; name: string; category: string; qty: number; note?: string };

export function HayaUse({ dojo, item, members }: { dojo: string; item: Hold; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(spendHayasuburi, {} as { error?: string; ok?: string });
  const [n, setN] = useState(1);
  const set = (v: number) => setN(Math.max(1, Math.min(item.qty, Math.floor(v) || 1)));
  const grant = item.category === "haya_grant";
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="item" value={item.key} />
      <input type="hidden" name="blocks" value={n} />
      <span className="flex items-center gap-1 whitespace-nowrap">
        <button type="button" className="btn px-2 py-1" onClick={() => set(n - 1)} aria-label="One block less">−</button>
        <input className="input num w-14 px-1 py-1 text-center" inputMode="numeric" value={n} aria-label="Blocks of 10" onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")))} />
        <button type="button" className="btn px-2 py-1" onClick={() => set(n + 1)} aria-label="One block more">+</button>
        <span className="ml-1 text-ink-soft">× 10 = <b className="num text-ink">{(n * 10).toLocaleString("en-US")}</b> hayasuburi</span>
      </span>
      {grant && (
        <select name="target" className="input w-auto max-w-[12rem] py-1" required defaultValue="">
          <option value="" disabled>Grant to…</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      )}
      <button className="btn btn-primary" disabled={pending}>{grant ? "Grant" : "Skip"}</button>
      {state?.error && <span className="w-full text-shu">{state.error}</span>}
      {state?.ok && <span className="w-full text-ok">{state.ok}</span>}
    </form>
  );
}
