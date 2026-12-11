"use client";
import { useActionState, useEffect, useRef } from "react";
import { addRemark, deleteRemark, editRemark } from "./remarkActions";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="text-sm font-medium text-shu">{s.error}</p>}{s?.ok && <p className="text-sm font-medium text-ok">{s.ok}</p>}</>);

export interface LinkOption { value: string; label: string }

/** BoT and above: write a remark that is general, or about one bout, or one special training session. */
export function NewRemarkForm({ dojo, memberId, bouts, sessions, preset }: {
  dojo: string; memberId: string; bouts: LinkOption[]; sessions: LinkOption[]; preset?: string;
}) {
  const [state, action, pending] = useActionState(addRemark, {} as S);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  const valid = preset && [...bouts, ...sessions].some((o) => o.value === preset) ? preset : "general";
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="member" value={memberId} />
      <label className="block text-sm">About
        <select name="link" className="input mt-1" defaultValue={valid}>
          <option value="general">General remark</option>
          {bouts.length > 0 && <optgroup label="A bout">{bouts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
          {sessions.length > 0 && <optgroup label="A special training session">{sessions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
        </select>
      </label>
      <label className="block text-sm">Remark
        <textarea name="body" className="input mt-1" rows={4} maxLength={4000} required placeholder="Strengths, what to work on, next focus" />
      </label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="private" /> BoT only (hidden from the member)</label>
        <button className="btn btn-primary ml-auto" disabled={pending}>{pending ? "Saving…" : "Save remark"}</button>
      </div>
      <Msg s={state} />
    </form>
  );
}

/** Author (or owner/admin): edit or delete one remark. */
export function RemarkTools({ dojo, id, body, hidden }: { dojo: string; id: string; body: string; hidden: boolean }) {
  const [es, edit, editing] = useActionState(editRemark, {} as S);
  const [ds, del, deleting] = useActionState(deleteRemark, {} as S);
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-ink-soft">Edit</summary>
      <form action={edit} className="mt-2 space-y-2">
        <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={id} />
        <textarea name="body" className="input text-sm" rows={3} maxLength={4000} defaultValue={body} required />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2"><input type="checkbox" name="private" defaultChecked={hidden} /> BoT only</label>
          <button className="btn btn-primary ml-auto" disabled={editing}>{editing ? "Saving…" : "Save"}</button>
        </div>
        <Msg s={es} />
      </form>
      <form action={del} className="mt-2 flex items-center gap-3" onSubmit={(e) => { if (!window.confirm("Delete this remark?")) e.preventDefault(); }}>
        <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={id} />
        <button className="btn text-shu" disabled={deleting}>{deleting ? "Deleting…" : "Delete remark"}</button>
        <Msg s={ds} />
      </form>
    </details>
  );
}
