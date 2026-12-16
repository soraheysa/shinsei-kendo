import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, loadDojo } from "@/lib/data";
import { parseDoc, termsOf } from "@/lib/charter";
import { TermsDoc } from "@/components/TermsDoc";

export const metadata: Metadata = { title: "Terms & Club Charter" };

/** App terms + full Club Charter (Sò 2026-12-16). Public: linked from the join form and the footer. Edited at admin/terms. */
export default async function Terms({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const t = termsOf(d.rules.terms);
  const articles = parseDoc(t.charterMd).flatMap((b) => (b.kind === "h2" ? [{ id: b.id ?? "", text: b.text }] : []));
  return (
    <article className="mx-auto max-w-3xl space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">Terms &amp; Conditions</h1>
          <p className="text-sm text-ink-soft">Part 1 covers using the Shinsei Challengers app. Part 2 is the Club Charter, which every member agrees to.</p>
          {t.updatedAt && <p className="text-xs text-ink-soft">Last updated {t.updatedAt.slice(0, 10)}</p>}
        </div>
        {isAdmin(d.me) && <Link href={`/d/${dojo}/admin/terms`} className="btn py-1 text-xs">Edit</Link>}
      </header>

      <section className="card space-y-3 p-5">
        <h2 id="app-terms" className="scroll-mt-24 text-lg font-bold">Part 1 · Using the app</h2>
        <TermsDoc md={t.appMd} />
      </section>

      <section id="charter" className="scroll-mt-24 space-y-3 pt-4">
        <div className="card space-y-1 p-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Part 2 · Club Charter</p>
          <h2 className="text-xl font-bold">{t.meta.title}</h2>
          <p className="text-sm text-ink-soft">{t.meta.titleVi}</p>
          <p className="text-xs text-ink-soft">Version {t.meta.version} · {t.meta.status} · Effective {t.meta.effective}</p>
        </div>
        {articles.length > 1 && (
          <nav aria-label="Charter articles" className="flex flex-wrap gap-2 text-xs">
            {articles.map((a) => <a key={a.id} href={`#${a.id}`} className="rounded-full border border-line px-2.5 py-1 hover:bg-black/5">{a.text.split(" – ")[0]}</a>)}
          </nav>
        )}
        <TermsDoc md={t.charterMd} />
      </section>
    </article>
  );
}
