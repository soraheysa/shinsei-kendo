import { notFound } from "next/navigation";
import { countedGrade, isListed, loadDojo, standings } from "@/lib/data";
import { plateFor } from "@/lib/plateData";
import { GuildPlate, MaterialBadge } from "@/components/GuildPlate";
import { BOARD_FRAME, MATERIALS, materialFor, type Material } from "@/lib/engine/plates";

const ORDER: Material[] = ["celestial", "platinum", "gold", "silver", "bronze", "ceramic", "wood"];

export default async function Guild({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const st = standings(d);
  const plates = d.members.filter((m) => isListed(m))
    .map((m) => plateFor(d, m.id, st)!)
    .sort((a, b) => ORDER.indexOf(a.material) - ORDER.indexOf(b.material) || (b.frame?.rank ?? 0) - (a.frame?.rank ?? 0) || (b.elo ?? 0) - (a.elo ?? 0));
  const counts = new Map<Material, number>();
  for (const m of d.members.filter((x) => isListed(x))) { const g = countedGrade(m); const k = materialFor(g.grade, g.dan); counts.set(k, (counts.get(k) ?? 0) + 1); }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Guild Hall</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">Every member&apos;s plate. The material shows the grade, and a moving border in the board&apos;s colour marks a board seat: one glint for a member, two brighter glints for a deputy or CFO, and gold bands with a glow for a head.</p>
      </div>
      <section className="card flex flex-wrap gap-x-5 gap-y-2 p-4 text-sm">
        {ORDER.map((k) => <span key={k} className="flex items-center gap-1.5"><MaterialBadge material={k} /> <b>{MATERIALS[k].label}</b> <span className="text-ink-soft">{MATERIALS[k].grades} · {counts.get(k) ?? 0}</span></span>)}
        <span className="w-full" />
        {Object.values(BOARD_FRAME).map((b) => <span key={b.label} className="flex items-center gap-1.5"><span className="inline-block h-3 w-6 rounded-sm" style={{ background: b.color }} /> {b.label} border</span>)}
      </section>
      <div className="grid grid-cols-1 justify-items-center gap-3 min-[360px]:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {plates.map((p) => <GuildPlate key={p.slug} p={p} dojo={dojo} />)}
      </div>
    </div>
  );
}
