"use client";
import { useActionState, useState } from "react";
import { awardTask, claimTask, createTask, rentBogu, setBogu, transferShc } from "./actions";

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
      <button className="btn btn-primary" disabled={pending || disabled}>Rent for {label} · {fmt(fee)} {currency}</button>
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

export function TaskCreateForm({ dojo }: { dojo: string }) {
  const [state, action, pending] = useActionState(createTask, {} as S);
  return (
    <form action={action} className="grid gap-2 text-sm sm:grid-cols-[1fr_7rem]">
      <input type="hidden" name="dojo" value={dojo} />
      <input name="title" className="input" placeholder="Task, e.g. Help set up the dojo before practice" required maxLength={120} />
      <input name="reward" className="input num" inputMode="numeric" placeholder="Reward" required />
      <textarea name="description" className="input sm:col-span-2" placeholder="Details (optional)" maxLength={600} rows={2} />
      <label className="flex items-center gap-2"><input type="checkbox" name="repeatable" /> Can be done more than once</label>
      <button className="btn btn-primary" disabled={pending}>Post task</button>
      <Msg s={state} />
    </form>
  );
}

export function TaskClaimForm({ dojo, task }: { dojo: string; task: string }) {
  const [state, action, pending] = useActionState(claimTask, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <input name="note" className="input max-w-xs py-1" placeholder="What you did (optional)" maxLength={300} />
      <button className="btn py-1" disabled={pending}>I did this</button>
      <Msg s={state} />
    </form>
  );
}

export function TaskAwardForm({ dojo, task, members }: { dojo: string; task: string; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(awardTask, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <select name="member" className="input max-w-[12rem] py-1" required defaultValue="">
        <option value="" disabled>Confirm for…</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <button className="btn py-1" disabled={pending}>Confirm &amp; pay</button>
      <Msg s={state} />
    </form>
  );
}
