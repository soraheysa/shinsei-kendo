import Link from "next/link";
import { PushToggle } from "@/components/PushToggle";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { archiveNotification, markNotificationsRead } from "../actions";
import { decisionFor, refOf } from "@/lib/pendingData";
import { loadEvents } from "@/lib/eventsData";
import { DecideButtons } from "../DecideButtons";

/**
 * Inbox with an Archive (Sò, 2026-12-04). The Inbox tab shows what's still open; archived notifications, and ones
 * whose decision someone already took, sit in the Archive. Acting on a notification archives it.
 */
export default async function Inbox({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { dojo } = await params;
  const { tab } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!d.me) return <Notice>Sign in to see your notifications.</Notice>;
  // Event approvals need the events (service-only tables): load them only when a notification points at one.
  const ev = d.notifications.some((n) => /ref=(event|exam_results):/.test(n.link ?? "")) ? await loadEvents(d, { all: true }) : null;
  const all = d.notifications.map((n) => ({ n, dec: decisionFor(d, refOf(n.link), ev) }));
  const archived = (x: (typeof all)[number]) => !!x.n.archivedAt || x.dec.state === "handled";
  const inbox = all.filter((x) => !archived(x)), archive = all.filter(archived);
  const showArchive = tab === "archive";
  const list = showArchive ? archive : inbox;
  const unread = inbox.filter((x) => !x.n.readAt).length;
  const readOpen = inbox.filter((x) => x.n.readAt).length;
  const hidden = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const tabCls = (on: boolean) => `rounded-lg px-3 py-1.5 ${on ? "bg-ink text-paper" : "text-ink-soft"}`;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="h-display text-4xl font-semibold">Inbox</h1>
        {!showArchive && (
          <div className="flex flex-wrap gap-2">
            {unread > 0 && <form action={markNotificationsRead}>{hidden("dojo", dojo)}<button className="btn text-xs">Mark all read</button></form>}
            {readOpen > 0 && <form action={archiveNotification}>{hidden("dojo", dojo)}{hidden("what", "read")}<button className="btn text-xs">Archive all read ({readOpen})</button></form>}
          </div>
        )}
      </div>
      {d.mode === "live" && d.me?.memberId && <PushToggle dojo={dojo} />}
      <div className="grid w-fit grid-cols-2 gap-1 rounded-xl border border-line p-1 text-sm" role="tablist">
        <Link role="tab" aria-selected={!showArchive} href={`/d/${dojo}/inbox`} className={tabCls(!showArchive)}>Inbox{inbox.length ? ` (${inbox.length})` : ""}</Link>
        <Link role="tab" aria-selected={showArchive} href={`/d/${dojo}/inbox?tab=archive`} className={tabCls(showArchive)}>Archive{archive.length ? ` (${archive.length})` : ""}</Link>
      </div>
      {list.length === 0 && <p className="text-ink-soft">{showArchive ? "Nothing archived yet." : "All clear. Older notifications are in the Archive."}</p>}
      <ul className="space-y-2">
        {list.map(({ n, dec }) => (
          <li key={n.id} className={`card p-4 ${n.readAt || showArchive ? "opacity-80" : "border-shu"}`}>
            <div className="flex items-baseline justify-between gap-3">
              <b>{n.title}</b>
              <span className="num shrink-0 text-xs text-ink-soft">{n.createdAt.slice(0, 16).replace("T", " ")}</span>
            </div>
            {n.body && <p className="mt-1 text-sm">{n.body}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {n.link && <Link className="underline" href={n.link}>Open</Link>}
              {dec.state === "handled" && <span className="text-xs text-ink-soft">Already handled</span>}
              {(!showArchive || n.archivedAt) && (
                <form action={archiveNotification}>{hidden("dojo", dojo)}{hidden("id", String(n.id))}{hidden("what", showArchive ? "restore" : "one")}
                  <button className="text-xs text-ink-soft underline">{showArchive ? "Move back to Inbox" : "Archive"}</button>
                </form>
              )}
            </div>
            {!showArchive && dec.state === "open" && <DecideButtons kind="inbox" fields={{ dojo, note: String(n.id) }} approve={dec.approve} deny={dec.deny} blocked={dec.blocked} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
