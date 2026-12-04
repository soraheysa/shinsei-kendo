"use client";
import { useActionState, useState } from "react";
import { setMemberAccess, setGameLink, removeMember } from "../actions";

type Opt = { role: string; label: string; level: number };
const BOARD_KEYS = [["emb", "EMB"], ["boa", "BoA"], ["bot", "BoT"]] as const;

/** One roster row: level, bogu, and board seats with positions. */
export function AccessRow({ dojo, member, levels, seats, canOwner }: {
  dojo: string;
  member: { id: string; name: string; role: string; bogu: boolean; recorder?: boolean; no?: number | null; grade: string; self?: boolean };
  levels: Opt[]; seats: Record<string, string>; canOwner: boolean;
}) {
  const [state, action, pending] = useActionState(setMemberAccess, {} as { error?: string; ok?: string });
  const [level, setLevel] = useState(member.role === "member" ? "shiaisha" : member.role);
  const boardLevel = level === "board" || level === "admin" || level === "owner";
  const locked = (member.role === "owner" || level === "owner") && !canOwner;
  return (
    <form action={action} className="grid gap-2 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[1.3fr_1fr_2fr_auto] md:items-center">
      <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={member.id} />
      <div>
        <div className="font-medium">{member.no ? <span className="num text-ink-soft">#{member.no} </span> : null}{member.name}</div>
        <div className="text-xs text-ink-soft">{member.grade}</div>
      </div>
      <select name="level" value={level} onChange={(e) => setLevel(e.target.value)} className="input py-1 text-sm" disabled={locked} aria-label={`Level for ${member.name}`}>
        {!levels.some((l) => l.role === level) && <option value={level}>{level} (legacy)</option>}
        {levels.map((l) => <option key={l.role} value={l.role} disabled={l.role === "owner" && !canOwner}>L{l.level} · {l.label}</option>)}
      </select>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {boardLevel ? (
          <>
            {BOARD_KEYS.map(([k, label]) => (
              <label key={k} className="inline-flex items-center gap-1">{label}
                <select name={`board_${k}`} defaultValue={seats[k] ?? ""} className="input w-auto py-0.5 text-xs" disabled={locked}>
                  <option value="">—</option><option value="member">Member</option><option value="deputy">Deputy</option><option value="head">Head</option>{k === "emb" && <option value="cfo">CFO</option>}
                </select>
              </label>
            ))}
            <label className="inline-flex items-center gap-1"><input type="checkbox" name="bogu" defaultChecked={member.bogu} disabled={locked} /> Bogu</label>
          </>
        ) : <span className="text-ink-soft">{level === "shiaisha" ? "Bogu: can challenge and bet" : "No bogu: can bet"}</span>}
        {level !== "owner" && level !== "admin" && (
          <label className="inline-flex items-center gap-1" title="Can log shiai in the recorder, nothing else"><input type="checkbox" name="recorder" defaultChecked={member.recorder} disabled={locked} /> Recorder</label>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button className="btn py-1 text-xs" disabled={pending || locked} aria-busy={pending}>Save</button>
        {state.ok && <span className="text-xs text-ok">✓</span>}
        {!locked && !member.self && (
          <button type="submit" formAction={removeMember} className="btn py-1 text-xs"
            onClick={(e) => { if (!confirm(`Remove ${member.name} from the club list? Their bouts and history stay, and you can restore them later.`)) e.preventDefault(); }}>
            Remove
          </button>
        )}
      </div>
      {state.error && <p className="text-xs text-shu md:col-span-4">{state.error}</p>}
    </form>
  );
}

export function GameLinkForm({ dojo, url, note }: { dojo: string; url: string; note: string }) {
  const [state, action, pending] = useActionState(setGameLink, {} as { error?: string; ok?: string });
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input name="url" type="url" className="input" placeholder="https://… (leave empty for “coming soon”)" defaultValue={url} />
      <input name="note" className="input" placeholder="Short description (optional)" defaultValue={note} maxLength={280} />
      <button className="btn btn-primary" disabled={pending} aria-busy={pending}>Save</button>
      {state.error && <p className="text-sm text-shu">{state.error}</p>}
      {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
    </form>
  );
}
