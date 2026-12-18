import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { eventBudget, eventHeads, eventSpan, vnd } from "@/lib/engine/events";
import { hostBoardLabel, loadEvents, typeDefOf, type ClubEvent } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { dateRange } from "./util";
import { ShareEvent } from "./share";

export const dynamic = "force-dynamic";


export default async function Events({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d);
  const name = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? "—";
  const myId = d.me?.memberId ?? null;
  const now = Date.now();
  const endOf = (e: ClubEvent) => eventSpan(e.startsOn, e.endsOn, data.activities.filter((a) => a.eventId === e.id))?.end ?? Infinity;
  const open = data.events.filter((e) => e.status === "published" && endOf(e) >= now);
  const pending = data.events.filter((e) => e.status === "pending");
  const past = data.events.filter((e) => e.status === "cancelled" || e.status === "rejected" || (e.status === "published" && endOf(e) < now)).reverse().slice(0, 20);

  const Card = ({ e }: { e: ClubEvent }) => {
    const def = typeDefOf(d, e);
    const acts = data.activities.filter((a) => a.eventId === e.id);
    const rs = data.rsvps.filter((r) => r.eventId === e.id);
    const budget = eventBudget(acts, rs, e.expectedPax);
    const mine = rs.find((r) => r.memberId === myId);
    return (
      <div className="relative">
      <Link href={`/d/${dojo}/events/${e.id}`} className="card block h-full overflow-hidden transition hover:border-[var(--brand)]">
        {e.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.coverUrl} alt="" className="h-28 w-full object-cover" />
        )}
        <div className="space-y-1 p-4">
          <div className={`flex flex-wrap items-center gap-2 text-xs text-ink-soft ${e.coverUrl ? "" : "pr-20"}`}>
            <span className="rounded-full border border-line px-2 py-0.5">{def.emoji} {def.label}</span>
            {e.status === "pending" && <span className="rounded-full bg-[color-mix(in_srgb,var(--brand-amber)_25%,transparent)] px-2 py-0.5 font-medium text-ink">Waiting for approval</span>}
            {e.status === "cancelled" && <span className="font-medium text-shu">Cancelled</span>}
            {e.status === "rejected" && <span className="font-medium text-shu">Not approved</span>}
            {e.visibility !== "club" && <span>{e.visibility === "invite" ? "🔒 Invite only" : "🔒 Board only"}</span>}
            {e.mandatory && <span className="font-medium text-shu">Mandatory</span>}
          </div>
          <div className="h-display text-xl font-semibold">{e.title}</div>
          <div className="text-sm">{dateRange(e)} · Host {hostBoardLabel(e.details.hostBoard) ?? name(e.hostMember)}</div>
          <div className="flex flex-wrap gap-x-4 text-xs text-ink-soft">
            <span>{acts.length} activit{acts.length === 1 ? "y" : "ies"}</span>
            {budget.perPax > 0 && <span>≈ {vnd(budget.perPax)} / pax</span>}
            <span>{eventHeads(rs)} going{e.capacity ? ` of ${e.capacity}` : ""}</span>
            {mine && <span className="font-medium text-ink">You: {mine.status === "going" ? "going" : mine.status === "waitlist" ? "waitlist" : mine.status === "maybe" ? "maybe" : "can't go"}</span>}
          </div>
        </div>
      </Link>
      {e.status === "published" && endOf(e) >= now && (
        <div className="absolute right-2 top-2 rounded-md bg-[var(--paper)]">
          <ShareEvent compact path={`/d/${dojo}/events/${e.id}`} title={`${def.emoji} ${e.title}`}
            lines={[`🗓 ${dateRange(e)}`, budget.perPax ? `💰 ≈ ${vnd(budget.perPax)} / pax` : "", "RSVP on Shinsei Challengers:"]} />
        </div>
      )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-4xl font-semibold">Events</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-soft">
            Club outings, trips, camps, exams, taikai and meetings. Join the whole event or just the parts you like; the budget per person adds up from each activity.
            Anyone can propose an event; a Head or Deputy Head approves it before the club sees it.
          </p>
        </div>
        {data.ready && d.me?.memberId && <Link href={`/d/${dojo}/events/new`} className="btn btn-primary">+ New event</Link>}
      </div>
      {deleted && <Notice>Event deleted.</Notice>}
      {!data.ready && <Notice>{d.mode === "demo" || !d.me ? "Events need the live club database. Sign in on the live site." : "Events aren't set up in the database yet (SQL 32)."}</Notice>}
      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Waiting for approval</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{pending.map((e) => <Card key={e.id} e={e} />)}</div>
        </section>
      )}
      {data.ready && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Coming up</h2>
          {open.length === 0 ? <p className="text-sm text-ink-soft">Nothing planned yet. Start one!</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{open.map((e) => <Card key={e.id} e={e} />)}</div>}
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Past</h2>
          <div className="grid gap-3 opacity-80 sm:grid-cols-2 lg:grid-cols-3">{past.map((e) => <Card key={e.id} e={e} />)}</div>
        </section>
      )}
    </div>
  );
}
