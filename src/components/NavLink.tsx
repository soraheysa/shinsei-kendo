"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
