import Link from "next/link";
import { notFound } from "next/navigation";
import { isEmb, isOfficial, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { NavLink } from "@/components/NavLink";
import { signOut } from "./actions";

export default async function DojoLayout({ children, params }: { children: React.ReactNode; params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const me = d.me;
  const official = isOfficial(me);
  const toConfirm = isEmb(me) ? d.registrations.filter((r) => r.status === "payment_submitted").length : 0;
  const unread = d.notifications.filter((n) => !n.readAt).length;
  const nav: [string, string, number?][] = [
    ["Ladder", `/d/${dojo}`],
    ["Achievements", `/d/${dojo}/achievements`],
    ["Shiai", `/d/${dojo}/shiai`],
    ["Challenges & bets", `/d/${dojo}/challenges`, me?.memberId ? d.challenges.filter((c) => c.status === "pending" && c.opponent === me.memberId).length : 0],
    ["Wallet", `/d/${dojo}/wallet`],
    ["Market", `/d/${dojo}/shop`],
    ["Research", `/d/${dojo}/research`],
    ["Kendo Game", `/d/${dojo}/game`],
    ...(!me?.memberId ? [["Join", `/d/${dojo}/join`] as [string, string]] : [["My profile", `/d/${dojo}/me`] as [string, string]]),
    ...(official ? [["Admin", `/d/${dojo}/admin`, toConfirm] as [string, string, number]] : []),
    ...(me && d.mode === "live" ? [["Inbox", `/d/${dojo}/inbox`, unread] as [string, string, number]] : []),
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="brand-band sticky top-0 z-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href={`/d/${dojo}`} className="shrink-0" aria-label={`${d.dojo.name} home`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-horizontal.svg" alt="RMIT Shinsei Kendo Club" className="h-10 w-auto sm:h-11" />
          </Link>
          <nav className="flex flex-wrap gap-1 text-sm">
            {nav.map(([label, href, badge]) => (
              <NavLink key={href} href={href} exact={href === `/d/${dojo}`}>
                {label}
                {badge ? <span className="ml-1 rounded-full bg-shu px-1.5 text-[11px] font-semibold text-white" aria-label={`${badge} waiting`}>{badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto text-sm">
            {d.mode === "demo" ? (
              <span className="rounded-full border border-white/20 px-2.5 py-1 text-xs text-band-ink-soft">Demo data</span>
            ) : me ? (
              <form action={signOut} className="flex items-center gap-2">
                <span className="text-band-ink-soft">{me.email}</span>
                <button className="btn py-1 text-xs">Sign out</button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <Link href={`/login?mode=join&next=/d/${dojo}/join`} className="btn py-1.5">Join Shinsei Challengers</Link>
                <Link href={`/login?next=/d/${dojo}`} className="btn btn-primary py-1.5">Sign in</Link>
              </div>
            )}
          </div>
        </div>
        <div className="brand-rule" />
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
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
      <footer className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 pb-6 pt-4 text-xs text-ink-soft">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/stamp.svg" alt="" aria-hidden className="h-9 w-9" />
        <span>RMIT Shinsei Kendo Club · 新生</span>
      </footer>
    </div>
  );
}
