/* eslint-disable @next/next/no-img-element */
import { nameGradient, onColor, skinSpec, THEME_TOKENS, type ThemeMeta } from "@/lib/engine/skins";
import { tsubaClip } from "@/lib/tsuba";

/** A small preview of a skin, by type: used in the market, the locker and the Creative studio. */
export function SkinPreview({ type, url, meta, name = "Your name" }: { type: string; url?: string | null; meta?: Record<string, unknown> | null; name?: string }) {
  const spec = skinSpec(type);
  if (type === "theme") {
    const t = meta as unknown as ThemeMeta | null;
    const c = t?.colors;
    if (!c) return <Empty label="No colours" />;
    return (
      <div className="overflow-hidden rounded-lg border" style={{ background: c.washi, borderColor: c.line, color: c.ink }}>
        <div className="h-2" style={{ background: `linear-gradient(90deg, ${c.amber}, ${c.brand})` }} />
        <div className="p-2">
          <div className="rounded-md border p-2 text-xs" style={{ background: c.paper, borderColor: c.line }}>
            <div className="font-semibold">Card title</div>
            <div style={{ color: c.inkSoft }}>Soft text <span style={{ color: c.ai }} className="underline">link</span></div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="rounded px-2 py-0.5 text-[11px] font-semibold" style={{ background: c.ai, color: onColor(c.ai) }}>Button</span>
              <span className="grid h-5 w-5 place-items-center rounded-full border text-[9px] font-bold" style={{ borderColor: c.shu, color: c.shu }}>印</span>
            </div>
          </div>
          <div className="mt-1.5 flex gap-0.5">{THEME_TOKENS.map((tok) => <span key={tok.key} title={`${tok.label} ${c[tok.key]}`} className="h-3 flex-1 rounded-sm border border-black/10" style={{ background: c[tok.key] }} />)}</div>
        </div>
      </div>
    );
  }
  if (type === "name") {
    const colors = Array.isArray(meta?.colors) ? (meta!.colors as string[]) : [];
    if (colors.length < 2) return <Empty label="No colours" />;
    return (
      <div className="grid gap-1 rounded-lg border border-line p-3">
        <span className="h-display truncate text-xl font-bold" style={{ backgroundImage: nameGradient(colors), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{name}</span>
        <div className="flex gap-1">{colors.map((c) => <span key={c} className="h-3 w-6 rounded-sm border border-black/10" style={{ background: c }} title={c} />)}</div>
      </div>
    );
  }
  if (!url) return <Empty label="No file" />;
  if (type === "plate") return (
    <div className="mx-auto w-full max-w-[150px]" style={{ clipPath: tsubaClip(12, 8) }}>
      <div className="relative aspect-[3/4] bg-cover bg-center" style={{ backgroundImage: `url(${url})` }}>
        <div className="absolute left-1/2 top-[22%] h-[26%] w-[37%] -translate-x-1/2 rounded-full bg-black/20 ring-2 ring-white/60" />
        <div className="absolute inset-x-3 top-[55%] h-2 rounded bg-white/50" />
        <div className="absolute inset-x-5 top-[63%] h-1.5 rounded bg-white/40" />
      </div>
    </div>
  );
  if (type === "badge" || type === "hanko") return (
    <div className="flex items-end justify-center gap-3 rounded-lg border border-line p-3">
      <img src={url} alt="" className="h-16 w-16 object-contain" />
      <span className="text-sm">{name}<img src={url} alt="" className="ml-1 inline h-5 w-5 object-contain align-[-0.3em]" /></span>
    </div>
  );
  if (type === "banner") return <img src={url} alt="" className="aspect-[3/1] w-full rounded-lg object-cover" />;
  if (type === "koban") return <img src={url} alt="" className="mx-auto aspect-[8/15] h-36 object-contain" />;
  return <Empty label={spec?.label ?? type} />;
}

function Empty({ label }: { label: string }) {
  return <div className="grid h-24 place-items-center rounded-lg border border-dashed border-line text-xs text-ink-soft">{label}</div>;
}
