"use client";
import { useEffect, useId, useState } from "react";

/**
 * A pop-up for a submitted quest item (Sò, 2026-12-15): the trigger opens a dialog with the full item and,
 * when given, the Approve / Send back controls. Closes on ×, Escape or a click outside.
 */
export function ItemDialog({ label, title, children, trigger, className = "btn py-1 text-xs" }: { label: string; title: string; children: React.ReactNode; trigger?: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={trigger ? label : undefined}>{trigger ?? label}</button>
      {open && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby={id} onClick={() => setOpen(false)}>
          <div className="card relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto p-4 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-2xl leading-none text-ink-soft hover:bg-black/10">×</button>
            <h2 id={id} className="h-display pr-10 text-2xl font-semibold">{title}</h2>
            <div className="mt-3 space-y-3">{children}</div>
          </div>
        </div>
      )}
    </>
  );
}
