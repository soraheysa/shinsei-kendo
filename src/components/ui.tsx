import { MaterialBadge, type PlateData } from "./GuildPlate";
import { TitleIcon } from "./TitleIcon";
import { PlateHover } from "./PlateHover";
import type { Material } from "@/lib/engine/plates";
import Link from "next/link";
import { nameGradient } from "@/lib/engine/skins";
import type { Tier } from "@/lib/engine/types";

export const TIER_COLORS = ["challenger", "diamond", "platinum", "gold", "silver", "bronze"] as const;
const TIER_STYLE: Record<string, string> = {
  Challenger: "bg-[#1b1a17] text-[#f2d27a] border-[#b8860b]",
  Diamond: "bg-[#e7f0fb] text-[#1f3a5f] border-[#9fbbe0]",
  Platinum: "bg-[#eef1f1] text-[#3d4a4f] border-[#b9c5c8]",
  Gold: "bg-[#fbf1d6] text-[#7a5a00] border-[#e4c56c]",
  Silver: "bg-[#f0f0f0] text-[#555] border-[#cfcfcf]",
  Bronze: "bg-[#f6e6da] text-[#7b4a26] border-[#d9a77f]",
};

export function TierBadge({ tier, small }: { tier: Tier; small?: boolean }) {
  return (
    <span className={`inline-flex items-center rounded-full border font-semibold ${small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"} ${TIER_STYLE[tier.color ? tier.color[0].toUpperCase() + tier.color.slice(1) : tier.name] ?? "bg-paper"}`}>
      {tier.name}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs uppercase tracking-wider text-ink-soft">{label}</div>
      <div className="num mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-soft">{hint}</div>}
    </div>
  );
}

export function PlayerLink({ dojo, slug, name, title, badge, plate, look }: { dojo: string; slug: string; name: string; title?: { name: string; icon: string | null } | null; badge?: Material | null; plate?: PlateData | null; look?: { badge?: string; nameColors?: string[] } | null }) {
  // Name colour skin (Sò, 2026-12-08): a gradient on the name.
  const colored = look?.nameColors ? { backgroundImage: nameGradient(look.nameColors), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as React.CSSProperties : undefined;
  const link = <Link href={`/d/${dojo}/p/${slug}`} className="font-medium hover:text-ai hover:underline" style={colored}>{name}</Link>;
  return (
    <span>
      {plate ? <PlateHover plate={plate}>{link}</PlateHover> : link}
      {badge && <MaterialBadge material={badge} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {look?.badge && <img src={look.badge} alt="" aria-hidden className="ml-1 inline h-4 w-4 object-contain align-[-3px]" />}
      {title && <TitleTag title={title} />}
    </span>
  );
}

/** A member's chosen season title, shown after their name. */
export function TitleTag({ title }: { title: { name: string; icon: string | null } }) {
  return <span className="ml-1.5 whitespace-nowrap rounded-full border border-[color-mix(in_srgb,var(--shu)_40%,transparent)] px-1.5 py-px align-middle text-[10px] font-normal text-ink-soft"><TitleIcon icon={title.icon} /> {title.name}</span>;
}

export function Marks({ marks, side }: { marks: string[]; side: "red" | "white" }) {
  if (!marks.length) return <span className="text-ink-soft">–</span>;
  return (
    <span className="inline-flex gap-1">
      {marks.map((m, i) => (
        <span
          key={i}
          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-sm font-semibold ${side === "red" ? "bg-[color-mix(in_srgb,var(--shu)_14%,transparent)] text-shu" : "bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] text-ink"}`}
        >
          {m}
        </span>
      ))}
    </span>
  );
}

export function Delta({ v, digits = 1 }: { v: number; digits?: number }) {
  const s = v.toFixed(digits);
  if (Math.abs(v) < 0.05) return <span className="num text-ink-soft">±0</span>;
  return <span className={`num font-medium ${v > 0 ? "text-ok" : "text-shu"}`}>{v > 0 ? "+" : ""}{s}</span>;
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" }) {
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tone === "warn" ? "border-[color-mix(in_srgb,var(--shu)_35%,transparent)] bg-[color-mix(in_srgb,var(--shu)_7%,transparent)]" : "border-line bg-paper"}`}>
      {children}
    </div>
  );
}

/** Tiny SVG sparkline for rating history. */
export function Sparkline({ points, height = 64 }: { points: number[]; height?: number }) {
  if (points.length < 2) return <div className="text-sm text-ink-soft">Not enough bouts yet.</div>;
  const w = 600;
  const min = Math.min(...points), max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, height - 6 - ((p - min) / span) * (height - 12)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="h-16 w-full" preserveAspectRatio="none" role="img" aria-label="Rating history">
      <path d={d} fill="none" stroke="var(--ai)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill="var(--shu)" />
    </svg>
  );
}
