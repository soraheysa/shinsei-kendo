import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { examTargetLabel } from "@/lib/engine/events";
import { sheetFor } from "@/lib/engine/grading";
import { clubToday } from "@/lib/engine/semester";
import { canRecordResults, isExaminer, kindOf, loadEvents, loadScores } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { dateRange } from "../../events/util";

/**
 * Grading (Sò, 2026-12-16; in the Admin Panel since 2026-12-17), for the Board of Training and above. Lists every Examination event with its
 * grading sheet (score matrix + final kyu) and a link back to the event. Panel examiners who hold no BoT seat see only
 * the exams they sit on, so they can still score.
 */
export default async function GradingPage({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d);
  if (!data.ready) return <Notice>Sign in on the live site to open Grading.</Notice>;
  const bot = canRecordResults(d);
  const exams = data.events.filter((e) => kindOf(d, e) === "exam" && e.status !== "rejected" && (bot || isExaminer(d, e)));
  if (!bot && !exams.length) return <Notice tone="warn">Grading is for the Board of Training (and examiners on an exam&apos;s panel).</Notice>;
  const today = clubToday();
  const name = (mid: string) => d.members.find((m) => m.id === mid)?.name ?? "—";
  const scores = await Promise.all(exams.map((e) => loadScores(d, e.id)));
  const rows = exams.map((e, i) => {
    const regs = data.rsvps.filter((r) => r.eventId === e.id && r.status === "going" && r.examTarget);
    const sheeted = regs.filter((r) => sheetFor(r.examTarget));
    const scored = sheeted.filter((r) => (scores[i][r.memberId] ?? []).length).length;
    const done = e.resultsStatus === "approved" || e.status === "cancelled" || (!!e.endsOn ? e.endsOn < today : !!e.startsOn && e.startsOn < today);
    const state = e.status === "cancelled" ? "Cancelled" : e.status === "pending" ? "Awaiting approval"
      : e.resultsStatus === "approved" ? "Results approved" : e.resultsStatus === "pending" ? "Results with Head of BoT"
      : !e.startsOn || e.startsOn > today ? "Upcoming" : "Grading open";
    return { e, regs, sheeted, scored, done, state };
  });
  const open = rows.filter((r) => !r.done), past = rows.filter((r) => r.done).reverse();
  const Card = ({ r }: { r: (typeof rows)[number] }) => (
    <li className="card space-y-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link href={`/d/${dojo}/admin/grading/${r.e.id}`} className="h-display text-xl font-semibold hover:underline">{r.e.title}</Link>
        <span className="rounded-full border border-line px-2 py-0.5 text-xs">{r.state}</span>
      </div>
      <p className="text-sm text-ink-soft">
        {dateRange(r.e)} · {r.regs.length} examinee{r.regs.length === 1 ? "" : "s"}
        {r.regs.length > 0 && ` (${[...new Set(r.regs.map((x) => examTargetLabel(x.examTarget!)))].join(", ")})`}
        {r.sheeted.length > 0 && ` · ${r.scored}/${r.sheeted.length} scored`}
        {` · Panel: ${(r.e.details.examinerIds ?? []).map(name).join(", ") || "not picked yet"}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href={`/d/${dojo}/admin/grading/${r.e.id}`} className="btn btn-primary text-xs">📝 Grading sheet</Link>
        <Link href={`/d/${dojo}/events/${r.e.id}`} className="btn text-xs">Exam event →</Link>
      </div>
    </li>
  );
  return (
    <div className="space-y-5">
      <div>
        {bot && <Link className="text-sm underline text-ink-soft" href={`/d/${dojo}/admin`}>← Admin Panel</Link>}
        <h1 className="h-display text-4xl font-semibold">Grading</h1>
        <p className="max-w-3xl text-sm text-ink-soft">
          Score matrices and final kyu for every Examination event. Panel examiners score; the Board of Training confirms the final kyu;
          the Head of BoT approves. Create an exam from <Link className="underline" href={`/d/${dojo}/events/new`}>Events</Link> with the Examination type.
        </p>
      </div>
      {!bot && <Notice>You see the exams you examine on. The full section is for the Board of Training.</Notice>}
      <section className="space-y-2">
        <h2 className="h-display text-xl font-semibold">Upcoming and open</h2>
        {open.length ? <ul className="space-y-3">{open.map((r) => <Card key={r.e.id} r={r} />)}</ul> : <p className="text-sm text-ink-soft">No exams coming up.</p>}
      </section>
      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="h-display text-xl font-semibold">Past</h2>
          <ul className="space-y-3">{past.map((r) => <Card key={r.e.id} r={r} />)}</ul>
        </section>
      )}
    </div>
  );
}
