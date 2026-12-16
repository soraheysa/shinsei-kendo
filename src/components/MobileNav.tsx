"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { NavItem } from "@/components/NavLink";

export type MobileEntry = NavItem | { label: string; items: NavItem[] };
type Tab = NavItem & { icon: keyof typeof ICONS };

const ICONS = {
  home: <path d="M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5" />,
  ladder: <path d="M4 20h4v-7H4zM10 20h4V4h-4zM16 20h4v-11h-4z" />,
  swords: <path d="M4 4l9 9M4 4v3M4 4h3M20 4l-9 9M20 4v3M20 4h-3M8 15l-3 3 1 1 3-3M16 15l3 3-1 1-3-3M7 13l4 4M17 13l-4 4" />,
  scroll: <path d="M7 4h11a2 2 0 0 1 2 2v1h-4M7 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7M7 4a2 2 0 0 1 2 2v0M9 10h6M9 14h6" />,
  // Koban (Sò, 2026-12-04): the oval gold coin of SHC, with its hammered strokes.
  wallet: <><rect x="7" y="2" width="10" height="20" rx="5" /><path d="M9.5 6.5h5v3h-5zM8.5 13h7M8.5 15.5h7" strokeWidth="1.2" /></>,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />,
  join: <path d="M12 5v14M5 12h14" />,
};

function isCurrent(path: string, i: NavItem) {
  return i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
}

function Badge({ n }: { n?: number }) {
  return n ? <span className="rounded-full bg-shu px-1.5 text-[11px] font-semibold leading-[18px] text-white" aria-label={`${n} waiting`}>{n}</span> : null;
}

/** Phone-only bottom tab bar for the pages members open most. Sits above the iPhone home indicator. */
export function BottomTabs({ tabs }: { tabs: Tab[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Quick navigation" className="brand-band fixed inset-x-0 bottom-0 z-30 border-t border-white/10 pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((t) => {
          const on = isCurrent(path, t);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium active:bg-white/10 ${on ? "text-band-ink" : "text-band-ink-soft"}`}>
                <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={on ? "text-brand-amber" : ""}>
                  {t.icon === "wallet" && on && <rect x="7" y="2" width="10" height="20" rx="5" fill="#FFC72C" stroke="none" />}
                  {ICONS[t.icon]}
                </svg>
                <span className="max-w-full truncate">{t.label}</span>
                {t.badge ? <span className="absolute right-[calc(50%-22px)] top-1.5"><Badge n={t.badge} /></span> : null}
                {on && <span aria-hidden className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-gradient-to-r from-brand-amber to-brand" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phone-only menu button and full-height sheet listing every page, plus the account controls. */
export function MobileMenu({ entries, email, demo, signOut, signInHref, joinHref }: {
  entries: MobileEntry[]; email?: string | null; demo?: boolean;
  signOut?: () => Promise<void>; signInHref: string; joinHref: string;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, [open]);
  const total = entries.reduce((n, e) => n + ("items" in e ? e.items.reduce((m, i) => m + (i.badge ?? 0), 0) : e.badge ?? 0), 0);
  const link = (i: NavItem) => (
    <Link key={i.href} href={i.href} aria-current={isCurrent(path, i) ? "page" : undefined}
      className={`flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 text-base active:bg-white/15 ${isCurrent(path, i) ? "bg-white/10 text-band-ink" : "text-band-ink-soft"}`}>
      {i.label}<Badge n={i.badge} />
    </Link>
  );
  return (
    <div className="md:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}
        className="relative -mr-2 inline-flex h-11 w-11 items-center justify-center rounded-xl text-band-ink active:bg-white/15">
        <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        {total ? <span className="absolute right-0.5 top-0.5"><Badge n={total} /></span> : null}
      </button>
      {open && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/55" onClick={() => setOpen(false)} />
          <div className="brand-band absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] flex-col overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] shadow-2xl">
            <div className="flex items-center justify-between px-4 py-2">
              <span className="text-sm font-semibold text-band-ink-soft">Menu</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-xl text-band-ink active:bg-white/15">
                <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <nav className="flex flex-col gap-4 px-2">
              {entries.map((e) => "items" in e ? (
                <div key={e.label}>
                  <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-band-ink-soft/70">{e.label}</div>
                  {e.items.map(link)}
                </div>
              ) : <div key={e.href}>{link(e)}</div>)}
            </nav>
            <div className="mt-auto border-t border-white/10 px-4 pt-4">
              {demo ? (
                <span className="text-sm text-band-ink-soft">Viewing demo data</span>
              ) : email && signOut ? (
                <form action={signOut} className="flex flex-col gap-3">
                  <span className="truncate text-sm text-band-ink-soft">{email}</span>
                  <button className="btn justify-center">Sign out</button>
                </form>
              ) : (
                <div className="flex flex-col gap-2">
                  <Link href={signInHref} className="btn btn-primary justify-center">Sign in</Link>
                  <Link href={joinHref} className="btn justify-center">Join Shinsei Challengers</Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
