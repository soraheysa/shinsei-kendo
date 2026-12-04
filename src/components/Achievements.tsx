import type { EarnedAchievement, Medal, MetricDef } from "@/lib/engine/achievements";
import type { Tier } from "@/lib/engine/types";

const MEDAL_STYLE: Record<Medal, string> = {
  bronze: "bg-[#c98b5a] text-white",
  silver: "bg-[#9aa3ad] text-white",
  gold: "bg-[#d4a017] text-white",
};
const MEDAL_LABEL: Record<Medal, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold" };

export function MedalDot({ medal, size = "md" }: { medal: Medal | null; size?: "sm" | "md" }) {
  const sz = size === "sm" ? "h-5 w-5 text-[10px]" : "h-9 w-9 text-sm";
  return (
    <span aria-label={medal ? MEDAL_LABEL[medal] : "Not yet"} className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${sz} ${medal ? MEDAL_STYLE[medal] : "border border-dashed border-line text-ink-soft"}`}>
      {medal ? "★" : "·"}
    </span>
  );
}

const tierName = (tiers: Tier[], rank: number) => tiers.find((t) => t.rank === rank)?.name ?? `tier ${rank}`;

/** What it takes to reach a threshold, in words. */
export function needText(metric: MetricDef, lvl: number, tiers: Tier[]): string {
  if (metric.kind === "tier") return `reach ${tierName(tiers, lvl)}`;
  if (metric.kind === "odds") return `win a bet at ×${lvl}+`;
  if (metric.kind === "manual") return "awarded by the board";
  return `${lvl.toLocaleString("en-US")} ${metric.unit}`;
}

/** Text for the value and the next step. */
function progressText(a: EarnedAchievement, tiers: Tier[]): string {
  const m = a.metric;
  if (m.kind === "manual") return a.medal ? "Awarded by the board" : "Awarded by the board";
  if (m.kind === "tier") return a.next == null ? `Reached ${tierName(tiers, a.value)}` : `Best ${tierName(tiers, a.value)} · next: ${tierName(tiers, a.next)}`;
  if (m.kind === "odds") return a.value ? `Best ×${a.value.toFixed(2)}${a.next ? ` · next ×${a.next}` : ""}` : `Win a bet at ×${a.next} or more`;
  const n = (v: number) => v.toLocaleString("en-US");
  return a.next == null ? `${n(a.value)} ${m.unit}` : `${n(a.value)} / ${n(a.next)} ${m.unit}`;
}

export function AchievementGrid({ items, tiers }: { items: EarnedAchievement[]; tiers: Tier[] }) {
  const sorted = [...items].sort((a, b) => (b.medal ? MEDAL_ORDER[b.medal] : 0) - (a.medal ? MEDAL_ORDER[a.medal] : 0));
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((a) => {
        const ranked = a.metric.kind === "tier";
        const pct = a.next == null ? 100 : ranked ? (a.value ? Math.min(100, (a.next / a.value) * 100) : 0) : Math.min(100, (a.value / a.next) * 100);
        const lastDate = a.dates.filter(Boolean).at(-1);
        return (
          <div key={a.def.key} className={`flex items-center gap-3 rounded-xl border border-line p-3 ${a.medal ? "" : "opacity-60"}`}>
            <MedalDot medal={a.medal} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{a.def.name}{a.def.seasonal && <span className="ml-1 text-xs font-normal text-ink-soft">(this season)</span>}{a.medal && <span className="ml-1 text-xs font-normal text-ink-soft">{MEDAL_LABEL[a.medal]}{lastDate ? ` · ${lastDate}` : ""}</span>}</div>
              <div className="text-xs text-ink-soft">{progressText(a, tiers)}</div>
              {a.next != null && a.metric.kind !== "manual" && <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-ai" style={{ width: `${pct}%` }} /></div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const MEDAL_ORDER: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };
