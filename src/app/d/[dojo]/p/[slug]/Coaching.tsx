import type { Assessment, BodyMetric, DojoData } from "@/lib/data";
import { can, isCoach } from "@/lib/data";
import { Radar } from "@/components/Radar";
import { addAssessment, addBodyMetrics } from "../../actions";
import { Remarks } from "./Remarks";
import { RETIRED_BODY_METRICS } from "@/lib/engine/stamina";

/** Member assessment area: dimension rating (radar), coach remarks (SQL 31) and physical stats.
 *  Private to the member and to coaches/admins; remarks to the member and BoT and above. */
export function Coaching({ d, memberId, dojo, preset }: { d: DojoData; memberId: string; dojo: string; preset?: string }) {
  const coach = isCoach(d.me);
  // Ratings, like remarks, are written by BoT and above (Sò 2026-12-11).
  const rater = can(d.me, "grade");
  const self = d.me?.memberId === memberId;
  if (!coach && !self) return null;
  const dims = d.rules.coaching.dimensions;
  const mine: Assessment[] = d.assessments.filter((a) => a.memberId === memberId && (coach || a.visibleToMember));
  const latest = mine[mine.length - 1];
  const prev = mine[mine.length - 2];
  const dojoAvg: Record<string, number> = {};
  for (const dim of dims) {
    const latestPer = new Map<string, number>();
    for (const a of d.assessments) if (a.scores[dim] != null) latestPer.set(a.memberId, a.scores[dim]);
    const v = [...latestPer.values()];
    if (v.length) dojoAvg[dim] = v.reduce((x, y) => x + y, 0) / v.length;
  }
  // Push-ups / hayasuburi per minute and the 2.4 km run moved to the stamina log (Sò 2026-12-19).
  const metrics = d.rules.coaching.bodyMetrics.filter((m) => !RETIRED_BODY_METRICS.includes(m.key));
  const body: BodyMetric[] = d.bodyMetrics.filter((b) => b.memberId === memberId);
  const latestMetric = (key: string) => [...body].reverse().find((b) => b.metrics[key] != null);
  const firstMetric = (key: string) => body.find((b) => b.metrics[key] != null);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Dimension rating</h2>
          <p className="text-xs text-ink-soft">Visible to you and the coaching team only. Dimensions are placeholders until the club confirms them.</p>
          {latest ? (
            <Radar axes={dims} series={[
              ...(Object.keys(dojoAvg).length > 1 ? [{ label: "Dojo average", values: dojoAvg, color: "var(--ink-soft)", dashed: true }] : []),
              ...(prev ? [{ label: `Previous (${prev.assessedOn})`, values: prev.scores, color: "var(--gold)", dashed: true }] : []),
              { label: `Latest (${latest.assessedOn})`, values: latest.scores, color: "var(--ai)" },
            ]} />
          ) : (
            <p className="mt-4 text-sm text-ink-soft">No assessment yet.</p>
          )}
        </section>
        <Remarks d={d} memberId={memberId} dojo={dojo} preset={preset} />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h-display px-4 pt-4 text-xl font-semibold">Physical stats</h2>
        <table className="tbl mt-2">
          <thead><tr><th>Measure</th><th className="text-right">Latest</th><th className="text-right">Change since first</th><th className="text-right">Measured</th></tr></thead>
          <tbody>
            {metrics.map((m) => {
              const l = latestMetric(m.key), f = firstMetric(m.key);
              const delta = l && f && l.id !== f.id ? l.metrics[m.key] - f.metrics[m.key] : null;
              const good = delta == null || m.higherIsBetter == null ? null : (delta > 0) === m.higherIsBetter;
              return (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  <td className="num text-right">{l ? `${l.metrics[m.key]} ${m.unit}` : "–"}</td>
                  <td className={`num text-right ${good == null ? "text-ink-soft" : good ? "text-ok" : "text-shu"}`}>{delta == null || delta === 0 ? "–" : `${delta > 0 ? "+" : ""}${+delta.toFixed(1)} ${m.unit}`}</td>
                  <td className="num text-right text-ink-soft">{l?.measuredOn ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {d.mode === "live" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {rater && (
            <details className="card p-4">
              <summary className="cursor-pointer font-semibold">New rating</summary>
              <form action={addAssessment} className="mt-3 space-y-3">
                <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={memberId} />
                <div className="grid grid-cols-2 gap-2">
                  {dims.map((dim) => (
                    <label key={dim} className="text-sm">{dim}<input className="input mt-1" type="number" name={`score:${dim}`} min={1} max={10} step={0.5} defaultValue={latest?.scores[dim] ?? ""} /></label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <input className="input max-w-44" type="date" name="assessedOn" defaultValue={new Date().toISOString().slice(0, 10)} />
                  <label className="flex items-center gap-2"><input type="checkbox" name="private" /> Coaches only</label>
                  <button className="btn btn-primary ml-auto">Save rating</button>
                </div>
              </form>
            </details>
          )}
          <details className="card p-4">
            <summary className="cursor-pointer font-semibold">Add measurements</summary>
            <form action={addBodyMetrics} className="mt-3 space-y-3">
              <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={memberId} />
              <div className="grid grid-cols-2 gap-2">
                {metrics.map((m) => (
                  <label key={m.key} className="text-sm">{m.label} ({m.unit})<input className="input mt-1" type="number" step="any" name={m.key} /></label>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <input className="input max-w-44" type="date" name="measuredOn" defaultValue={new Date().toISOString().slice(0, 10)} />
                <button className="btn btn-primary ml-auto">Save</button>
              </div>
            </form>
          </details>
        </div>
      )}
    </div>
  );
}
