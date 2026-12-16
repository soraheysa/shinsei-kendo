import type { Metadata } from "next";
import { APP_TERMS_MD, CHARTER_MD, CHARTER_META, parseDoc, type Block } from "@/lib/charter";

export const metadata: Metadata = { title: "Terms & Club Charter" };

function Doc({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h2": return <h2 key={i} id={b.id} className="scroll-mt-24 pt-6 text-xl font-bold">{b.text}</h2>;
          case "h3": return <h3 key={i} className="pt-3 text-base font-semibold">{b.text}</h3>;
          case "h4": return <h4 key={i} className="pt-1 text-sm font-semibold text-ink-soft">{b.text}</h4>;
          case "p": return <p key={i} className="text-sm leading-relaxed">{b.text}</p>;
          case "ul": return (
            <ul key={i} className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {b.items.map((it, j) => (
                <li key={j}>
                  {it.text}
                  {it.sub.length > 0 && <ul className="mt-1 list-[circle] space-y-1 pl-5">{it.sub.map((s, k) => <li key={k}>{s}</li>)}</ul>}
                </li>
              ))}
            </ul>
          );
        }
      })}
    </>
  );
}

/** App terms + full Club Charter (Sò 2026-12-16). Public: linked from the join form and the footer. */
export default function Terms() {
  const charter = parseDoc(CHARTER_MD);
  const articles = charter.flatMap((b) => (b.kind === "h2" ? [{ id: b.id ?? "", text: b.text }] : []));
  return (
    <article className="mx-auto max-w-3xl space-y-3">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Terms &amp; Conditions</h1>
        <p className="text-sm text-ink-soft">Part 1 covers using the Shinsei Challengers app. Part 2 is the Club Charter, which every member agrees to.</p>
      </header>

      <section className="card space-y-3 p-5">
        <h2 id="app-terms" className="scroll-mt-24 text-lg font-bold">Part 1 · Using the app</h2>
        <Doc blocks={parseDoc(APP_TERMS_MD)} />
      </section>

      <section id="charter" className="scroll-mt-24 space-y-3 pt-4">
        <div className="card space-y-1 p-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Part 2 · Club Charter</p>
          <h2 className="text-xl font-bold">{CHARTER_META.title}</h2>
          <p className="text-sm text-ink-soft">{CHARTER_META.titleVi}</p>
          <p className="text-xs text-ink-soft">Version {CHARTER_META.version} · {CHARTER_META.status} · Effective {CHARTER_META.effective}</p>
        </div>
        <nav aria-label="Charter articles" className="flex flex-wrap gap-2 text-xs">
          {articles.map((a) => <a key={a.id} href={`#${a.id}`} className="rounded-full border border-line px-2.5 py-1 hover:bg-black/5">{a.text.split(" – ")[0]}</a>)}
        </nav>
        <Doc blocks={charter} />
      </section>
    </article>
  );
}
