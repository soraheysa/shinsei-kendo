"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Header nav link with hover, pressed and current-page states (styles in globals.css `.nav-link`). */
export function NavLink({ href, exact, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const current = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link href={href} className="nav-link" aria-current={current ? "page" : undefined}>
      {children}
    </Link>
  );
}

export type NavItem = { label: string; href: string; badge?: number; exact?: boolean };

/** A header dropdown group. Opens on click, closes on outside click, Escape or navigation. */
export function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const isCurrent = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`));
  const current = items.some(isCurrent);
  const badge = items.reduce((n, i) => n + (i.badge ?? 0), 0);
  return (
    <div ref={ref} className="relative">
      <button type="button" className="nav-link inline-flex items-center gap-1" aria-expanded={open} aria-haspopup="menu" aria-current={current ? "page" : undefined} onClick={() => setOpen(!open)}>
        {label}
        {badge ? <span className="rounded-full bg-shu px-1.5 text-[11px] font-semibold text-white" aria-label={`${badge} waiting`}>{badge}</span> : null}
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className={`transition-transform ${open ? "rotate-180" : ""}`}><path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-1 min-w-48 rounded-xl border border-white/10 bg-band p-1 shadow-lg">
          {items.map((i) => (
            <Link key={i.href} role="menuitem" href={i.href} aria-current={isCurrent(i) ? "page" : undefined}
              className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/10 ${isCurrent(i) ? "text-band-ink" : "text-band-ink-soft"}`}>
              {i.label}
              {i.badge ? <span className="rounded-full bg-shu px-1.5 text-[11px] font-semibold text-white">{i.badge}</span> : null}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
