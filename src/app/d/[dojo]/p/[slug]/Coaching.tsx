import type { Assessment, BodyMetric, DojoData } from "@/lib/data";
import { isCoach } from "@/lib/data";
import { Radar } from "@/components/Radar";
import { addAssessment, addBodyMetrics } from "../../actions";

/** Coach assessments (radar + remarks) and physical stats. Private to the
 *  member and to coaches/admins. */
export function Coaching({ d, memberId, dojo }: { d: DojoData; memberId: string; dojo: string }) {
  const coach = isCoach(d.me?.role);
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
  const body: BodyMetric[] = d.bodyMetrics.filter((b) => b.memberId === memberId);
  const latestMetric = (key: string) => [...body].reverse().find((b) => b.metrics[key] != null);
  const firstMetric = (key: string) => body.find((b) => b.metrics[key] != null);
  const byId = new Map(d.members.map((m) => [m.id, m.name]));

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Coach assessment</h2>
          <p className="text-xs text-ink-soft">Visible to you and the coaching team only.</p>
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
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Coach remarks</h2>
          <div className="mt-3 space-y-3">
            {[...mine].reverse().filter((a) => a.remark).map((a) => (
              <blockquote key={a.id} className="border-l-2 border-ai pl-3 text-sm">
                <p className="whitespace-pre-wrap">{a.remark}</p>
                <footer className="mt-1 text-xs text-ink-soft">{a.coachId ? byId.get(a.coachId) : "Coach"} · {a.assessedOn}{!a.visibleToMember && " · coaches only"}</footer>
              </blockquote>
            ))}
            {!mine.some((a) => a.remark) && <p className="text-sm text-ink-soft">No remarks yet.</p>}
          </div>
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h-display px-4 pt-4 text-xl font-semibold">Physical stats</h2>
        <table className="tbl mt-2">
          <thead><tr><th>Measure</th><th className="text-right">Latest</th><th className="text-right">Change since first</th><th className="text-right">Measured</th></tr></thead>
          <tbody>
            {d.rules.coaching.bodyMetrics.map((m) => {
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
          {coach && (
            <details className="card p-4">
              <summary className="cursor-pointer font-semibold">New assessment</summary>
              <form action={addAssessment} className="mt-3 space-y-3">
                <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={memberId} />
                <div className="grid grid-cols-2 gap-2">
                  {dims.map((dim) => (
                    <label key={dim} className="text-sm">{dim}<input className="input mt-1" type="number" name={`score:${dim}`} min={1} max={10} step={0.5} defaultValue={latest?.scores[dim] ?? ""} /></label>
                  ))}
                </div>
                <label className="block text-sm">Remark<textarea name="remark" className="input mt-1" rows={3} placeholder="Strengths, what to work on, next focus" /></label>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <input className="input max-w-44" type="date" name="assessedOn" defaultValue={new Date().toISOString().slice(0, 10)} />
                  <label className="flex items-center gap-2"><input type="checkbox" name="private" /> Coaches only</label>
                  <button className="btn btn-primary ml-auto">Save assessment</button>
                </div>
              </form>
            </details>
          )}
          <details className="card p-4">
            <summary className="cursor-pointer font-semibold">Add measurements</summary>
            <form action={addBodyMetrics} className="mt-3 space-y-3">
              <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={memberId} />
              <div className="grid grid-cols-2 gap-2">
                {d.rules.coaching.bodyMetrics.map((m) => (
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
