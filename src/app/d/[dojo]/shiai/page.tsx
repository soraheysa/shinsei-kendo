import { lookOf } from "@/lib/skinData";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, isRecorder, loadDojo, standings, titleOf, materialOf } from "@/lib/data";
import { countIppons, decideOutcome } from "@/lib/engine/ippon";
import { Delta, Marks, PlayerLink } from "@/components/ui";
import { confirmMatch, voidMatch } from "../actions";
import { BoutNote } from "./BoutNote";
import { BoutTags, type TagIppon } from "./BoutTags";
import { fmtClock, reduceLive, type LiveEvent } from "@/lib/engine/live";

export default async function ShiaiLog({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const table = standings(d);
  const deltas = new Map<string, number>();
  for (const s of table.values()) for (const h of s.history) if (h.side === "red") deltas.set(h.matchId, h.ratingAfter - h.ratingBefore);
  const name = (id: string) => byId.get(id)?.name ?? id;
  const slug = (id: string) => byId.get(id)?.slug ?? id;
  const isOfficial = isRecorder(d.me);
  // BoT and above add coach notes (remarks, SQL 31) to a bout from here (Sò 2026-12-11).
  const coachNotes = d.mode === "live" && can(d.me, "grade");
  const days = new Map<string, typeof d.matches>();
  for (const m of [...d.matches].reverse()) {
    const list = days.get(m.playedOn) ?? [];
    list.push(m);
    days.set(m.playedOn, list);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-4xl font-semibold">Shiai log</h1>
          <p className="mt-2 text-ink-soft">Red is listed first. Circled marks (Ⓜ) are the first ippon of the bout.</p>
        </div>
        <div className="flex gap-2">
          {(d.mode === "demo" || isOfficial) && <Link href={`/d/${dojo}/shiai/live`} className="btn btn-primary">{d.mode === "demo" ? "Try the live recorder" : "Live recorder"}</Link>}
          {d.mode === "live" && isOfficial && <Link href={`/d/${dojo}/shiai/new`} className="btn">Back-fill a bout</Link>}
        </div>
      </div>

      {(() => {
        const up = d.challenges.filter((c) => c.status === "accepted" || c.status === "live");
        return up.length > 0 && (
          <Link href={`/d/${dojo}/challenges`} className="card press flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Upcoming challenge bouts</div>
              <div className="mt-1 text-sm">{up.slice(0, 3).map((c) => `${name(c.challenger)} vs ${name(c.opponent)}`).join(" · ")}{up.length > 3 ? ` +${up.length - 3} more` : ""}</div>
            </div>
            <span className="btn">Bet or start →</span>
          </Link>
        );
      })()}

      {d.pending.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Waiting for confirmation</h2>
          <table className="tbl mt-2">
            <tbody>
              {d.pending.map((m) => {
                const canConfirm = isOfficial;
                return (
                  <tr key={m.id}>
                    <td className="num text-ink-soft">{m.playedOn}</td>
                    <td className="text-shu">{name(m.red)}</td><td><Marks marks={m.redMarks} side="red" /></td>
                    <td className="text-ink-soft">vs</td>
                    <td><Marks marks={m.whiteMarks} side="white" /></td><td>{name(m.white)}</td>
                    <td className="num text-ink-soft">{m.bet ? `${m.bet} ${d.dojo.currency}` : ""}</td>
                    <td className="text-right">
                      {canConfirm && (
                        <form action={confirmMatch} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={m.id} /><button className="btn btn-primary py-1 text-xs">Confirm</button></form>
                      )}{" "}
                      {isOfficial && (
                        <form action={voidMatch} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={m.id} /><button className="btn py-1 text-xs">Void</button></form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {[...days.entries()].map(([day, list]) => (
        <section key={day} className="card overflow-x-auto">
          <h2 className="px-4 pt-4 text-sm font-semibold uppercase tracking-wider text-ink-soft">
            {new Date(day + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {list.length} bouts
          </h2>
          <table className="tbl mt-1">
            <tbody>
              {list.map((m) => {
                const o = decideOutcome(countIppons(m.redMarks), countIppons(m.whiteMarks));
                const dr = deltas.get(m.id) ?? 0;
                // Live-recorded bouts carry an event log; BoT and above confirm its tags (Sò 2026-12-19).
                const log = coachNotes ? (d.events[m.id] as LiveEvent[] | undefined) : undefined;
                const tagSt = log?.length ? reduceLive(log, Date.now()) : null;
                return (
                  <tr key={m.id}>
                    <td className="w-1/4"><span className={o === "red" ? "font-bold" : ""}><PlayerLink dojo={dojo} slug={slug(m.red)} name={name(m.red)} title={titleOf(d, m.red)} badge={materialOf(d, m.red)} look={lookOf(d, m.red)} /></span></td>
                    <td className="text-right"><Marks marks={m.redMarks} side="red" /></td>
                    <td className="text-center text-xs text-ink-soft">{o === "draw" ? "draw" : "vs"}{coachNotes && <div className="mt-1 whitespace-nowrap"><BoutNote dojo={dojo} matchId={m.id} red={name(m.red)} white={name(m.white)} label={`${name(m.red)} vs ${name(m.white)} · ${day}`} /></div>}{tagSt && <div className="mt-1 whitespace-nowrap"><BoutTags dojo={dojo} matchId={m.id} label={`${name(m.red)} vs ${name(m.white)} · ${day}`} names={{ red: name(m.red), white: name(m.white) }}
                      start={{ red: tagSt.kamaeLog.find((k) => k.side === "red" && k.at === 0)?.kamae ?? null, white: tagSt.kamaeLog.find((k) => k.side === "white" && k.at === 0)?.kamae ?? null }}
                      ippons={tagSt.ippons.filter((i) => !i.auto).map((i): TagIppon => ({ id: i.id, side: i.side, target: i.target as TagIppon["target"], clock: fmtClock(i.at), technique: i.technique, detail: i.detail, kamae: i.kamae, oppKamae: i.oppKamae }))}
                      techniques={d.rules.recorder.techniquesByTarget ?? {}} confirmed={!!tagSt.tagsConfirmedBy} /></div>}</td>
                    <td><Marks marks={m.whiteMarks} side="white" /></td>
                    <td className="w-1/4 text-right"><span className={o === "white" ? "font-bold" : ""}><PlayerLink dojo={dojo} slug={slug(m.white)} name={name(m.white)} title={titleOf(d, m.white)} badge={materialOf(d, m.white)} look={lookOf(d, m.white)} /></span></td>
                    <td className="num text-right text-ink-soft">{m.durationSec != null ? `${m.durationSec}s${m.encho ? " E" : ""}` : ""}</td>
                    <td className="text-right text-xs">red <Delta v={dr} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
