import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { markNotificationsRead } from "../actions";

export default async function Inbox({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!d.me) return <Notice>Sign in to see your notifications.</Notice>;
  const unread = d.notifications.filter((n) => !n.readAt).length;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-end justify-between gap-4">
        <h1 className="h-display text-4xl font-semibold">Inbox</h1>
        {unread > 0 && <form action={markNotificationsRead}><input type="hidden" name="dojo" value={dojo} /><button className="btn text-xs">Mark all read</button></form>}
      </div>
      {d.notifications.length === 0 && <p className="text-ink-soft">Nothing yet.</p>}
      <ul className="space-y-2">
        {d.notifications.map((n) => (
          <li key={n.id} className={`card p-4 ${n.readAt ? "opacity-70" : "border-shu"}`}>
            <div className="flex items-baseline justify-between gap-3">
              <b>{n.title}</b>
              <span className="num text-xs text-ink-soft">{n.createdAt.slice(0, 16).replace("T", " ")}</span>
            </div>
            {n.body && <p className="mt-1 text-sm">{n.body}</p>}
            {n.link && <Link className="mt-1 inline-block text-sm underline" href={n.link}>Open</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}
