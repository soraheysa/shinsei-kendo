import { notFound } from "next/navigation";
import Link from "next/link";
import { loadDojo } from "@/lib/data";
import { isExamApprover, isPublisher, rulesOf } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { GradingEditor, TypesEditor } from "../../events/forms";

/** Event types and activity types (Sò, 2026-12-15): kept in dojos.rules.events, no SQL needed to change them. */
export default async function EventTypesAdmin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isPublisher(d)) return <Notice tone="warn">The owner, admins, Heads and Deputy Heads edit event types.</Notice>;
  const r = rulesOf(d);
  return (
    <div className="space-y-4">
      <div>
        <Link className="text-sm underline text-ink-soft" href={`/d/${dojo}/admin`}>← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Event types</h1>
        <p className="max-w-3xl text-ink-soft">
          Rename, add or hide event types, and choose whether checking in stops {d.dojo.currency} decay or counts toward the Event-goer achievement
          (hosts can still switch these per event). Below, the activity types hosts pick from (food, drink, karaoke…).
        </p>
      </div>
      {d.mode !== "live" ? <Notice>Sign in on the live site to edit.</Notice> : <section className="card p-4"><TypesEditor dojo={dojo} types={r.types} kinds={r.activityKinds} /></section>}
      {d.mode === "live" && isExamApprover(d) && (
        <section className="card space-y-2 p-4" id="grading">
          <h2 className="h-display text-2xl font-semibold">Exam grading sheets</h2>
          <GradingEditor dojo={dojo} grading={r.grading} />
        </section>
      )}
    </div>
  );
}
