import Link from "next/link";
import { notFound } from "next/navigation";
import { can, loadDojo } from "@/lib/data";
import { supabaseService } from "@/lib/supabase/server";
import { Notice } from "@/components/ui";
import { MarketEditor, type Row } from "./MarketEditor";

export default async function MarketAdmin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!can(d.me, "grant_shc")) return <Notice tone="warn">Only the owner, admins, EMB and BoA can edit the market.</Notice>;
  if (d.mode !== "live") return <Notice>The market editor opens once the database is connected.</Notice>;
  // All items, including hidden ones.
  const { data } = await supabaseService().from("shop_items").select("id, category, name, description, price, unit, stock, active, sort").eq("dojo_id", d.dojo.id).order("sort").order("name");
  // Skins (and card packs later) are managed in the Creative studio.
  const rows = (data ?? []).filter((r) => r.category !== "skin" && r.category !== "card_pack");
  return (
    <div className="space-y-5">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Market items &amp; prices</h1>
        <p className="text-ink-soft">Set prices, add items, and hide ones you don&apos;t sell. Changes show in the <Link className="underline" href={`/d/${dojo}/shop`}>market</Link> right away. Skins are priced in the <Link className="underline" href={`/d/${dojo}/creative`}>Creative studio</Link>.</p>
      </div>
      <section className="card p-4">
        <MarketEditor dojo={dojo} currency={d.dojo.currency} initial={rows as Row[]} />
      </section>
    </div>
  );
}
