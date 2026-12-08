import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, loadDojo } from "@/lib/data";
import { modifierCatalog } from "@/lib/engine/modifiers";
import { Notice } from "@/components/ui";
import { ModifierEditor } from "./Editor";

export default async function ModifiersPage({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isAdmin(d.me)) return <Notice tone="warn">Only the owner and admins edit buffs and nerfs.</Notice>;
  const cat = modifierCatalog(d.rules);
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Buffs &amp; nerfs</h1>
        <p className="max-w-3xl text-ink-soft">What each buff and nerf does in a bout, and which ones can be combined. The live recorder scores these rules automatically; notes are shown to the shinpan. Changes apply to new bouts; past bouts keep the rules they were played with.</p>
      </div>
      {d.mode !== "live" && <Notice>Preview: saving works once the database is connected.</Notice>}
      <ModifierEditor key={JSON.stringify(cat)} dojo={dojo} initial={cat.defs} groups={cat.groups} />
    </div>
  );
}
