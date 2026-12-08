"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { pullGacha } from "@/app/d/[dojo]/quests/gacha/actions";

type S = { error?: string; ok?: string; prize?: { key: string } };

/** A gachapon capsule (Sò, 2026-12-08: replaces the wind chime): clear top with a prize inside, brand-orange
 *  bottom, a lip at the seam and a shine. */
export function GachaBall({ size = 96, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <defs>
        <linearGradient id="gb-bot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F2AF43" /><stop offset="1" stopColor="#EA4607" /></linearGradient>
        <radialGradient id="gb-top" cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#ffffff" stopOpacity=".95" /><stop offset="1" stopColor="#dfe9f2" stopOpacity=".85" /></radialGradient>
      </defs>
      <path d="M6 52a44 44 0 0 1 88 0Z" fill="url(#gb-top)" />
      <path d="M50 20l5.3 10.8 11.9 1.7-8.6 8.4 2 11.8L50 47.1l-10.6 5.6 2-11.8-8.6-8.4 11.9-1.7Z" fill="#B52025" opacity=".85" />
      <path d="M6 52a44 44 0 0 0 88 0Z" fill="url(#gb-bot)" />
      <circle cx="50" cy="52" r="44" fill="none" stroke="#1b1a17" strokeWidth="3" />
      <rect x="4" y="49" width="92" height="7" rx="3.5" fill="#fff6e6" stroke="#1b1a17" strokeWidth="3" />
      <ellipse cx="29" cy="30" rx="10" ry="5.5" fill="#fff" opacity=".8" transform="rotate(-35 29 30)" />
      <ellipse cx="72" cy="76" rx="9" ry="4" fill="#fff" opacity=".25" transform="rotate(-30 72 76)" />
    </svg>
  );
}

/** The daily gacha on the Quests page (Sò, 2026-12-08): one pull per club day. Prizes go straight to the wallet
 *  and show in the Gacha history tab, not on this card. */
export function GachaCard({ dojo, cost, currency, canPull, why, pulled, admin }: {
  dojo: string; cost: number; currency: string; canPull: boolean; why?: string | null; pulled: boolean; admin?: boolean;
}) {
  const [state, action, pending] = useActionState(pullGacha, {} as S);
  const [shaking, setShaking] = useState(false);
  useEffect(() => { if (pending) setShaking(true); else { const t = setTimeout(() => setShaking(false), 650); return () => clearTimeout(t); } }, [pending]);
  const done = pulled || !!state.prize;
  return (
    <section id="gacha" className="card overflow-hidden">
      <div className="brand-band flex items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-white">
        <span>Daily gacha</span>
        {admin && <Link href={`/d/${dojo}/quests/gacha`} className="rounded-full bg-white/25 px-2 text-xs hover:bg-white/35">Rates (admin)</Link>}
      </div>
      <div className="grid gap-4 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <GachaBall size={104} className={`mx-auto ${shaking ? "gacha-shake" : done ? "opacity-60" : ""}`} />
        <div className="space-y-2 text-center sm:text-left">
          {shaking ? (
            <p className="h-display text-xl font-semibold">Drawing…</p>
          ) : done ? (
            <>
              <p className="h-display text-xl font-semibold">Today&apos;s pull is done</p>
              <p className="text-sm text-ink-soft">Your prize went to your wallet. <Link href={`/d/${dojo}/quests?tab=gacha`} className="font-semibold text-ink underline">See your gacha history</Link>. Come back tomorrow for the next pull.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-soft">One pull a day for only <b className="num text-ink">{cost} {currency}</b>. Chance to win an extremely valuable prize.</p>
              <form action={action}>
                <input type="hidden" name="dojo" value={dojo} />
                <button className="btn btn-primary" disabled={!canPull || pending}>{pending ? "Drawing…" : `Pull today's gacha`}</button>
              </form>
              {why && <p className="text-xs text-ink-soft">{why}</p>}
            </>
          )}
          {state.error && <p className="text-sm text-shu">{state.error}</p>}
        </div>
      </div>
    </section>
  );
}

/** Launch pop-up (Sò, 2026-12-08): once per club day for each member, during the first days after launch.
 *  Closes with the × or a tap outside; one call to action. */
export function GachaPopup({ dojo, today, cost, currency }: { dojo: string; today: string; cost: number; currency: string }) {
  const key = `gacha-popup:${dojo}:${today}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { if (!localStorage.getItem(key)) setOpen(true); } catch { setOpen(true); }
  }, [key]);
  const close = () => { try { localStorage.setItem(key, "1"); } catch {} setOpen(false); };
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="gacha-popup-title" onClick={close}>
      <div className="card gacha-pop relative w-full max-w-sm overflow-hidden text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} aria-label="Close" className="absolute right-2 top-2 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/25 text-xl leading-none text-white hover:bg-black/40">×</button>
        <div className="brand-band px-4 pb-5 pt-7 text-white">
          <GachaBall size={96} className="gacha-bob mx-auto" />
          <div className="mt-3 text-xs font-semibold uppercase tracking-[.3em] opacity-90">New in Quests</div>
          <h2 id="gacha-popup-title" className="h-display mt-1 text-3xl font-semibold">Daily gacha</h2>
        </div>
        <div className="space-y-4 p-5">
          <p className="text-base">One pull a day for only <b className="num">{cost} {currency}</b>! Chance to win an <b>extremely valuable prize</b>.</p>
          <Link href={`/d/${dojo}/quests#gacha`} className="btn btn-primary w-full justify-center" onClick={close}>Pull today&apos;s gacha</Link>
        </div>
      </div>
    </div>
  );
}
