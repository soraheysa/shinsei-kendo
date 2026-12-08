"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { pullGacha } from "@/app/d/[dojo]/quests/gacha/actions";

type Prize = { key: string; label: string; icon: string; net: number; payout: number; item?: string; kind: string };
type S = { error?: string; ok?: string; prize?: Prize };

const CONFETTI = ["#F2AF43", "#EA4607", "#B52025", "#ffffff", "#ffd36b"];
/** Celebration for a prize (Sò, 2026-12-08): big prizes get confetti and sparkles, mid prizes confetti,
 *  small wins sparkles, a blank or a curse nothing. */
export function effectFor(p: { key: string; kind: string; net: number; payout: number; item?: string }): "grand" | "confetti" | "sparkles" | null {
  if (p.kind === "secret" || p.key === "jackpot" || p.key === "huge") return "grand";
  if (p.kind === "item" || p.net >= 15) return "confetti";
  if (p.net >= 0 && p.payout > 0) return "sparkles";
  return null;
}

// Fixed pseudo-random layout so every render agrees.
const rnd = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

/** Twinkling sparkles inside the prize banner. */
function Sparkles({ count }: { count: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="gacha-sparkle" style={{
          left: `${6 + rnd(i, 8) * 88}%`, top: `${8 + rnd(i, 9) * 80}%`, fontSize: `${12 + rnd(i, 10) * 18}px`,
          animationDelay: `${rnd(i, 11) * 1.5}s`, color: i % 2 ? "#ffd36b" : "#fff",
        }}>✦</span>
      ))}
    </div>
  );
}

function Celebration({ kind }: { kind: "grand" | "confetti" | "sparkles" }) {
  const pieces = kind === "grand" ? 90 : kind === "confetti" ? 45 : 0;
  if (!pieces) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[41] overflow-hidden">
      {Array.from({ length: pieces }, (_, i) => (
        <span key={`c${i}`} className="gacha-confetti" style={{
          left: `${rnd(i, 1) * 100}%`, background: CONFETTI[i % CONFETTI.length],
          width: `${6 + rnd(i, 2) * 6}px`, height: `${10 + rnd(i, 3) * 8}px`,
          animationDelay: `${rnd(i, 4) * (kind === "grand" ? 1.2 : 0.6)}s`, animationDuration: `${2.4 + rnd(i, 5) * 1.8}s`,
          ["--drift" as string]: `${(rnd(i, 6) - 0.5) * 160}px`, ["--spin" as string]: `${360 + rnd(i, 7) * 720}deg`,
          borderRadius: i % 3 === 0 ? "50%" : "2px",
        }} />
      ))}
    </div>
  );
}

/** Prize award pop-up after a pull (Sò, 2026-12-08): the capsule cracks open and shows what you won. */
/** Fun lines for a blank or a curse (Sò, 2026-12-08: "add something funky"). One is picked per pull. */
const BLANK_QUIPS = [
  "Men… missed! The capsule was empty.",
  "Great kiai, empty capsule.",
  "Even the dust moved out of this one.",
  "Mukō! No point awarded.",
  "Sensei says: more suburi, less gacha.",
];
const CURSE_QUIPS = [
  "Hansoku! The curse takes {n} more.",
  "Sensei saw your posture. {n} to the dojo fund.",
  "The ghost of the unswept dojo floor claims {n}.",
  "Bad omen! {n} vanished into your bogu bag.",
  "Your shinai cracked in a dream. Repairs cost {n}.",
];

/** Blank: a few leaves drift down. Curse: ghosts float up from the bottom. */
function Gloom({ kind }: { kind: "blank" | "curse" }) {
  const n = kind === "curse" ? 9 : 12;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={kind === "curse" ? "gacha-ghost" : "gacha-leaf"} style={{
          left: `${4 + rnd(i, 12) * 92}%`, fontSize: `${20 + rnd(i, 13) * 18}px`,
          animationDelay: `${rnd(i, 14) * (kind === "curse" ? 1.6 : 2.2)}s`, animationDuration: `${(kind === "curse" ? 3 : 4.5) + rnd(i, 15) * 2}s`,
          ["--sway" as string]: `${(rnd(i, 16) - 0.5) * 120}px`,
        }}>{kind === "curse" ? (i % 3 === 0 ? "💀" : "👻") : "🍂"}</span>
      ))}
    </div>
  );
}

export function PrizePopup({ p, dojo, currency, onClose }: { p: Prize; dojo: string; currency: string; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const fmt = (n: number) => n.toLocaleString("en-US");
  const good = p.kind === "secret" || p.net > 0 || !!p.item;
  const line = p.kind === "secret" ? "You hit the secret prize! Sò will contact you to hand it over."
    : p.item ? `${p.item} is now in your inventory.`
    : p.kind === "item" ? `Worth ${fmt(p.payout)} ${currency}, sent to your wallet.`
    : p.payout > 0 ? `${fmt(p.payout)} ${currency} sent to your wallet.`
    : p.payout < 0 ? `The curse takes ${fmt(-p.payout)} ${currency} more.`
    : "No prize this time. Better luck tomorrow!";
  const fx = effectFor(p);
  const gloom = p.kind === "shc" && p.payout < 0 ? "curse" : p.kind === "shc" && p.payout === 0 ? "blank" : null;
  const [pick] = useState(() => Math.random());
  const quip = gloom === "curse" ? CURSE_QUIPS[Math.floor(pick * CURSE_QUIPS.length)].replace("{n}", `${fmt(-p.payout)} ${currency}`)
    : gloom === "blank" ? BLANK_QUIPS[Math.floor(pick * BLANK_QUIPS.length)] : null;
  return (
    <>
    {fx && <Celebration kind={fx} />}
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="gacha-prize-title" onClick={onClose}>
      {/* Leaves and ghosts drift behind the card so the text stays readable. */}
      {gloom && <Gloom kind={gloom} />}
      <div className={`card ${gloom === "curse" ? "gacha-quake" : "gacha-pop"} relative w-full max-w-sm overflow-hidden text-center shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Close" className="absolute right-2 top-2 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/25 text-xl leading-none text-white hover:bg-black/40">×</button>
        <div className={`${good ? "gacha-banner" : "gacha-banner-soft"} relative overflow-hidden px-4 pb-6 pt-8 text-white`}>
          {gloom === "curse" && <div aria-hidden className="gacha-hex absolute inset-0" />}
          {good && <div aria-hidden className="gacha-rays absolute inset-0 opacity-30" />}
          {(fx === "grand" || fx === "sparkles") && <Sparkles count={fx === "grand" ? 18 : 12} />}
          <div className={`${gloom === "curse" ? "gacha-cackle" : gloom === "blank" ? "gacha-droop" : "gacha-reveal"} relative text-7xl leading-none`} aria-hidden>{p.icon}</div>
          <div className="relative mt-3 text-xs font-semibold uppercase tracking-[.3em] opacity-90">{p.kind === "secret" ? "Secret prize" : good ? "You won" : gloom === "curse" ? "Oh no…" : gloom === "blank" ? "*cricket noises*" : "Today's pull"}</div>
          <h2 id="gacha-prize-title" className={`h-display relative mt-1 text-3xl font-semibold ${gloom === "curse" ? "gacha-flicker" : ""}`}>{p.label}</h2>
        </div>
        <div className="space-y-3 p-5">
          <p className="text-base">{quip ?? line}</p>
          <Link href={`/d/${dojo}/quests?tab=gacha`} className="btn w-full justify-center" onClick={onClose}>See my gacha history</Link>
        </div>
      </div>
    </div>
    </>
  );
}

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
  // Show the award once the drum stops shaking.
  const [award, setAward] = useState<Prize | null>(null);
  useEffect(() => { if (state.prize && !pending) { const t = setTimeout(() => setAward(state.prize!), 650); return () => clearTimeout(t); } }, [state.prize, pending]);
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
          {award && <PrizePopup p={award} dojo={dojo} currency={currency} onClose={() => setAward(null)} />}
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
