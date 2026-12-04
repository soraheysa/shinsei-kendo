"use client";
import { useActionState, useState } from "react";
import { fundBoardWallet, rentBogu, setBogu, transferShc } from "./actions";

type S = { error?: string; ok?: string };
const fmt = (n: number) => n.toLocaleString("en-US");
const Msg = ({ s }: { s: S }) => (<>{s?.error && <span className="w-full text-sm text-shu">{s.error}</span>}{s?.ok && <span className="w-full text-sm text-ok">{s.ok}</span>}</>);

export function TransferForm({ dojo, members, balance, rate, currency }: { dojo: string; members: { id: string; name: string }[]; balance: number; rate: number; currency: string }) {
  const [state, action, pending] = useActionState(transferShc, {} as S);
  const [amt, setAmt] = useState(0);
  const fee = amt > 0 && rate > 0 ? Math.max(1, Math.ceil(amt * rate - 1e-9)) : 0;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <select name="to" className="input max-w-[12rem]" required defaultValue="">
        <option value="" disabled>Send to…</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <input name="amount" className="input num w-24" inputMode="numeric" placeholder="Amount" required onChange={(e) => setAmt(Math.floor(Number(e.target.value.replace(/\D/g, ""))) || 0)} />
      <input name="note" className="input max-w-[14rem]" placeholder="Note (optional)" maxLength={120} />
      <button className="btn btn-primary" disabled={pending || amt <= 0 || amt + fee > balance}>Send</button>
      <span className="w-full text-xs text-ink-soft">
        {amt > 0 ? <>They get <b className="num">{fmt(amt)}</b>, the house fee is <b className="num">{fmt(fee)}</b> ({Math.round(rate * 100)}%), you pay <b className="num">{fmt(amt + fee)}</b> {currency}.</> : <>A {Math.round(rate * 100)}% fee (at least 1) goes to the house on every transfer.</>}
        {amt + fee > balance && amt > 0 && <span className="text-shu"> Not enough {currency}.</span>}
      </span>
      <Msg s={state} />
    </form>
  );
}

export function RentBoguForm({ dojo, fee, label, currency, disabled }: { dojo: string; fee: number; label: string; currency: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(rentBogu, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <button className="btn btn-primary" disabled={pending || disabled}>Request bogu for {label} · {fmt(fee)} {currency}</button>
      <Msg s={state} />
    </form>
  );
}

export function BoguRow({ dojo, m, canEdit }: { dojo: string; m: { id: string; name: string; level: string; bogu: boolean; since: string | null; rentals: string }; canEdit: boolean }) {
  const [state, action, pending] = useActionState(setBogu, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="member" value={m.id} />
      <span className="min-w-[10rem] flex-1 font-semibold">{m.name} <span className="font-normal text-ink-soft">· {m.level}</span></span>
      <label className="flex items-center gap-1"><input type="checkbox" name="bogu" defaultChecked={m.bogu} disabled={!canEdit} /> Bogu</label>
      <label className="flex items-center gap-1 text-ink-soft">since <input type="date" name="since" className="input w-40 py-1" defaultValue={m.since ?? ""} disabled={!canEdit} /></label>
      <span className="w-32 text-xs text-ink-soft">{m.rentals}</span>
      {canEdit && <button className="btn py-1 text-xs" disabled={pending}>Save</button>}
      <Msg s={state} />
    </form>
  );
}


export function FundBoardWallet({ dojo, board, currency }: { dojo: string; board: string; currency: string }) {
  const [state, action, pending] = useActionState(fundBoardWallet, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="board" value={board} />
      <select name="direction" className="input w-auto" defaultValue="add">
        <option value="add">Add from the house</option>
        <option value="back">Return to the house</option>
      </select>
      <input name="amount" className="input num w-24" inputMode="numeric" placeholder={currency} required />
      <input name="note" className="input w-40" placeholder="Note (optional)" maxLength={120} />
      <button className="btn btn-primary" disabled={pending}>Save</button>
      <Msg s={state} />
    </form>
  );
}
