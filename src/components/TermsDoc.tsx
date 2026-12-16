import { parseDoc, type Block } from "@/lib/charter";

/** Renders the Terms/Charter markdown subset (see lib/charter.ts). No hooks, so server and client can use it. */
export function TermsDoc({ md }: { md: string }) {
  const blocks: Block[] = parseDoc(md);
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
