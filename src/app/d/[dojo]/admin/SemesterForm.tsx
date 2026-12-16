"use client";
import Link from "next/link";
import { useActionState } from "react";
import { deleteSemester, saveSemester } from "../actions";

export function SemesterRow({ dojo, s, current, season }: { dojo: string; s?: { id: string; name: string; startsOn: string; endsOn: string }; current?: boolean; season?: { href: string; label: string } }) {
  const [saved, action, pending] = useActionState(saveSemester, {} as { error?: string; ok?: string });
  const [removed, removeAction, removing] = useActionState(deleteSemester, {} as { error?: string; ok?: string });
  const state = removed.error || removed.ok ? removed : saved;
  return (
    <form action={action} className="grid items-end gap-2 border-b border-line py-3 last:border-0 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
      <input type="hidden" name="dojo" value={dojo} />
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="text-xs text-ink-soft">Name {current && <span className="rounded-full bg-ai px-1.5 text-[10px] font-semibold text-white">current</span>}
        <input name="name" className="input mt-1 text-sm" defaultValue={s?.name} placeholder="e.g. Semester 1, 2027" required maxLength={60} />
      </label>
      <label className="text-xs text-ink-soft">Starts<input name="starts_on" type="date" className="input mt-1 text-sm" defaultValue={s?.startsOn} required /></label>
      <label className="text-xs text-ink-soft">Ends<input name="ends_on" type="date" className="input mt-1 text-sm" defaultValue={s?.endsOn} required /></label>
      <div className="flex gap-1">
        <button className="btn btn-primary py-1 text-xs" disabled={pending} aria-busy={pending}>{s ? "Save" : "Add"}</button>
        {s && <button formAction={removeAction} formNoValidate className="btn py-1 text-xs" disabled={pending || removing}
          onClick={(e) => { if (!confirm(`Remove ${s.name}?`)) e.preventDefault(); }}>Remove</button>}
        {season && <Link className="btn py-1 text-xs" href={season.href}>{season.label}</Link>}
      </div>
      {state.error && <p className="text-xs text-shu sm:col-span-4">{state.error}</p>}
      {state.ok && <p className="text-xs text-ok sm:col-span-4">{state.ok}</p>}
    </form>
  );
}
