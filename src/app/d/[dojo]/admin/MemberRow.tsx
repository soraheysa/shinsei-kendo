"use client";
import Link from "next/link";
import { Fragment, useActionState, useState } from "react";
import { setMemberAccess, removeMember, restoreMember, deleteMember } from "../actions";

type Opt = { role: string; label: string; level: number };
const BOARD_KEYS = [["emb", "EMB"], ["boa", "BoA"], ["bot", "BoT"]] as const;
const POS: Record<string, string> = { member: "member", deputy: "deputy", head: "head", cfo: "CFO" };

export interface MemberRowData {
  id: string; name: string; fullName?: string | null; no?: number | null;
  role: string; levelLabel: string; grade: string; bogu: boolean; recorder: boolean;
  email?: string | null; linked?: boolean; phone?: string | null; type?: string | null;
  details: [string, string][]; self: boolean; canDeleteForGood?: boolean;
}

/** One member in the Membership list: a compact summary line, with access and
 *  details folded away until opened. Actions (Access, Edit profile, Remove) sit at the end. */
export function MemberRow({ dojo, member, levels, seats, canOwner, removed }: {
  dojo: string; member: MemberRowData; levels: Opt[]; seats: Record<string, string>; canOwner: boolean; removed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const locked = member.role === "owner" && !canOwner;
  const seatChips = BOARD_KEYS.filter(([k]) => seats[k]).map(([k, label]) => `${label} ${POS[seats[k]] ?? seats[k]}`);
  return (
    <div className="border-b border-line last:border-0">
      <div className="grid gap-2 px-4 py-3 md:grid-cols-[1.2fr_1.4fr_1.6fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="truncate font-medium">{member.no ? <span className="num text-ink-soft">#{member.no} </span> : null}{member.name}</div>
          {member.fullName && <div className="truncate text-xs text-ink-soft">{member.fullName}</div>}
        </div>
        <div className="min-w-0 text-sm">
          <div className="truncate">{member.email ?? <span className="text-ink-soft">no email</span>}</div>
          <div className="text-xs text-ink-soft">{[member.phone, member.email && !member.linked ? "not signed in yet" : null].filter(Boolean).join(" · ") || " "}</div>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="rounded-full bg-washi px-2 py-0.5 font-medium">{member.levelLabel}</span>
          {member.grade && member.grade !== "—" && <span className="rounded-full border border-line px-2 py-0.5">{member.grade}</span>}
          {member.bogu && <span className="rounded-full border border-line px-2 py-0.5">bogu</span>}
          {member.recorder && <span className="rounded-full border border-line px-2 py-0.5">recorder</span>}
          {seatChips.map((s) => <span key={s} className="rounded-full border border-line px-2 py-0.5 text-ai">{s}</span>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 md:min-w-[17.5rem] md:flex-nowrap md:justify-end">
          {removed ? (
            <form action={restoreMember} className="flex gap-1.5">
              <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={member.id} />
              <button className="btn py-1 text-xs">Restore</button>
              {member.canDeleteForGood && <button formAction={deleteMember} className="btn py-1 text-xs" title="No bouts or credit history, so it can be deleted for good"
                onClick={(e) => { if (!confirm(`Delete ${member.name} for good? This can't be undone.`)) e.preventDefault(); }}>Delete for good</button>}
            </form>
          ) : (
            <>
              <button type="button" className="btn py-1 text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Access"}</button>
              <Link className="btn py-1 text-xs" href={`/d/${dojo}/admin/members/${member.id}`}>Edit profile</Link>
              {!locked && !member.self && (
                <form action={removeMember}>
                  <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={member.id} />
                  <button className="btn py-1 text-xs text-shu"
                    onClick={(e) => { if (!confirm(`Remove ${member.name} from the club list? Their bouts and history stay, and you can restore them later.`)) e.preventDefault(); }}>
                    Remove
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
      {open && !removed && (
        <div className="grid gap-4 border-t border-dashed border-line bg-washi/40 px-4 py-3 md:grid-cols-[3fr_2fr]">
          <AccessForm dojo={dojo} member={member} levels={levels} seats={seats} canOwner={canOwner} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {member.details.map(([k, v]) => <Fragment key={k}><dt className="text-ink-soft">{k}</dt><dd className="break-words">{v || <span className="text-ink-soft">—</span>}</dd></Fragment>)}
          </dl>
        </div>
      )}
    </div>
  );
}

function AccessForm({ dojo, member, levels, seats, canOwner }: { dojo: string; member: MemberRowData; levels: Opt[]; seats: Record<string, string>; canOwner: boolean }) {
  const [state, action, pending] = useActionState(setMemberAccess, {} as { error?: string; ok?: string });
  const [level, setLevel] = useState(member.role === "member" ? "shiaisha" : member.role);
  const boardLevel = level === "board" || level === "admin" || level === "owner";
  const locked = (member.role === "owner" || level === "owner") && !canOwner;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={member.id} />
      <label className="block text-xs font-semibold">Access level
        <select name="level" value={level} onChange={(e) => setLevel(e.target.value)} className="input mt-1 py-1 text-sm" disabled={locked}>
          {!levels.some((l) => l.role === level) && <option value={level}>{level} (legacy)</option>}
          {levels.map((l) => <option key={l.role} value={l.role} disabled={l.role === "owner" && !canOwner}>L{l.level} · {l.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3 text-xs">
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
        <button className="btn btn-primary py-1 text-xs" disabled={pending || locked} aria-busy={pending}>Save access</button>
        {state.ok && <span className="text-xs text-ok">✓ Saved</span>}
        {locked && <span className="text-xs text-ink-soft">Only the owner can change the owner.</span>}
      </div>
      {state.error && <p className="text-xs text-shu">{state.error}</p>}
    </form>
  );
}
