import Link from "next/link";
import { MATERIALS, zodiacInfo, type Frame, type Material } from "@/lib/engine/plates";

export interface PlateData {
  name: string; slug?: string; pronouns?: string | null; avatarUrl?: string | null; grade: string; elo: number | null;
  zodiac?: string | null; material: Material; frame: Frame | null; title?: string | null;
}

const initials = (n: string) => n.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

/** A member's guild plate: material by grade, border by board seat. */
export function GuildPlate({ p, dojo }: { p: PlateData; dojo?: string }) {
  const z = zodiacInfo(p.zodiac);
  const body = (
    <div
      className={`mat mat-${p.material} ${p.frame ? "plate-frame" : ""} relative flex min-h-[184px] w-full max-w-[380px] gap-4 overflow-hidden rounded-[28px] p-4 shadow-md`}
      style={p.frame ? ({ "--frame": p.frame.color } as React.CSSProperties) : undefined}
      data-rank={p.frame?.rank}
    >
      {p.frame && (
        <span className="absolute left-0 top-0 rounded-br-xl px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white" style={{ background: p.frame.color }}>
          {p.frame.rank === 3 ? "★ " : ""}{p.frame.label}
        </span>
      )}
      {p.frame?.rank === 3 && (["left-2 bottom-2", "right-2 top-2"] as const).map((c) => (
        <span key={c} aria-hidden className={`absolute ${c} h-3 w-3 rotate-45 rounded-[2px]`} style={{ background: p.frame!.color, boxShadow: "0 0 0 2px #f2c14e" }} />
      ))}
      <div className="flex shrink-0 flex-col items-center justify-center gap-2 pt-3">
        <div className="grid h-[84px] w-[84px] place-items-center overflow-hidden rounded-full bg-black/15 text-2xl font-semibold ring-2 ring-white/60 ring-offset-0">
          {p.avatarUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" />
            : <span className="plate-emboss">{initials(p.name)}</span>}
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] opacity-80">{MATERIALS[p.material].label}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pt-3">
        <div className="h-display plate-emboss truncate pr-8 text-2xl font-semibold leading-tight">{p.name}</div>
        <div className="text-xs opacity-80">{p.pronouns || " "}</div>
        {p.title && <div className="truncate text-xs font-semibold">★ {p.title}</div>}
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          <dt className="opacity-70">Grade</dt><dd className="font-semibold">{p.grade}</dd>
          <dt className="opacity-70">Elo</dt><dd className="num text-lg font-bold leading-tight">{p.elo != null ? Math.round(p.elo).toLocaleString("en-US") : "—"}</dd>
          <dt className="opacity-70">Sign</dt><dd className="font-semibold">{z ? <>{z.symbol} {z.name}</> : "—"}</dd>
        </dl>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/stamp.svg" alt="" aria-hidden className="pointer-events-none absolute right-3 top-3 h-8 w-8 rotate-6 opacity-85" />
    </div>
  );
  return dojo && p.slug ? <Link href={`/d/${dojo}/p/${p.slug}`} className="block w-full max-w-[380px] transition-transform hover:-translate-y-0.5">{body}</Link> : body;
}

/** The small badge next to a name: the plate's material, texture and sheen, nothing else. */
export function MaterialBadge({ material }: { material: Material }) {
  return <span aria-hidden className={`mat mat-badge mat-${material} ml-1`} />;
}
