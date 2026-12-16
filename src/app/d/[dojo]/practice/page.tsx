import { notFound } from "next/navigation";
import Link from "next/link";
import { loadDojo } from "@/lib/data";
import { cancelledDays, DAY_NAMES, nextPractice } from "@/lib/engine/practice";
import { canManagePractice, myPractice, practiceRulesOf } from "@/lib/practiceData";
import { Notice } from "@/components/ui";
import { CheckInButton, OffDaysForm, RemoveOff, ScheduleForm } from "./forms";

const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const range = (a: string, b: string) => (a === b ? dayLabel(a) : `${dayLabel(a)} – ${dayLabel(b)}`);

export default async function Practice({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const rules = practiceRulesOf(d);
  const { window: w, checkedIn, ready } = myPractice(d);
  const manage = d.mode === "live" && canManagePractice(d);
  const next = nextPractice(rules, w.date);
  const cancelled = cancelledDays(rules, w.date, 60);
  const offNow = rules.off.filter((o) => o.to >= w.date);
  const names = new Map(d.members.map((m) => [m.id, m.name]));
  const today = (d.practiceCheckIns ?? []).filter((c) => c.on === w.date).sort((a, b) => a.at.localeCompare(b.at));
  const mine = (d.practiceCheckIns ?? []).filter((c) => c.memberId === d.me?.memberId).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Practice</h1>
        <p className="mt-2 text-ink-soft">
          Regular practice: <b>{rules.days.map((i) => DAY_NAMES[i]).join(", ") || "no days set"}</b>, {rules.start}–{rules.end}.
          Check in when you arrive. A check-in counts as activity, so it keeps your SHC from decaying.
        </p>
      </div>
      {!ready && d.mode === "live" && <Notice tone="warn">Practice check-in switches on once SQL 34 has been run.</Notice>}

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Today</h2>
        {w.open ? (
          checkedIn ? <p className="mt-2 text-ok font-medium">You&apos;re checked in for today. Enjoy practice!</p>
            : d.me?.memberId ? <div className="mt-3"><CheckInButton dojo={dojo} big /></div>
              : <p className="mt-2 text-sm text-ink-soft"><Link className="underline" href={`/login?next=/d/${dojo}/practice`}>Sign in</Link> to check in.</p>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">
            {w.reason === "off" ? `No practice today${w.off?.reason ? `: ${w.off.reason}` : ""}.`
              : w.reason === "before" ? `Check-in opens at ${w.start} today.`
                : w.reason === "after" ? "Today's practice is over."
                  : "No practice today."}
            {next && next !== w.date ? ` Next practice: ${dayLabel(next)}, ${rules.start}.` : ""}
          </p>
        )}
        {d.me?.memberId && <p className="mt-3 text-xs text-ink-soft">You have checked in {mine} {mine === 1 ? "time" : "times"} so far.</p>}
      </section>

      {cancelled.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Cancelled practices</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {cancelled.map((c) => <li key={c.date}><b>{dayLabel(c.date)}</b>{c.reason ? ` · ${c.reason}` : ""}</li>)}
          </ul>
        </section>
      )}

      {manage && (
        <>
          <section className="card space-y-3 p-4">
            <h2 className="h-display text-xl font-semibold">Who checked in today</h2>
            {today.length ? (
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {today.map((c) => <li key={c.memberId}>{names.get(c.memberId) ?? "Member"} <span className="text-ink-soft">· {new Date(c.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })}</span></li>)}
              </ol>
            ) : <p className="text-sm text-ink-soft">Nobody yet.</p>}
          </section>
          <section className="card space-y-3 p-4">
            <h2 className="h-display text-xl font-semibold">Practice schedule</h2>
            <p className="text-xs text-ink-soft">EMB, BoT, admins and the owner can change this. Quick check-in opens on these days between these times (Vietnam time).</p>
            <ScheduleForm dojo={dojo} days={rules.days} start={rules.start} end={rules.end} />
          </section>
          <section className="card space-y-3 p-4">
            <h2 className="h-display text-xl font-semibold">Off schedule</h2>
            <p className="text-xs text-ink-soft">Turn practice off for a day or a stretch of days (holidays, exams, venue closed). Check-in stays closed on those days.</p>
            <OffDaysForm dojo={dojo} today={w.date} />
            {offNow.length > 0 && (
              <ul className="divide-y divide-line text-sm">
                {offNow.map((o) => (
                  <li key={`${o.from}|${o.to}`} className="flex items-center justify-between gap-3 py-2">
                    <span><b>{range(o.from, o.to)}</b>{o.reason ? ` · ${o.reason}` : ""}</span>
                    <RemoveOff dojo={dojo} from={o.from} to={o.to} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
