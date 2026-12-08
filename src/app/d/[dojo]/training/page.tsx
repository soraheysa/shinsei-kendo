import { notFound } from "next/navigation";
import { can, isListed, loadDojo } from "@/lib/data";
import { clubToday } from "@/lib/engine/semester";
import { SLOT_HOURS, at, checkInWindow, fineFor, hourLabel, outcomeOf, planningDays, reviewOpen, streakBefore, tally, timeLabel, topCells } from "@/lib/engine/training";
import { earlierOutcomes, loadTraining, type TrainingSession } from "@/lib/trainingData";
import { Notice, Stat } from "@/components/ui";
import { cancelSession, setAttending } from "./actions";
import { CheckInButton, ReviewForm, ScheduleForm, VoteGrid, type ReviewLine } from "./forms";

export const dynamic = "force-dynamic";

const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clockOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;

export default async function Training({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const today = clubToday();
  const t = await loadTraining(d, today);
  const r = t.rules;
  const me = d.me;
  const myId = me?.memberId ?? null;
  const isBogu = Boolean(me?.bogu && myId);
  const botPlus = can(me, "grade");
  const now = new Date();
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "?";

  const days = planningDays(today, r.planWeeks).map((date) => ({ date, label: dayLabel(date) }));
  const counts = tally(t.votes);
  const best = Math.max(0, ...counts.values());
  const top = topCells(counts, 5);
  const mine = t.votes.filter((v) => v.memberId === myId).map((v) => `${v.slotOn}|${v.hour}`);
  const voters = new Set(t.votes.map((v) => v.memberId)).size;
  const boguCount = d.members.filter((m) => isListed(m) && m.bogu).length;

  const att = (s: TrainingSession) => t.attendance.filter((a) => a.sessionId === s.id);
  const upcoming = t.sessions.filter((s) => s.status === "scheduled" && !reviewOpen(s, now));
  const toReview = t.sessions.filter((s) => s.status === "scheduled" && reviewOpen(s, now));
  const past = t.sessions.filter((s) => s.status !== "scheduled").reverse().slice(0, 12);

  // Attendance board: confirmed sessions reviewed, per member.
  const board = new Map<string, { attended: number; late: number; absent: number; fined: number }>();
  const reviewed = new Set(t.sessions.filter((s) => s.status === "reviewed").map((s) => s.id));
  for (const a of t.attendance.filter((x) => reviewed.has(x.sessionId) && x.outcome)) {
    const row = board.get(a.memberId) ?? { attended: 0, late: 0, absent: 0, fined: 0 };
    if (a.outcome === "on_time" || a.outcome === "late") row.attended++;
    if (a.outcome === "late") row.late++;
    if (a.outcome === "absent") row.absent++;
    row.fined += a.fine;
    board.set(a.memberId, row);
  }
  const boardRows = [...board.entries()].sort((a, b) => b[1].attended - a[1].attended || a[1].absent - b[1].absent);
  const myRow = myId ? board.get(myId) : undefined;
  const myStreak = myId ? streakBefore(t.attendance.filter((a) => a.memberId === myId && a.confirmedAt && a.outcome && reviewed.has(a.sessionId))
    .map((a) => ({ a, s: t.sessions.find((s) => s.id === a.sessionId)! })).sort((x, y) => `${x.s.heldOn} ${x.s.startsAt}`.localeCompare(`${y.s.heldOn} ${y.s.startsAt}`)).map((x) => x.a.outcome!)) : 0;

  const suggestion = top[0] ? { date: top[0].slotOn, start: pad(top[0].hour), end: pad(Math.min(22, top[0].hour + 2)) } : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Special Training</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-soft">
          Weekend sessions for bogu members. Vote for the hours you can make (Saturdays and Sundays, 9 AM to 10 PM), the Board of Training confirms a slot,
          then confirm you&apos;re coming and check in on the day. Check-ins count as activity, so they stop {d.dojo.currency} decay.
          Confirmed members who miss it pay <b>{r.absentFine} {d.dojo.currency}</b>, or <b>{r.lateFine} {d.dojo.currency}</b> for checking in more than {r.lateAfterMin} minutes late,
          ×{r.streakMultiplier} for each miss in a row, after the board reviews the day.
        </p>
      </div>
      {!t.ready && <Notice>{d.mode === "demo" ? "Special training needs the live club database. Sign in on the live site." : "Special training isn't set up in the database yet (SQL 28)."}</Notice>}
      {me && myId && !isBogu && t.ready && <Notice>Special training is for bogu members. You can follow the schedule here.</Notice>}

      {isBogu && t.ready && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Sessions attended" value={myRow?.attended ?? 0} />
          <Stat label="Late" value={myRow?.late ?? 0} />
          <Stat label="Absent" value={myRow?.absent ?? 0} />
          <Stat label="Misses in a row" value={myStreak} hint={myStreak ? `Next fine ×${(r.streakMultiplier ** myStreak).toFixed(2)}` : "On time resets it"} />
        </section>
      )}

      {t.ready && (
        <section className="card space-y-3 p-4">
          <div className="h-display text-xl font-semibold">Upcoming sessions</div>
          {upcoming.length === 0 && <p className="text-sm text-ink-soft">No session confirmed yet. Vote below so the board can pick a slot.</p>}
          {upcoming.map((s) => {
            const rows = att(s);
            const going = rows.filter((a) => a.confirmedAt);
            const mineRow = rows.find((a) => a.memberId === myId);
            const started = now.getTime() >= at(s.heldOn, s.startsAt);
            const win = checkInWindow(s, now, r);
            return (
              <div key={s.id} id={`s-${s.id}`} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="font-semibold">{s.title} · {dayLabel(s.heldOn)}, {timeLabel(s.startsAt)} to {timeLabel(s.endsAt)}</div>
                    <div className="text-xs text-ink-soft">{s.place ? `${s.place} · ` : ""}{going.length} confirmed · {rows.filter((a) => a.checkedInAt).length} checked in{s.note ? ` · ${s.note}` : ""}</div>
                  </div>
                  {botPlus && (
                    <form action={cancelSession}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="session" value={s.id} />
                      <button className="btn text-xs">Cancel session</button></form>
                  )}
                </div>
                {isBogu && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    {mineRow?.checkedInAt ? (
                      <span className={outcomeOf(s, mineRow.checkedInAt, r) === "late" ? "font-medium text-shu" : "font-medium text-ok"}>
                        Checked in at {clockOf(mineRow.checkedInAt)}{outcomeOf(s, mineRow.checkedInAt, r) === "late" ? " (late)" : ""}
                      </span>
                    ) : win === "open" ? (
                      <CheckInButton dojo={dojo} session={s.id} label={mineRow?.confirmedAt ? "Check in" : "Check in (walk-in)"} />
                    ) : win === "closed" ? (
                      <span className="text-ink-soft">Check-in closed.{mineRow?.confirmedAt ? " The board will review attendance after today." : ""}</span>
                    ) : null}
                    {!started && !mineRow?.checkedInAt && (
                      <form action={setAttending} className="flex items-center gap-2">
                        <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="session" value={s.id} />
                        <input type="hidden" name="going" value={mineRow?.confirmedAt ? "0" : "1"} />
                        {mineRow?.confirmedAt
                          ? <><span className="font-medium text-ok">You&apos;re confirmed.</span><button className="btn text-xs">I can&apos;t make it</button></>
                          : <button className="btn btn-primary">I&apos;ll attend</button>}
                      </form>
                    )}
                    {win === "early" && <span className="text-xs text-ink-soft">Check-in opens {r.checkInOpensMin} minutes before the start.</span>}
                  </div>
                )}
                {going.length > 0 && (
                  <div className="mt-2 text-xs text-ink-soft">Going: {going.map((a) => `${name(a.memberId)}${a.checkedInAt ? " ✓" : ""}`).join(", ")}</div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {botPlus && toReview.length > 0 && (
        <section className="card space-y-4 p-4">
          <div className="h-display text-xl font-semibold">Review attendance</div>
          {toReview.map((s) => {
            const lines: ReviewLine[] = att(s).filter((a) => a.confirmedAt || a.checkedInAt).map((a) => {
              const outcome = outcomeOf(s, a.checkedInAt, r);
              const prior = a.confirmedAt ? streakBefore(earlierOutcomes(t, a.memberId, s)) : 0;
              return { memberId: a.memberId, name: name(a.memberId), outcome, checkedIn: a.checkedInAt ? clockOf(a.checkedInAt) : null, walkIn: !a.confirmedAt, prior, fine: a.confirmedAt ? fineFor(outcome, prior, r) : 0 };
            });
            return (
              <div key={s.id} className="rounded-lg border border-line p-3">
                <div className="mb-2 font-semibold">{s.title} · {dayLabel(s.heldOn)}, {timeLabel(s.startsAt)} to {timeLabel(s.endsAt)}</div>
                <ReviewForm dojo={dojo} session={s.id} lines={lines} currency={d.dojo.currency} />
              </div>
            );
          })}
        </section>
      )}

      {t.ready && (
        <section className="card space-y-3 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="h-display text-xl font-semibold">Plan the next sessions</div>
            <div className="text-xs text-ink-soft">{voters} of {boguCount} bogu members voted</div>
          </div>
          <VoteGrid dojo={dojo} days={days} hours={SLOT_HOURS.map((h) => ({ h, label: hourLabel(h) }))}
            counts={Object.fromEntries(counts)} mine={mine} canVote={isBogu} best={best} />
          {top.length > 0 && (
            <p className="text-xs text-ink-soft">Most votes: {top.map((c) => `${dayLabel(c.slotOn)} ${hourLabel(c.hour)} (${c.votes})`).join(" · ")}</p>
          )}
          {botPlus && (
            <div className="border-t border-line pt-3">
              <div className="mb-2 font-semibold">Confirm a time slot <span className="text-xs font-normal text-ink-soft">(BoT and above)</span></div>
              <ScheduleForm dojo={dojo} days={days.filter((x) => x.date >= today)} suggestion={suggestion} />
            </div>
          )}
        </section>
      )}

      {t.ready && boardRows.length > 0 && (
        <section className="card p-4">
          <div className="h-display text-xl font-semibold">Attendance</div>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="text-xs text-ink-soft"><tr><th className="py-1">Member</th><th className="text-right">Attended</th><th className="text-right">Late</th><th className="text-right">Absent</th><th className="text-right">Fined</th></tr></thead>
            <tbody className="divide-y divide-line">
              {boardRows.map(([id, x]) => (
                <tr key={id}><td className="py-1.5">{name(id)}</td><td className="num text-right">{x.attended}</td><td className="num text-right">{x.late}</td><td className="num text-right">{x.absent}</td><td className="num text-right">{x.fined}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {t.ready && past.length > 0 && (
        <section className="card p-4">
          <div className="h-display text-xl font-semibold">Past sessions</div>
          <ul className="mt-2 divide-y divide-line text-sm">
            {past.map((s) => {
              const rows = att(s);
              return (
                <li key={s.id} className="py-2">
                  <div className="font-medium">{s.title} · {dayLabel(s.heldOn)}, {timeLabel(s.startsAt)} to {timeLabel(s.endsAt)} <span className="text-xs text-ink-soft">{s.status === "cancelled" ? "Cancelled" : "Reviewed"}</span></div>
                  {s.status === "reviewed" && (
                    <div className="text-xs text-ink-soft">
                      {rows.filter((a) => a.outcome === "on_time" || a.outcome === "late").length} attended · {rows.filter((a) => a.outcome === "late").length} late · {rows.filter((a) => a.outcome === "absent").length} absent · {rows.filter((a) => a.outcome === "excused").length} excused · fines {rows.reduce((n, a) => n + a.fine, 0)} {d.dojo.currency}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
