import { loadDojo } from "@/lib/data";
import { activitySpan, activityKindOf, eventSpan, icsFile } from "@/lib/engine/events";
import { loadEvents } from "@/lib/eventsData";

/** Calendar file for an event: one entry per timed activity, or the whole event if none are timed. */
export async function GET(req: Request, { params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  if (!d) return new Response("Not found", { status: 404 });
  const data = await loadEvents(d, { id });
  const e = data.events[0];
  if (!e || !e.startsOn) return new Response("Not found", { status: 404 });
  const url = new URL(`/d/${dojo}/events/${id}`, req.url).toString();
  const acts = data.activities.filter((a) => a.eventId === id);
  const timed = acts.map((a) => ({ a, span: activitySpan(e.startsOn, a) })).filter((x) => x.span);
  const items = timed.length
    ? timed.map(({ a, span }) => ({ uid: `${a.id}@shinsei-events`, title: `${activityKindOf(data.rules, a.kind).emoji} ${a.title} · ${e.title}`, start: span!.start, end: span!.end,
        location: [a.place, a.address].filter(Boolean).join(", ") || undefined, details: a.note ?? undefined, url }))
    : [{ uid: `${e.id}@shinsei-events`, title: e.title, ...eventSpan(e.startsOn, e.endsOn, [])!, details: e.description ?? undefined, url }];
  return new Response(icsFile(items), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="event-${id.slice(0, 8)}.ics"`, "Cache-Control": "no-store" },
  });
}
