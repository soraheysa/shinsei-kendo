"use client";
import { useEffect, useRef, useState } from "react";

const GAP = 16; // px, matches gap-4

export type TodoSlide = { key: string; label: string; node: React.ReactNode };

/** Home page card that shows what's left to do, one slide each (Sò 2026-12-16): swipe on phones,
 *  arrows or dots on any screen. Slides come in priority order from the server (check-in first, then gacha).
 *  A slide that drops off after its action (check-in, gacha pull) stays until the page is reloaded, so its
 *  result (prize pop-up, "Checked in ✓") isn't cut off by the refresh. */
export function TodoCarousel({ slides, empty }: { slides: TodoSlide[]; empty: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<TodoSlide[]>(slides);
  const [i, setI] = useState(0);
  useEffect(() => {
    setShown((prev) => {
      const next = new Map(slides.map((s) => [s.key, s]));
      // Keep finished slides in their place; take fresh nodes for the rest; add new ones at the end.
      const merged = prev.map((s) => next.get(s.key) ?? s);
      for (const s of slides) if (!prev.some((p) => p.key === s.key)) merged.push(s);
      return merged;
    });
  }, [slides]);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const on = () => setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth + GAP)));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  const n = shown.length;
  const go = (k: number) => {
    const el = track.current;
    if (!el || !n) return;
    const to = (k + n) % n;
    el.scrollTo({ left: to * (el.clientWidth + GAP), behavior: "smooth" });
    setI(to);
  };
  if (n === 0) return <>{empty}</>;
  return (
    <section className="flex min-w-0 flex-col" aria-roledescription="carousel" aria-label="What's left to do" data-no-pull>
      <div ref={track} className="flex flex-1 gap-4 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {shown.map((s, k) => (
          <div key={s.key} className="flex w-full shrink-0 snap-center flex-col [&>*]:flex-1" role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}: ${s.label}`}>
            {s.node}
          </div>
        ))}
      </div>
      {n > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3">
          <button type="button" onClick={() => go(i - 1)} className="grid h-8 w-8 place-items-center rounded-full border border-line hover:bg-washi" aria-label="Previous to-do">‹</button>
          <div className="flex gap-1.5">
            {shown.map((s, k) => (
              <button key={s.key} type="button" onClick={() => go(k)} aria-label={`Show ${s.label}`} aria-current={k === i ? "true" : undefined}
                className={`h-2 rounded-full transition-all ${k === i ? "w-6 bg-[var(--brand)]" : "w-2 bg-line"}`} />
            ))}
          </div>
          <button type="button" onClick={() => go(i + 1)} className="grid h-8 w-8 place-items-center rounded-full border border-line hover:bg-washi" aria-label="Next to-do">›</button>
        </div>
      )}
    </section>
  );
}
