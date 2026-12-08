import { notFound } from "next/navigation";
import Link from "next/link";
import { can, isAdmin, isListed, isOfficial, levelLabel, loadDojo, rentedPeriods } from "@/lib/data";
import { Notice } from "@/components/ui";
import { BoguRow } from "../../shc-forms";

export default async function BoguAdmin({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ show?: string }> }) {
  const { dojo } = await params;
  const { show } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isOfficial(d.me)) return <Notice tone="warn">Board members and above only.</Notice>;
  const canEdit = d.mode === "live" && (isAdmin(d.me) || can(d.me, "grade"));
  const all = d.members.filter((m) => isListed(m)).sort((a, b) => Number(b.bogu) - Number(a.bogu) || a.name.localeCompare(b.name));
  const list = show === "bogu" ? all.filter((m) => m.bogu) : show === "none" ? all.filter((m) => !m.bogu) : all;
  const fees = d.rules.shc.boguRent ?? [100, 300];
  return (
    <div className="space-y-4">
      <div>
        <Link className="text-sm underline text-ink-soft" href={`/d/${dojo}/admin`}>← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Bogu status</h1>
        <p className="text-ink-soft">
          Who fights in bogu. Bogu members can challenge, be challenged and get semester income. Turning bogu on for a non-shiaisha makes them shiaisha, and off makes a shiaisha non-shiaisha; board, admin and owner keep their level.
          “Since” is when they first got bogu: it opens bogu rental ({fees.map((f) => f.toLocaleString("en-US")).join(" then ")} {d.dojo.currency}) for {fees.length} semesters.
          {!canEdit && " Only the owner, admins and the Board of Training can change it."}
        </p>
      </div>
      <div className="flex gap-2 text-sm">
        {[["", `All (${all.length})`], ["bogu", `Bogu (${all.filter((m) => m.bogu).length})`], ["none", `No bogu (${all.filter((m) => !m.bogu).length})`]].map(([k, l]) => (
          <Link key={k} className={`btn py-1 ${(show ?? "") === k ? "btn-primary" : ""}`} href={`/d/${dojo}/admin/bogu${k ? `?show=${k}` : ""}`}>{l}</Link>
        ))}
      </div>
      <section className="card pb-1">
        {list.map((m) => {
          const r = rentedPeriods(d, m.id).length;
          return <BoguRow key={m.id + String(m.bogu) + (m.boguSince ?? "")} dojo={dojo} canEdit={canEdit} m={{ id: m.id, name: m.name, level: levelLabel(m.role), bogu: !!m.bogu, since: m.boguSince ?? null, rentals: r ? `${r} rental${r > 1 ? "s" : ""}` : "" }} />;
        })}
      </section>
    </div>
  );
}
