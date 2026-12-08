"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { pullGacha } from "@/app/d/[dojo]/quests/gacha/actions";

type Result = { key: string; label: string; icon: string; net: number; payout: number; item?: string };
type S = { error?: string; ok?: string; prize?: Result };

const fmt = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

/** The daily gacha on the Quests page: one pull per club day (Sò, 2026-12-08). */
export function GachaCard({ dojo, cost, currency, canPull, why, today, history }: {
  dojo: string; cost: number; currency: string; canPull: boolean; why?: string | null;
  today: { label: string; icon: string; net: number; payout: number; item?: string | null } | null;
  history: { on: string; icon: string; label: string; net: number; item?: string | null }[];
}) {
  const [state, action, pending] = useActionState(pullGacha, {} as S);
  const [shaking, setShaking] = useState(false);
  useEffect(() => { if (pending) setShaking(true); else { const t = setTimeout(() => setShaking(false), 650); return () => clearTimeout(t); } }, [pending]);
  const shown = state.prize ?? (today ? { ...today, key: "", item: today.item ?? undefined } : null);
  const done = !!shown;
  return (
    <section id="gacha" className="card overflow-hidden">
      <div className="brand-band flex items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-white">
        <span>🎐 Daily gacha</span>
        <Link href={`/d/${dojo}/quests/gacha`} className="rounded-full bg-white/25 px-2 text-xs hover:bg-white/35">Rates &amp; history</Link>
      </div>
      <div className="grid gap-4 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className={`mx-auto grid h-28 w-28 place-items-center rounded-full border-4 border-shu bg-[color-mix(in_srgb,var(--brand-amber)_18%,var(--paper))] text-5xl ${shaking ? "gacha-shake" : ""} ${done && !shaking ? "gacha-pop" : ""}`} aria-hidden>
          {shaking ? "🎐" : shown ? shown.icon : "🎐"}
        </div>
        <div className="space-y-2 text-center sm:text-left">
          {shaking ? (
            <p className="h-display text-xl font-semibold">Drawing…</p>
          ) : shown ? (
            <>
              <p className="h-display text-2xl font-semibold">{shown.label}</p>
              <p className="text-sm">
                {shown.item ? <>You won <b>{shown.item}</b>. It&apos;s in your inventory.</> : shown.payout < 0 ? <>The curse took <b className="num">{fmt(-shown.payout)} {currency}</b> more.</> : shown.payout > 0 ? <>You got <b className="num">{fmt(shown.payout)} {currency}</b>.</> : <>Nothing this time.</>}
                {" "}<span className={`num font-semibold ${shown.net > 0 ? "text-ok" : shown.net < 0 ? "text-shu" : "text-ink-soft"}`}>Net {signed(shown.net)} {currency}</span>
              </p>
              <p className="text-xs text-ink-soft">Come back after midnight (Vietnam time) for the next pull.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-soft">One pull a day for <b className="num text-ink">{cost} {currency}</b>. Win up to 150 {currency}, a buff or a nerf, or catch a curse. Resets at midnight, Vietnam time.</p>
              <form action={action}>
                <input type="hidden" name="dojo" value={dojo} />
                <button className="btn btn-primary" disabled={!canPull || pending}>{pending ? "Drawing…" : `Pull for ${cost} ${currency}`}</button>
              </form>
              {why && <p className="text-xs text-ink-soft">{why}</p>}
            </>
          )}
          {state.error && <p className="text-sm text-shu">{state.error}</p>}
          {history.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1 pt-1 sm:justify-start" aria-label="Your last pulls">
              {history.map((h) => (
                <span key={h.on} title={`${h.on} · ${h.label}${h.item ? ` · ${h.item}` : ""} · net ${signed(h.net)}`} className="rounded-full border border-line px-2 py-0.5 text-xs">
                  {h.icon} <span className={`num ${h.net > 0 ? "text-ok" : h.net < 0 ? "text-shu" : ""}`}>{signed(h.net)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Launch pop-up (Sò, 2026-12-08): once per club day for each member, during the first days after launch. */
export function GachaPopup({ dojo, today, day, days, cost, currency, pulled }: { dojo: string; today: string; day: number; days: number; cost: number; currency: string; pulled: boolean }) {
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
        <div className="brand-band px-4 py-6 text-white">
          <div className="text-6xl leading-none" aria-hidden>🎐</div>
          <div className="mt-2 text-xs font-semibold uppercase tracking-[.3em] opacity-90">New in Quests</div>
          <h2 id="gacha-popup-title" className="h-display mt-1 text-3xl font-semibold">Daily gacha</h2>
        </div>
        <div className="space-y-3 p-5">
          <p className="text-sm">One pull a day for <b className="num">{cost} {currency}</b>. Win up to <b>150 {currency}</b>, and shiaisha can win <b>buffs and nerfs</b> for their next bout. Watch out for the 💀 curse.</p>
          <p className="text-xs text-ink-soft">Resets at midnight, Vietnam time. Launch week: day {day} of {days}.</p>
          <div className="flex justify-center gap-2">
            <button className="btn" onClick={close}>Later</button>
            {pulled
              ? <Link href={`/d/${dojo}/quests/gacha`} className="btn btn-primary" onClick={close}>See the rates</Link>
              : <Link href={`/d/${dojo}/quests#gacha`} className="btn btn-primary" onClick={close}>Pull today&apos;s gacha</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}
