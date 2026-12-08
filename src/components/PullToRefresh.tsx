"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/**
 * Pull to refresh for the installed home-screen app (Sò, 2026-12-08). Standalone PWAs, iOS above all, have no
 * browser pull-to-refresh, and the app turns off the rubber-band bounce. This adds it back:
 * - only in display-mode standalone (or iOS navigator.standalone); a normal browser tab keeps its own;
 * - only when the page is scrolled to the very top and the finger moves mostly downward;
 * - never from inside a fixed layer (tab bar, menu sheet, gacha pop-up, decree, recorder modal), while any
 *   dialog is open, inside a scrolled box, or inside an element marked data-no-pull;
 * - never on the live recorder (shiai/live), where a stray pull mid-bout must not reload anything.
 * Release past the threshold runs router.refresh(): server data reloads, client state (forms, tabs) stays.
 */
const THRESHOLD = 70; // px of (damped) pull needed to refresh
const MAX = 110; // indicator stops here
const DAMP = 0.5; // finger travel → indicator travel

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** True when a touch starting on `el` should not start a pull. */
export function blocksPull(el: Element | null): boolean {
  if (document.querySelector('[aria-modal="true"]')) return true;
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    if (n.hasAttribute("data-no-pull")) return true;
    const cs = getComputedStyle(n);
    if (cs.position === "fixed") return true;
    if (n.scrollTop > 0 && /(auto|scroll)/.test(cs.overflowY)) return true;
  }
  return false;
}

export function PullToRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);
  const [pull, setPull] = useState(0);
  const [pending, startTransition] = useTransition();
  const [spinning, setSpinning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const active = useRef(false);
  const pullRef = useRef(0);

  const off = !enabled || /\/shiai\/live(\/|$)/.test(pathname ?? "");

  useEffect(() => {
    setEnabled(isStandalone());
    const mq = window.matchMedia?.("(display-mode: standalone)");
    const on = () => setEnabled(isStandalone());
    mq?.addEventListener?.("change", on);
    return () => mq?.removeEventListener?.("change", on);
  }, []);

  // Keep the spinner up until the refreshed server components have streamed in (min 500 ms so it reads).
  useEffect(() => {
    if (!spinning || pending) return;
    const t = setTimeout(() => { setSpinning(false); setPull(0); }, 500);
    return () => clearTimeout(t);
  }, [spinning, pending]);

  useEffect(() => {
    if (off) return;
    const set = (v: number) => { pullRef.current = v; setPull(v); };

    const onStart = (e: TouchEvent) => {
      active.current = false;
      start.current = null;
      if (spinning || e.touches.length !== 1 || window.scrollY > 0) return;
      if (blocksPull(e.target as Element)) return;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = e.touches[0].clientX - start.current.x;
      if (!active.current) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        // Sideways swipe (tables, carousels) or scrolling up: not a pull.
        if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) { start.current = null; return; }
        active.current = true;
        setDragging(true);
      }
      if (e.cancelable) e.preventDefault();
      set(Math.min(MAX, Math.max(0, dy * DAMP)));
    };
    const onEnd = () => {
      if (!active.current) { start.current = null; return; }
      active.current = false;
      setDragging(false);
      start.current = null;
      if (pullRef.current >= THRESHOLD) {
        set(THRESHOLD);
        setSpinning(true);
        navigator.vibrate?.(10);
        startTransition(() => router.refresh());
      } else {
        set(0);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [off, spinning, router]);

  if (off || (pull === 0 && !spinning)) return null;

  const ready = pull >= THRESHOLD;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center"
      style={{
        transform: `translateY(calc(env(safe-area-inset-top) + ${pull - 44}px))`,
        transition: dragging ? "none" : "transform 200ms ease-out",
      }}
    >
      <div
        className="ptr-badge grid h-10 w-10 place-items-center rounded-full shadow-lg"
        style={{ opacity: Math.min(1, pull / 40) }}
      >
        <svg
          viewBox="0 0 24 24"
          className={spinning ? "ptr-spin h-5 w-5" : "h-5 w-5"}
          style={spinning ? undefined : { transform: `rotate(${(pull / THRESHOLD) * 270}deg)` }}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M20 12a8 8 0 1 1-2.34-5.66" />
          <path d="M20 4v4.5h-4.5" />
        </svg>
        <span className="sr-only">{spinning ? "Refreshing" : ready ? "Release to refresh" : "Pull to refresh"}</span>
      </div>
    </div>
  );
}
