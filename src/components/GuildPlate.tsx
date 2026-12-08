/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { MATERIALS, zodiacInfo, type Frame, type Material } from "@/lib/engine/plates";
import { tsubaClip } from "@/lib/tsuba";
import { TitleIcon } from "./TitleIcon";
import { nameGradient } from "@/lib/engine/skins";

export interface PlateData {
  name: string; slug?: string; pronouns?: string | null; avatarUrl?: string | null; grade: string; elo: number | null;
  zodiac?: string | null; material: Material; frame: Frame | null; title?: { name: string; icon: string | null } | null;
  /** Equipped skins (Sò, 2026-12-08): plate art, victory hanko, badge and name colours. */
  look?: { plate?: string; hanko?: string; badge?: string; nameColors?: string[] } | null;
}

const initials = (n: string) => n.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

/** Tsuba outline sizes: the step and corner radius of the frame, and how thick the frame is per board rank. */
const SHAPE = { md: { n: 16, r: 11, photo: 76 }, sm: { n: 12, r: 8, photo: 56 } } as const;
const EDGE: Record<number, number> = { 0: 2, 1: 3, 2: 4, 3: 5 };

/**
 * A member's guild plate (Sò, 2026-12-04): tsuba-shaped like the club logo's outer frame, material by grade,
 * and an animated border in the board's colour for a board seat (stronger for a higher seat).
 * Info is stacked vertically so four fit a laptop row and two fit a phone row.
 */
export function GuildPlate({ p, dojo, size = "md" }: { p: PlateData; dojo?: string; size?: "md" | "sm" }) {
  const z = zodiacInfo(p.zodiac);
  const s = SHAPE[size];
  const rank = p.frame?.rank ?? 0;
  const edge = EDGE[rank];
  const sm = size === "sm";
  const art = p.look?.plate;
  // A plate skin replaces the material's surface; the material label and badge stay so the grade still reads.
  const skinStyle = art ? ({ "--mat-bg": `url("${art}") center / cover no-repeat`, "--mat-tex": "none", "--mat-sheen-o": 0, "--mat-ink": "#fff" } as React.CSSProperties) : {};
  const nameStyle = p.look?.nameColors ? { backgroundImage: nameGradient(p.look.nameColors), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", textShadow: "none" } as React.CSSProperties : undefined;
  const plate = (
    <div
      className={`plate-frame ${p.frame ? "plate-board" : ""} ${p.material === "celestial" ? "plate-celestial" : ""}`}
      style={{ clipPath: tsubaClip(s.n, s.r), padding: edge }}
      data-rank={rank}
    >
      <div
        className={`mat mat-${p.material} @container relative flex flex-col items-center text-center ${sm ? "gap-1 px-3 pb-3 pt-5" : "gap-1.5 px-4 pb-4 pt-6"}`}
        style={{ clipPath: tsubaClip(s.n, Math.max(2, s.r - edge)), ...skinStyle }}
      >
        {art && <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-black/5 via-black/35 to-black/60" />}
        {p.frame && (
          <span className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2 text-[10px] font-bold uppercase leading-4 tracking-wider text-white shadow-sm" style={{ background: p.frame.color }}>
            {rank === 3 ? "★ " : ""}{p.frame.label}
          </span>
        )}
        <img src={p.look?.hanko || "/brand/stamp.svg"} alt="" aria-hidden className={`pointer-events-none absolute rotate-6 object-contain opacity-80 ${sm ? "right-3 top-3 h-5 w-5" : "right-4 top-4 h-7 w-7"}`} />
        <div className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-black/15 font-semibold ring-2 ring-white/60" style={{ width: s.photo, height: s.photo, fontSize: s.photo / 3.2 }}>
          {p.avatarUrl
            ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" />
            : <span className="plate-emboss">{initials(p.name)}</span>}
        </div>
        <span className="text-[9px] font-semibold uppercase tracking-[0.2em] opacity-75">{art && <MaterialBadge material={p.material} />} {MATERIALS[p.material].label}</span>
        <div className={`h-display plate-emboss w-full truncate font-semibold leading-tight ${sm ? "text-base" : "text-xl"}`}><span style={nameStyle}>{p.name}</span>{p.look?.badge && <img src={p.look.badge} alt="" aria-hidden className={`ml-1 inline object-contain align-[-0.15em] ${sm ? "h-4 w-4" : "h-5 w-5"}`} />}</div>
        <div className="-mt-1 min-h-4 text-[11px] leading-4 opacity-80">{p.pronouns || " "}</div>
        {p.title && <div className="w-full truncate text-[11px] font-semibold"><TitleIcon icon={p.title.icon} /> {p.title.name}</div>}
        <dl className={`mt-1 grid w-full grid-cols-3 divide-x divide-current/20 border-t border-current/20 pt-1.5 ${sm ? "text-xs" : "text-xs @min-[200px]:text-sm"}`}>
          <div className="min-w-0 px-0.5"><dt className="text-[9px] uppercase tracking-wider opacity-70">Grade</dt><dd className="truncate font-semibold">{p.grade}</dd></div>
          <div className="min-w-0 px-0.5"><dt className="text-[9px] uppercase tracking-wider opacity-70">Elo</dt><dd className="num font-bold">{p.elo != null ? Math.round(p.elo).toLocaleString("en-US") : "—"}</dd></div>
          <div className="min-w-0 px-0.5"><dt className="text-[9px] uppercase tracking-wider opacity-70">Sign</dt><dd className="truncate font-semibold" title={z?.name}>{z ? <>{z.symbol}<span className="hidden @min-[230px]:inline"> {z.name}</span></> : "—"}</dd></div>
        </dl>
      </div>
    </div>
  );
  const cls = `plate-outer block w-full ${sm ? "max-w-[210px]" : "max-w-[270px]"}`;
  const style = p.frame ? ({ "--frame": p.frame.color } as React.CSSProperties) : undefined;
  return dojo && p.slug
    ? <Link href={`/d/${dojo}/p/${p.slug}`} className={`${cls} transition-transform hover:-translate-y-0.5`} style={style} data-rank={rank}>{plate}</Link>
    : <div className={cls} style={style} data-rank={rank}>{plate}</div>;
}

/** The small badge next to a name: the plate's material, texture and sheen in the tsuba shape, nothing else. */
export function MaterialBadge({ material }: { material: Material }) {
  return <span aria-hidden title={MATERIALS[material].label} className={`mat mat-badge mat-${material} ml-1`} />;
}
