"use client";
import { useActionState, useState } from "react";
import { checkIn, reviewSession, saveVotes, scheduleSession } from "./actions";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="w-full text-sm font-medium text-shu">{s.error}</p>}{s?.ok && <p className="w-full text-sm font-medium text-ok">{s.ok}</p>}</>);

/** Availability grid: days across, hours down. Each cell shows the vote count; bogu members tick theirs. */
export function VoteGrid({ dojo, days, hours, counts, mine, canVote, best }: {
  dojo: string; days: { date: string; label: string }[]; hours: { h: number; label: string }[];
  counts: Record<string, number>; mine: string[]; canVote: boolean; best: number;
}) {
  const [state, action, pending] = useActionState(saveVotes, {} as S);
  const [picked, setPicked] = useState(new Set(mine));
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="dojo" value={dojo} />
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr><th className="w-16" />{days.map((d) => <th key={d.date} className="min-w-[4.5rem] px-1 text-center font-semibold">{d.label}</th>)}</tr>
          </thead>
          <tbody>
            {hours.map(({ h, label }) => (
              <tr key={h}>
                <th className="whitespace-nowrap pr-1 text-right font-normal text-ink-soft">{label}</th>
                {days.map((d) => {
                  const k = `${d.date}|${h}`;
                  const mineNow = picked.has(k);
                  // Others' votes plus mine as currently ticked.
                  const n = (counts[k] ?? 0) - (mine.includes(k) ? 1 : 0) + (mineNow ? 1 : 0);
                  const heat = best > 0 ? Math.min(1, n / best) : 0;
                  return (
                    <td key={k} className="p-0">
                      <label className={`flex h-8 items-center justify-center rounded-md border text-center ${mineNow ? "border-[var(--brand)] font-semibold" : "border-line"} ${canVote ? "cursor-pointer" : ""}`}
                        style={{ background: n ? `color-mix(in srgb, var(--brand-amber) ${Math.round(15 + heat * 65)}%, transparent)` : undefined }}
                        title={`${d.label} ${label}: ${n} vote(s)`}>
                        {canVote && <input type="checkbox" name="cell" value={k} checked={mineNow} onChange={() => toggle(k)} className="sr-only" />}
                        <span className="num">{n || ""}{mineNow ? " ✓" : ""}</span>
                      </label>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canVote && (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={pending}>Save my availability</button>
          <span className="text-xs text-ink-soft">Tap every hour you can train, then save. Numbers are how many bogu members can make it.</span>
          <Msg s={state} />
        </div>
      )}
    </form>
  );
}

const TIMES = Array.from({ length: (22 - 9) * 2 + 1 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function ScheduleForm({ dojo, days, suggestion }: { dojo: string; days: { date: string; label: string }[]; suggestion: { date: string; start: string; end: string } | null }) {
  const [state, action, pending] = useActionState(scheduleSession, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="space-y-1"><span className="block text-xs text-ink-soft">Day</span>
        <select name="held_on" className="input" defaultValue={suggestion?.date ?? days[0]?.date}>{days.map((d) => <option key={d.date} value={d.date}>{d.label}</option>)}</select>
      </label>
      <label className="space-y-1"><span className="block text-xs text-ink-soft">Start</span>
        <select name="starts_at" className="input" defaultValue={suggestion?.start ?? "18:00"}>{TIMES.slice(0, -1).map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="space-y-1"><span className="block text-xs text-ink-soft">End</span>
        <select name="ends_at" className="input" defaultValue={suggestion?.end ?? "20:00"}>{TIMES.slice(1).map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="space-y-1"><span className="block text-xs text-ink-soft">Title</span>
        <input name="title" className="input w-44" placeholder="Special training" maxLength={80} />
      </label>
      <label className="space-y-1"><span className="block text-xs text-ink-soft">Place</span>
        <input name="place" className="input w-44" placeholder="Optional" maxLength={120} />
      </label>
      <label className="min-w-[14rem] flex-1 space-y-1"><span className="block text-xs text-ink-soft">Note</span>
        <input name="note" className="input w-full" placeholder="Optional: focus, what to bring" maxLength={500} />
      </label>
      <button className="btn btn-primary" disabled={pending}>Confirm slot</button>
      <Msg s={state} />
    </form>
  );
}

export function CheckInButton({ dojo, session, label }: { dojo: string; session: string; label: string }) {
  const [state, action, pending] = useActionState(checkIn, {} as S);
  if (state?.ok) return <p className="text-sm font-medium text-ok">{state.ok}</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="session" value={session} />
      <button className="btn btn-primary" disabled={pending}>{label}</button>
      <Msg s={state} />
    </form>
  );
}

export interface ReviewLine { memberId: string; name: string; outcome: "on_time" | "late" | "absent"; checkedIn: string | null; walkIn: boolean; prior: number; fine: number }

/** Review list: absentees and lates among confirmed members, with an Excuse box each, then Approve. */
export function ReviewForm({ dojo, session, lines, currency }: { dojo: string; session: string; lines: ReviewLine[]; currency: string }) {
  const [state, action, pending] = useActionState(reviewSession, {} as S);
  const [excused, setExcused] = useState(new Set<string>());
  if (state?.ok) return <p className="text-sm font-medium text-ok">{state.ok}</p>;
  const misses = lines.filter((l) => !l.walkIn && l.outcome !== "on_time");
  const attended = lines.filter((l) => l.outcome !== "absent");
  const total = misses.filter((l) => !excused.has(l.memberId)).reduce((s, l) => s + l.fine, 0);
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="session" value={session} />
      {misses.length === 0 ? <p className="text-ink-soft">Everyone who confirmed checked in on time.</p> : (
        <table className="w-full text-left">
          <thead className="text-xs text-ink-soft"><tr><th className="py-1">Member</th><th>Status</th><th>Streak</th><th className="text-right">Fine</th><th className="text-right">Excuse</th></tr></thead>
          <tbody className="divide-y divide-line">
            {misses.map((l) => (
              <tr key={l.memberId}>
                <td className="py-1.5">{l.name}</td>
                <td>{l.outcome === "absent" ? <span className="font-medium text-shu">Absent</span> : <span className="font-medium text-[var(--brand)]">Late ({l.checkedIn})</span>}</td>
                <td className="num">{l.prior ? `${l.prior + 1} in a row` : "First"}</td>
                <td className="num text-right">{excused.has(l.memberId) ? <s>{l.fine}</s> : l.fine} {currency}</td>
                <td className="text-right"><input type="checkbox" name="excuse" value={l.memberId} checked={excused.has(l.memberId)}
                  onChange={() => setExcused((p) => { const n = new Set(p); if (n.has(l.memberId)) n.delete(l.memberId); else n.add(l.memberId); return n; })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-ink-soft">{attended.length} checked in{attended.some((l) => l.walkIn) ? ` (${attended.filter((l) => l.walkIn).length} without confirming, never fined)` : ""}. A fine never takes a balance below zero.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={pending}>Approve review{total ? ` · fine ${total} ${currency}` : ""}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}
