import Link from "next/link";
import { notFound } from "next/navigation";
import { isEmb, isOfficial, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { signOut } from "./actions";

export default async function DojoLayout({ children, params }: { children: React.ReactNode; params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const me = d.me;
  const official = isOfficial(me?.role);
  const toConfirm = isEmb(me?.role) ? d.registrations.filter((r) => r.status === "payment_submitted").length : 0;
  const unread = d.notifications.filter((n) => !n.readAt).length;
  const nav: [string, string, number?][] = [
    ["Ladder", `/d/${dojo}`],
    ["Shiai", `/d/${dojo}/shiai`],
    ["Wallet", `/d/${dojo}/wallet`],
    ["Market", `/d/${dojo}/shop`],
    ["Research", `/d/${dojo}/research`],
    ...(!me?.memberId ? [["Join", `/d/${dojo}/join`] as [string, string]] : [["My profile", `/d/${dojo}/me`] as [string, string]]),
    ...(official ? [["Admin", `/d/${dojo}/admin`, toConfirm] as [string, string, number]] : []),
    ...(me && d.mode === "live" ? [["Inbox", `/d/${dojo}/inbox`, unread] as [string, string, number]] : []),
  ];
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-[color-mix(in_srgb,var(--washi)_88%,transparent)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href={`/d/${dojo}`} className="h-display text-lg font-semibold">
            <span className="text-shu">新生</span> {d.dojo.name.replace("RMIT ", "")}
          </Link>
          <nav className="flex flex-wrap gap-1 text-sm">
            {nav.map(([label, href, badge]) => (
              <Link key={href} href={href} className="rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-paper hover:text-ink">
                {label}
                {badge ? <span className="ml-1 rounded-full bg-shu px-1.5 text-[11px] font-semibold text-white" aria-label={`${badge} waiting`}>{badge}</span> : null}
              </Link>
            ))}
          </nav>
          <div className="ml-auto text-sm">
            {d.mode === "demo" ? (
              <span className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft">Demo data</span>
            ) : me ? (
              <form action={signOut} className="flex items-center gap-2">
                <span className="text-ink-soft">{me.email}</span>
                <button className="btn py-1 text-xs">Sign out</button>
              </form>
            ) : (
              <Link href={`/login?next=/d/${dojo}`} className="btn btn-primary py-1.5">Sign in</Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {d.mode === "demo" && (
          <div className="mb-6">
            <Notice>
              You are viewing a read-only preview built from the club&apos;s Google Sheet (142 bouts, Feb–Jun 2026).
              Sign-in, recording and purchases switch on once the database is connected.
            </Notice>
          </div>
        )}
        {d.mode === "live" && me && !me.memberId && (
          <div className="mb-6">
            <Notice tone="warn">Your login ({me.email}) is not a member of this dojo yet. <Link className="underline" href={`/d/${dojo}/join`}>Apply to join</Link>.</Notice>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
