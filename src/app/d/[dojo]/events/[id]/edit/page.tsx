import Link from "next/link";
import { notFound } from "next/navigation";
import { isListed, loadDojo } from "@/lib/data";
import { HOST_BOARDS, hostableBoards, canCreateType, canRecordResults, eligibleExaminers, canManage, resultsFinal, isPublisher, loadEvents, rulesOf } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { EventForm } from "../../forms";

export const dynamic = "force-dynamic";

export default async function EditEvent({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d, { id });
  const e = data.events[0];
  if (!e) notFound();
  if (!canManage(d, e)) return <Notice>Only the host, co-hosts and approvers edit this event.</Notice>;
  if (resultsFinal(e)) return <Notice>The exam results are approved and final; this exam can&apos;t be edited.</Notice>;
  const types = rulesOf(d).types.filter((t) => (t.active !== false && canCreateType(d, t.key)) || t.key === e.type);
  const people = d.members.filter(isListed).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/d/${dojo}/events/${id}`} className="text-sm underline">← Back to the event</Link>
      <h1 className="h-display text-4xl font-semibold">Edit event</h1>
      <EventForm dojo={dojo} types={types} people={people} canPickHost={isPublisher(d)} boards={HOST_BOARDS.filter((b) => hostableBoards(d).includes(b.key))}
        examiners={canRecordResults(d) ? eligibleExaminers(d).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name)) : undefined} me={d.me!.memberId ?? ""} event={e} />
    </div>
  );
}
