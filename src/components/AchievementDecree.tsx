"use client";
import { useEffect, useState } from "react";
import { claimAchievements, dismissDecree, type Decree } from "@/app/d/[dojo]/actions";
import { tsubaClip } from "@/lib/tsuba";
import { KobanIcon } from "./Koban";

const MEDAL = {
  1: { name: "Bronze", kanji: "銅", face: "radial-gradient(circle at 35% 30%, #f3c9a0, #c98b5a 45%, #7d4a26)" },
  2: { name: "Silver", kanji: "銀", face: "radial-gradient(circle at 35% 30%, #ffffff, #b9c0c8 45%, #6c747d)" },
  3: { name: "Gold", kanji: "金", face: "radial-gradient(circle at 35% 30%, #fff4c2, #e2b13c 45%, #8a6312)" },
} as const;
// Only these characters are fetched from the calligraphy font.
const FONT = "https://fonts.googleapis.com/css2?family=Yuji+Syuku&display=swap&text=" + encodeURIComponent("褒賞状黎福成倫金銀銅");

/** The achievement medal: a ribbon and a struck disc with 金 / 銀 / 銅. */
export function DecreeMedal({ medal }: { medal: 1 | 2 | 3 }) {
  const m = MEDAL[medal];
  return (
    <div className="decree-medal relative mx-auto h-[104px] w-[84px]" aria-hidden>
      <span className="absolute left-[18px] top-0 h-[46px] w-[22px] origin-top -rotate-[14deg] bg-[#B52025] [clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]" />
      <span className="absolute right-[18px] top-0 h-[46px] w-[22px] origin-top rotate-[14deg] bg-[#7a0d16] [clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]" />
      <span className="absolute bottom-0 left-1/2 grid h-[70px] w-[70px] -translate-x-1/2 place-items-center rounded-full shadow-[0_4px_10px_rgb(0_0_0/.35),inset_0_0_0_3px_rgb(255_255_255/.35),inset_0_-4px_8px_rgb(0_0_0/.25)]" style={{ background: m.face }}>
        <span className="decree-script text-[34px] leading-none text-[#3b2a10]/85 [text-shadow:0_1px_0_rgb(255_255_255/.5)]">{m.kanji}</span>
      </span>
    </div>
  );
}

/** One decree: a tsuba-shaped edict on washi, signed 黎福成倫 with the RMIT 新生 seal stamped over the signature. */
export function DecreeCard({ d, onAccept, busy }: { d: Decree; onAccept?: () => void; busy?: boolean }) {
  const medal = MEDAL[d.medal];
  return (
    <div className="decree" style={{ clipPath: tsubaClip(22, 14) }}>
      <div className="decree-paper" style={{ clipPath: tsubaClip(20, 12) }}>
        <div className="decree-border" style={{ clipPath: tsubaClip(16, 10) }}>
          <div className="decree-inner" style={{ clipPath: tsubaClip(15, 9) }}>
            <div className="decree-script text-center text-[2.1rem] leading-none tracking-[.35em] text-[#8e1b1f]">褒賞状</div>
            <div className="mt-1 text-center text-[.65rem] font-semibold uppercase tracking-[.3em] text-[#7a5c1c]">Decree of honour</div>
            <div className="decree-rule" aria-hidden />
            <DecreeMedal medal={d.medal} />
            <h2 className="h-display mt-3 text-center text-2xl font-semibold text-[#1b1a17]">{d.name}</h2>
            <div className="text-center text-xs uppercase tracking-[.2em] text-[#7a5c1c]">{medal.name} · {d.group}</div>
            <p className="mx-auto mt-3 max-w-[30ch] text-center text-[.95rem] leading-relaxed text-[#2b2620]">
              {(d.message || `By order of the RMIT Shinsei Kendo Club, ${d.member} is hereby honoured for ${d.feat}. Congratulations, and keep swinging!`)
                .split(d.member).map((part, i) => <span key={i}>{i > 0 && <b>{d.member}</b>}{part}</span>)}
            </p>
            {d.reward > 0 && (
              <p className="mx-auto mt-3 w-fit rounded-full border border-[#d9b24a] bg-[#fff6d6] px-3 py-1 text-sm font-semibold text-[#5b4410]">
                <KobanIcon /> +{d.reward.toLocaleString("en-US")} {d.currency} reward, sent to your wallet
              </p>
            )}
            <div className="mt-2 flex items-end justify-between gap-3">
              {onAccept ? <button className="btn btn-primary mb-1" onClick={onAccept} disabled={busy} autoFocus>{busy ? "…" : "Accept with honour"}</button> : <span />}
              {/* Sò's signature, with the RMIT 新生 seal stamped over it (Sò, 2026-12-04). */}
              <span className="decree-sign" role="img" aria-label="Signed 黎福成倫, stamped with the RMIT Shinsei seal">
                <span className="decree-script decree-signature">黎福成倫</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/stamp.svg" alt="" className="decree-stamp" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shows each new achievement decree once, on the next visit after it was earned. */
export function AchievementDecree({ dojo }: { dojo: string }) {
  const [queue, setQueue] = useState<Decree[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; claimAchievements(dojo).then((q) => { if (live) setQueue(q); }).catch(() => {}); return () => { live = false; }; }, [dojo]);
  const d = queue[0];
  if (!d) return null;
  const accept = async () => { setBusy(true); await dismissDecree(dojo, d.id).catch(() => {}); setBusy(false); setQueue((q) => q.slice(1)); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Achievement unlocked: ${d.name}`}>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href={FONT} precedence="default" />
      <div key={d.id} className="decree-in w-[min(92vw,26rem)]">
        <DecreeCard d={d} onAccept={accept} busy={busy} />
        {queue.length > 1 && <p className="mt-2 text-center text-xs text-white/80">{queue.length - 1} more to open</p>}
      </div>
    </div>
  );
}
