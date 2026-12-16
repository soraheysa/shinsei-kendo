import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, loadDojo } from "@/lib/data";
import { termsOf } from "@/lib/charter";
import { Notice } from "@/components/ui";
import { TermsEditor } from "./Editor";

/** Edit the public Terms & Charter page (Sò 2026-12-16): owner/admin, stored in dojos.rules.terms, no SQL. */
export default async function TermsAdmin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isAdmin(d.me)) return <Notice tone="warn">Only the owner and admins edit the Terms &amp; Charter.</Notice>;
  const t = termsOf(d.rules.terms);
  const who = t.updatedBy ? d.members.find((m) => m.id === t.updatedBy)?.name ?? t.updatedBy : null;
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Terms &amp; Charter</h1>
        <p className="max-w-3xl text-ink-soft">
          The text on the public <Link className="underline" href={`/d/${dojo}/terms`}>Terms &amp; Charter page</Link>, which members agree to when they join.
          Saving changes it right away. When the Charter is amended, update the version and effective date too.
        </p>
        {t.updatedAt && <p className="mt-1 text-xs text-ink-soft">Last saved {t.updatedAt.slice(0, 16).replace("T", " ")} UTC{who ? ` by ${who}` : ""}.</p>}
      </div>
      {d.mode !== "live" && <Notice>Preview: saving works once the database is connected.</Notice>}
      <TermsEditor dojo={dojo} appMd={t.appMd} charterMd={t.charterMd} meta={t.meta} custom={!!d.rules.terms} />
    </div>
  );
}
