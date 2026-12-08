import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { SKIN_SPECS, fmtBytes, skinRules, exampleFileName } from "@/lib/engine/skins";

/** The file spec for every skin type, with template downloads (Sò, 2026-12-08). Printable. */
export default async function SkinSpec({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const pct = Math.round(skinRules((d.rules as { skins?: Partial<{ creatorShare: number }> }).skins).creatorShare * 100);
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/creative`} className="text-sm underline">← Creative studio</Link>
        <h1 className="h-display text-4xl font-semibold">Skin file spec</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">Follow this exactly: the app checks every file when you send it and refuses one that doesn&apos;t fit. Download the template for your skin type, draw on its ARTWORK layer, delete the GUIDES layer, and export.</p>
      </div>
      <section className="card space-y-2 p-4 text-sm">
        <h2 className="h-display text-xl font-semibold">Rules for every file</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>File name: <code className="rounded bg-black/5 px-1">type_skin-name_yourhandle_v1.ext</code>, lower case, hyphens between words, no spaces. Example: <code className="rounded bg-black/5 px-1">{exampleFileName("plate", "Crimson Dawn", "so", "png")}</code>. Bump <code>v2</code>, <code>v3</code> when you resend.</li>
          <li>Exact pixel size and format per type (below). sRGB colour.</li>
          <li>SVG files: no scripts, event handlers, outside links, fonts or images from the web. Convert text to outlines and embed everything.</li>
          <li>Your own work only. No logos or characters you don&apos;t have rights to, nothing offensive. The club keeps the right to sell approved skins in the market.</li>
          <li>Approved entries earn the quest reward, then {pct}% of every sale once published. You get your own copy free.</li>
        </ul>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {SKIN_SPECS.map((s) => (
          <section key={s.key} id={s.key} className="card space-y-2 p-4">
            <h2 className="h-display text-xl font-semibold">{s.icon} {s.label}</h2>
            <p className="text-sm text-ink-soft">{s.shows}</p>
            {s.input === "file" ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-ink-soft">Format</dt><dd>{s.formats!.map((f) => f.toUpperCase()).join(" or ")}</dd>
                <dt className="text-ink-soft">Size</dt><dd className="num">{s.width} × {s.height} px</dd>
                <dt className="text-ink-soft">Max file</dt><dd>{fmtBytes(s.maxBytes!)}</dd>
                <dt className="text-ink-soft">Background</dt><dd>{s.transparent ? "Transparent" : "Full bleed"}</dd>
              </dl>
            ) : <p className="text-sm"><b>No file:</b> pick the colours in the entry form. The app shows a live preview and checks contrast.</p>}
            <ul className="list-inside list-disc text-sm">{s.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            {s.input === "file" && <a className="btn py-1 text-xs" href={`/d/${dojo}/creative/template/${s.key}`} download>Download SVG template</a>}
          </section>
        ))}
      </div>
      <p className="text-xs text-ink-soft">Digital TCG card packs will get their own spec when they open.</p>
    </div>
  );
}
