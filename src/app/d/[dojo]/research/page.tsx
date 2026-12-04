import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { replay } from "@/lib/engine/replay";
import type { RuleSet } from "@/lib/engine/types";

/** Model evaluation playground: how well does the rating predict the next bout? */
export default async function Research({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { dojo } = await params;
  const q = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const num = (k: string, def: number) => (q[k] != null && q[k] !== "" && Number.isFinite(Number(q[k])) ? Number(q[k]) : def);
  const e = d.rules.elo;
  const rules: RuleSet = {
    ...d.rules,
    elo: { ...e, scale: num("scale", e.scale), kNumerator: num("kNum", e.kNumerator), kOffset: num("kOff", e.kOffset), kFloor: num("kFloor", e.kFloor), timeWeight: num("tw", e.timeWeight), regulationSec: num("tmax", e.regulationSec) },
  };
  const useIppon = q.ippon !== "off";
  if (!useIppon) rules.elo.ipponFactor = { win20: 1, win21: 1, win10: 1, winOther: 1, draw11: 1, draw00: 1 };
  const seeded = q.seed !== "flat";
  const players = d.members.filter((m) => !m.isBank).map((m) => ({ id: m.id, name: m.name, startShc: 0, startRating: seeded ? m.startRating ?? undefined : undefined }));
  const table = replay(players, d.matches, rules);

  // Evaluate predictions from the red side of each bout (each bout counted once).
  let brier = 0, logloss = 0, correct = 0, decisive = 0, n = 0;
  for (const s of table.values()) for (const h of s.history) {
    if (h.side !== "red") continue;
    const y = h.result === "W" ? 1 : h.result === "D" ? 0.5 : 0;
    const p = Math.min(Math.max(h.expected, 1e-6), 1 - 1e-6);
    brier += (p - y) ** 2;
    logloss += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
    if (y !== 0.5) { decisive++; if ((p > 0.5 && y === 1) || (p < 0.5 && y === 0)) correct++; }
    n++;
  }
  const field = (name: string, label: string, val: number, step = "any") => (
    <label className="text-sm">{label}<input className="input mt-1" name={name} type="number" step={step} defaultValue={val} /></label>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Research lab</h1>
        <p className="mt-2 max-w-3xl text-ink-soft">
          Replays all {d.matches.length} bouts with the parameters below and scores how well the pre-bout win probability predicted the result.
          Lower Brier and log-loss are better; 0.25 Brier equals a coin flip. Use it to tune the Kendo Elo or compare variants for a thesis.
        </p>
      </div>
      <form className="card grid gap-3 p-4 sm:grid-cols-4">
        {field("scale", "Scale (400)", rules.elo.scale)}
        {field("kNum", "K numerator (800)", rules.elo.kNumerator)}
        {field("kOff", "K offset (20)", rules.elo.kOffset)}
        {field("kFloor", "K floor (10)", rules.elo.kFloor)}
        {field("tw", "Time weight W (0.5)", rules.elo.timeWeight)}
        {field("tmax", "Regulation seconds", rules.elo.regulationSec, "1")}
        <label className="text-sm">Ippon factor<select name="ippon" className="input mt-1" defaultValue={useIppon ? "on" : "off"}><option value="on">On</option><option value="off">Off (plain Elo)</option></select></label>
        <label className="text-sm">Starting ratings<select name="seed" className="input mt-1" defaultValue={seeded ? "seeded" : "flat"}><option value="seeded">Seeded from legacy points</option><option value="flat">Everyone at {e.defaultRating}</option></select></label>
        <button className="btn btn-primary justify-center sm:col-span-4">Replay</button>
      </form>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4"><div className="text-xs uppercase tracking-wider text-ink-soft">Brier score</div><div className="num text-2xl font-semibold">{(brier / n).toFixed(4)}</div></div>
        <div className="card p-4"><div className="text-xs uppercase tracking-wider text-ink-soft">Log-loss</div><div className="num text-2xl font-semibold">{(logloss / n).toFixed(4)}</div></div>
        <div className="card p-4"><div className="text-xs uppercase tracking-wider text-ink-soft">Favourite won</div><div className="num text-2xl font-semibold">{Math.round((correct / Math.max(decisive, 1)) * 100)}%</div><div className="text-xs text-ink-soft">of {decisive} decisive bouts</div></div>
        <div className="card p-4"><div className="text-xs uppercase tracking-wider text-ink-soft">Bouts</div><div className="num text-2xl font-semibold">{n}</div></div>
      </div>
      <section className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Player</th><th className="text-right">Rating</th><th>Tier</th><th className="text-right">Bouts</th></tr></thead>
          <tbody>{[...table.values()].sort((a, b) => b.rating - a.rating).map((s) => (
            <tr key={s.id}><td>{s.name}</td><td className="num text-right">{s.rating.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td><td>{s.tier.name}</td><td className="num text-right">{s.matches}</td></tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}
