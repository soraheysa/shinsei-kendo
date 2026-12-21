"use client";
import type { PlateData } from "@/components/GuildPlate";
import type { Strike } from "@/lib/engine/live";
import type { SideRules } from "@/lib/engine/modifiers";
import type { Forecast } from "@/lib/engine/forecast";

export type P = { id: string; name: string; balance: number; rating: number; matches: number; tier: string; plate?: PlateData | null; style?: string | null };

export const STRIKES: [Strike, string][] = [["M", "Men"], ["K", "Kote"], ["D", "Dō"], ["T", "Tsuki"]];
export const STRIKE_LABEL: Record<string, string> = { M: "Men", K: "Kote", D: "Dō", T: "Tsuki", H: "Hansoku ippon" };
export const uid = () => Math.random().toString(36).slice(2, 10);
export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Plain-language effect of the buffs/nerfs on one side. */
export function describeSide(r: SideRules): string[] {
  const out: string[] = [];
  if (r.ipponToWin !== 2) out.push(`Needs ${r.ipponToWin} ippon to win`);
  if (r.ipponValue !== 1) out.push(`Each ippon counts ×${r.ipponValue}`);
  if (r.headStart) out.push(`Starts ${r.headStart} ippon up`);
  if (r.halfPoint) out.push("½ ippon up: wins a level bout at time-up");
  if (r.startHansoku) out.push(`Starts with ${r.startHansoku} hansoku`);
  if (r.bannedTargets.length) out.push(`${r.bannedTargets.map((t) => STRIKE_LABEL[t]).join(", ")} doesn't count`);
  if (r.toriketsu) out.push(`${r.toriketsu} ippon will be taken back (toriketsu)`);
  out.push(...r.notes);
  return out;
}

/** Win / draw / win bar. */
export function WinBar({ f, redName, whiteName, compact = false }: { f: Forecast; redName: string; whiteName: string; compact?: boolean }) {
  return (
    <div aria-label={`Estimate: ${redName} ${pct(f.red)}, draw ${pct(f.draw)}, ${whiteName} ${pct(f.white)}`}>
      <div className={`flex overflow-hidden rounded-full border border-line ${compact ? "h-3" : "h-5"}`}>
        <div className="bg-shu transition-all duration-300" style={{ width: pct(f.red) }} />
        <div className="bg-line transition-all duration-300" style={{ width: pct(f.draw) }} />
        <div className="bg-ink transition-all duration-300" style={{ width: pct(f.white) }} />
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span><b className="num text-shu">{pct(f.red)}</b> <span className="text-ink-soft">{redName}</span></span>
        <span className="text-ink-soft">Draw <b className="num text-ink">{pct(f.draw)}</b></span>
        <span><span className="text-ink-soft">{whiteName}</span> <b className="num">{pct(f.white)}</b></span>
      </div>
    </div>
  );
}

export function Stepper({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold uppercase tracking-wider">
      {steps.map((s, i) => (
        <li key={s} className={i === at ? "text-ink" : i < at ? "text-ok" : "text-ink-soft"}>
          <span className="num">{i + 1}.</span> {s}
        </li>
      ))}
    </ol>
  );
}
