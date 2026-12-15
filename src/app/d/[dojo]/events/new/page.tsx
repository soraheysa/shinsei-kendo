import Link from "next/link";
import { notFound } from "next/navigation";
import { isListed, loadDojo } from "@/lib/data";
import { HOST_BOARDS, hostableBoards, canCreateType, canRecordResults, eligibleExaminers, isPublisher, rulesOf } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { EventForm } from "../forms";

export const dynamic = "force-dynamic";

export default async function NewEvent({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ type?: string }> }) {
  const { dojo } = await params;
  const { type } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (d.mode !== "live" || !d.me?.memberId) return <Notice>Sign in as a club member to create an event.</Notice>;
  const types = rulesOf(d).types.filter((t) => t.active !== false && canCreateType(d, t.key));
  const people = d.members.filter(isListed).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/d/${dojo}/events`} className="text-sm underline">← Events</Link>
      <h1 className="h-display text-4xl font-semibold">New event</h1>
      <p className="text-sm text-ink-soft">
        {isPublisher(d) ? "You publish straight away (examinations need the Head of BoT)." : "A Head or Deputy Head approves it before the club sees it (examinations: the Head of BoT)."}
        {" "}Save first, then add the activities on the event page.
      </p>
      <EventForm dojo={dojo} types={types} people={people} canPickHost={isPublisher(d)} boards={HOST_BOARDS.filter((b) => hostableBoards(d).includes(b.key))}
        examiners={canRecordResults(d) ? eligibleExaminers(d).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name)) : undefined} me={d.me.memberId} defaultType={type} />
    </div>
  );
}
