import { notFound } from "next/navigation";
import { isListed, loadDojo, standings } from "@/lib/data";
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
  for (const m of d.members.filter((x) => isListed(x))) { const k = materialFor(m.grade, m.dan); counts.set(k, (counts.get(k) ?? 0) + 1); }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Guild Hall</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">Every member&apos;s plate. The material shows the grade, and a coloured border marks a board seat: one line for a member, a double line for a deputy or CFO, and an ornate border for a head.</p>
      </div>
      <section className="card flex flex-wrap gap-x-5 gap-y-2 p-4 text-sm">
        {ORDER.map((k) => <span key={k} className="flex items-center gap-1.5"><MaterialBadge material={k} /> <b>{MATERIALS[k].label}</b> <span className="text-ink-soft">{MATERIALS[k].grades} · {counts.get(k) ?? 0}</span></span>)}
        <span className="w-full" />
        {Object.values(BOARD_FRAME).map((b) => <span key={b.label} className="flex items-center gap-1.5"><span className="inline-block h-3 w-6 rounded-sm" style={{ background: b.color }} /> {b.label} border</span>)}
      </section>
      <div className="grid justify-items-center gap-5 [&>*]:w-full sm:grid-cols-2 xl:grid-cols-3">
        {plates.map((p) => <GuildPlate key={p.slug} p={p} dojo={dojo} />)}
      </div>
    </div>
  );
}
