"use client";
import { useState } from "react";

/**
 * Share an event: the phone share sheet (Zalo, Messenger, WhatsApp...) where the browser has one,
 * otherwise copy the invite text + link to the clipboard. The link opens the event page (members sign in).
 */
export function ShareEvent({ path, title, lines, compact = false }: { path: string; title: string; lines: string[]; compact?: boolean }) {
  const [done, setDone] = useState<"" | "copied" | "failed">("");
  async function share(ev: React.MouseEvent) {
    ev.preventDefault();
    ev.stopPropagation();
    const url = `${window.location.origin}${path}`;
    const text = [title, ...lines].filter(Boolean).join("\n");
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return; // share sheet closed
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setDone("copied");
    } catch {
      window.prompt("Copy this link", url);
      setDone("failed");
    }
    setTimeout(() => setDone(""), 2500);
  }
  const label = done === "copied" ? "✓ Link copied" : compact ? "↗ Share" : "↗ Share event";
  return (
    <button type="button" onClick={share} aria-label={`Share ${title}`} className={compact ? "btn px-2 py-1 text-xs" : "btn"}>
      {label}
    </button>
  );
}
