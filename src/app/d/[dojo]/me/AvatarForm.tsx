"use client";
import { useActionState } from "react";
import { uploadAvatar } from "../actions";

export function AvatarForm({ dojo, has, disabled }: { dojo: string; has: boolean; disabled?: boolean }) {
  const [state, action, pending] = useActionState(uploadAvatar, {} as { error?: string; ok?: string });
  return (
    <div className="space-y-2 text-sm">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="dojo" value={dojo} />
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif" className="input max-w-xs py-1" disabled={disabled} required />
        <button className="btn btn-primary" disabled={pending || disabled} aria-busy={pending}>Upload photo</button>
      </form>
      {has && (
        <form action={action}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="remove" value="1" /><button className="text-xs underline text-ink-soft" disabled={pending || disabled}>Remove photo</button></form>
      )}
      {state?.error && <p className="text-shu">{state.error}</p>}
      {state?.ok && <p className="text-ok">{state.ok}</p>}
      <p className="text-xs text-ink-soft">Square photos look best. 3 MB max. Everyone in the club can see it.</p>
    </div>
  );
}
