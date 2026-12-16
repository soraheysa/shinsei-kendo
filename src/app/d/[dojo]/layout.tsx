import Link from "next/link";
import { notFound } from "next/navigation";
import { can, isEmb, isOfficial, isRecorder, loadDojo, seesBoardWallet } from "@/lib/data";
import { Notice } from "@/components/ui";
import { NavGroup, NavLink, type NavItem } from "@/components/NavLink";
import { BottomTabs, MobileMenu } from "@/components/MobileNav";
import { signOut } from "./actions";
import { AchievementDecree } from "@/components/AchievementDecree";
import { decisionFor, refOf } from "@/lib/pendingData";
import { GachaPopup } from "@/components/Gacha";
import { popupDay } from "@/lib/engine/gacha";
import { pulledToday, rulesOf } from "@/lib/gachaData";
import { clubToday } from "@/lib/engine/semester";
import { lookOf } from "@/lib/skinData";
import { themeCss } from "@/lib/engine/skins";
import { myPractice } from "@/lib/practiceData";
import { QuickCheckIn } from "./admin/practice/forms";

export default async function DojoLayout({ children, params }: { children: React.ReactNode; params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const me = d.me;
  const official = isOfficial(me);
  const toConfirm = isEmb(me) ? d.registrations.filter((r) => r.status === "payment_submitted").length : 0;
  // Unread in the Inbox tab: not archived, and not about something already handled.
  const unread = d.notifications.filter((n) => !n.readAt && !n.archivedAt && decisionFor(d, refOf(n.link)).state !== "handled").length;
  const pendingChallenges = me?.memberId ? d.challenges.filter((c) => c.status === "pending" && c.opponent === me.memberId).length : 0;
  const base = `/d/${dojo}`;
  // Gacha launch pop-up (Sò, 2026-12-08): members only, once a club day, for the first days after launch.
  const gacha = rulesOf(d);
  const today = clubToday();
  const gachaDay = me?.memberId && d.mode === "live" ? popupDay(gacha, today) : null;
  // null = SQL 29 not run yet: no pop-up.
  const gachaReady = gachaDay ? (await pulledToday(d, today)) !== null : false;
  // App theme skin (Sò, 2026-12-08): the member's own colours, for them only.
  const theme = me?.memberId ? lookOf(d, me.memberId)?.theme : undefined;
  // Practice quick check-in (Sò 2026-12-16): pops up for members during practice hours until they check in.
  const practice = me?.memberId && d.mode === "live" ? myPractice(d) : null;
  const quickCheckIn = practice && practice.ready && practice.window.open && !practice.checkedIn ? practice.window : null;
  type Entry = { label: string; href: string; badge?: number; exact?: boolean } | { label: string; items: NavItem[] };
  const nav: Entry[] = [
    ...(me?.memberId ? [{ label: "Home", href: base, exact: true }] : []),
    { label: "Shinsei Challengers", items: [
      { label: "Challenges & Bet", href: `${base}/challenges`, badge: pendingChallenges },
      { label: "Ladder", href: me?.memberId ? `${base}/ladder` : base, exact: !me?.memberId },
      // Shiai log moved here from its own nav link (Sò 2026-12-11); still shown only to those who record.
      // Back-filling a past bout stays a button on the Shiai log page.
      ...(isRecorder(me) ? [{ label: "Shiai Log", href: `${base}/shiai`, exact: true }] : []),
      { label: "Achievements", href: `${base}/achievements` },
      { label: "Quests", href: `${base}/quests` },
      { label: "Special Training", href: `${base}/training` },
      { label: "Guild Hall", href: `${base}/guild` },
    ] },
    { label: "SHC Market & Wallet", items: [
      { label: "Market", href: `${base}/shop` },
      { label: "Wallet", href: `${base}/wallet` },
      { label: "Creative Studio", href: `${base}/creative` },
      ...(d.mode === "live" && (["emb", "boa", "bot"] as const).some((b) => seesBoardWallet(d, b)) ? [{ label: "Board Wallets", href: `${base}/boards` }] : []),
    ] },
    // Events tab (Sò 2026-12-15): top-level on desktop, in the phone menu; the tab bar stays as it is.
    { label: "Events", href: `${base}/events` },
    // Grading: its own section for the Board of Training and above (Sò, 2026-12-16).
    ...(d.mode === "live" && can(me, "grade") ? [{ label: "Grading", href: `${base}/grading` }] : []),
    { label: "More", items: [
      { label: "Kendo Game", href: `${base}/game` },
      { label: "Research", href: `${base}/research` },
      { label: "Terms & Charter", href: `${base}/terms` },
    ] },
    me?.memberId ? { label: "My Profile", href: `${base}/me` } : { label: "Join", href: `${base}/join` },
    ...(me && d.mode === "live" ? [{ label: "Inbox", href: `${base}/inbox`, badge: unread }] : []),
    ...(official ? [{ label: "Admin Panel", href: `${base}/admin`, badge: toConfirm }] : []),
  ];
  // Live Recorder is its own button in the header (Sò 2026-12-11), for recorders only, as before.
  const recorder = isRecorder(me) ? (
    <Link href={`${base}/shiai/live`} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-shu px-2.5 py-1.5 text-xs font-semibold md:px-3 md:text-sm text-white shadow-sm hover:brightness-110 active:translate-y-px">
      <span aria-hidden className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-white" /></span>
      Live Recorder
    </Link>
  ) : null;
  // Phones get a bottom tab bar for the pages opened most, and a menu sheet for everything else.
  const tabs = [
    me?.memberId ? { label: "Home", href: base, exact: true, icon: "home" as const } : { label: "Ladder", href: base, exact: true, icon: "ladder" as const },
    { label: "Challenges", href: `${base}/challenges`, badge: pendingChallenges, icon: "swords" as const },
    { label: "Quests", href: `${base}/quests`, icon: "scroll" as const },
    { label: "Wallet", href: `${base}/wallet`, icon: "wallet" as const },
    me?.memberId ? { label: "Profile", href: `${base}/me`, icon: "user" as const } : { label: "Join", href: `${base}/join`, icon: "join" as const },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      {theme && <style>{themeCss(theme)}</style>}
      {me?.memberId && d.mode === "live" && <AchievementDecree dojo={dojo} />}
      {gachaDay && gachaReady && <GachaPopup dojo={dojo} today={today} cost={gacha.cost} currency={d.dojo.currency} />}
      {quickCheckIn && <QuickCheckIn dojo={dojo} date={quickCheckIn.date} end={quickCheckIn.end} />}
      <header className="brand-band sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-[max(1rem,env(safe-area-inset-left))] py-2 md:py-3">
          <Link href={`/d/${dojo}`} className="shrink-0" aria-label={`${d.dojo.name} home`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-horizontal.svg" alt="RMIT Shinsei Kendo Club" className="h-9 w-auto md:h-11" />
          </Link>
          <div className="ml-auto flex items-center gap-2 md:hidden">
            {d.mode === "demo" && <span className="rounded-full border border-white/20 px-2.5 py-1 text-xs text-band-ink-soft">Demo</span>}
            {recorder}
            {d.mode !== "demo" && !me && <Link href={`/login?next=/d/${dojo}`} className="btn btn-primary">Sign in</Link>}
            <MobileMenu entries={nav} email={me?.email} demo={d.mode === "demo"} signOut={me ? signOut : undefined}
              signInHref={`/login?next=/d/${dojo}`} joinHref={`/login?mode=join&next=/d/${dojo}/join`} />
          </div>
          <nav className="hidden flex-wrap items-center gap-1 text-sm md:flex">
            {nav.map((e) => "items" in e ? <NavGroup key={e.label} label={e.label} items={e.items} /> : (
              <NavLink key={e.href} href={e.href} exact={e.exact}>
                {e.label}
                {e.badge ? <span className="ml-1 rounded-full bg-shu px-1.5 text-[11px] font-semibold text-white" aria-label={`${e.badge} waiting`}>{e.badge}</span> : null}
              </NavLink>
            ))}
            {recorder && <span className="ml-2">{recorder}</span>}
          </nav>
          <div className="ml-auto hidden text-sm md:block">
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-[max(1rem,env(safe-area-inset-left))] py-6 md:py-8">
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
      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 pb-6 pt-4 text-xs text-ink-soft md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/stamp.svg" alt="" aria-hidden className="h-9 w-9" />
          <span>RMIT Shinsei Kendo Club · 新生</span>
        </div>
        <span className="flex flex-col gap-1 md:items-end md:text-right">
          <Link href={`${base}/terms`} className="underline-offset-2 hover:underline">Terms &amp; Club Charter</Link>
          <span>© 2026 by Sò | Luân Lê - All right reserved.</span>
        </span>
      </footer>
      {/* Room for the phone tab bar so it never covers the footer or the last button on a page. */}
      <div aria-hidden className="h-[calc(3.5rem+env(safe-area-inset-bottom))] md:hidden" />
      <BottomTabs tabs={tabs} />
    </div>
  );
}
