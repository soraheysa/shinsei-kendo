import { fmtNum, type DojoData } from "@/lib/data";
import { fmtBytes, skinSpec } from "@/lib/engine/skins";
import type { Submission } from "@/lib/creativeData";
import { SkinPreview } from "@/components/SkinPreview";
import { ItemDialog } from "@/components/ItemDialog";
import { ReviewForm } from "./forms";

/**
 * A submitted Creative entry as a card; "Open" shows the pop-up with the full artwork, file details, the creator
 * and the Approve / Send back controls (Sò, 2026-12-15).
 */
export function EntryReview({ d, dojo, s }: { d: DojoData; dojo: string; s: Submission }) {
  const cur = d.dojo.currency;
  const t = d.tasks.find((x) => x.id === s.task_id);
  const spec = skinSpec(s.skin_type);
  const who = d.members.find((m) => m.id === s.member_id)?.name ?? "—";
  const own = s.member_id === d.me?.memberId;
  const details = (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-ink-soft">Creator</dt><dd className="font-semibold">{who}</dd>
      <dt className="text-ink-soft">Skin type</dt><dd>{spec ? `${spec.icon} ${spec.label}` : s.skin_type}</dd>
      {t && <><dt className="text-ink-soft">Quest</dt><dd>{t.title} <span className="num text-ink-soft">(+{fmtNum(t.reward)} {cur})</span></dd></>}
      <dt className="text-ink-soft">Sent</dt><dd className="num">{s.created_at.slice(0, 16).replace("T", " ")}</dd>
      {s.file_info?.original && <><dt className="text-ink-soft">File</dt><dd><code className="break-all">{s.file_info.original}</code></dd></>}
      {s.file_info?.width && <><dt className="text-ink-soft">Size</dt><dd className="num">{s.file_info.width} × {s.file_info.height} px · {fmtBytes(s.file_info.bytes ?? 0)} · {String(s.file_info.format ?? "").toUpperCase()} <span className="text-ok">✓ meets spec</span></dd></>}
      {s.suggested_price != null && <><dt className="text-ink-soft">Suggested price</dt><dd className="num">{fmtNum(s.suggested_price)} {cur}</dd></>}
      {s.description && <><dt className="text-ink-soft">Note</dt><dd>{s.description}</dd></>}
    </dl>
  );
  const body = (
    <>
      {/* The artwork big, on a checkerboard so transparency shows. */}
      {s.url && (
        <div className="grid place-items-center rounded-lg border border-line p-3" style={{ backgroundImage: "repeating-conic-gradient(#0000000d 0 25%, transparent 0 50%)", backgroundSize: "20px 20px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.url} alt={s.name} className="max-h-[50dvh] w-auto max-w-full object-contain" />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        {details}
        <div><div className="mb-1 text-xs uppercase tracking-wider text-ink-soft">In the app</div><SkinPreview type={s.skin_type} url={s.url} meta={s.meta} name={who} /></div>
      </div>
      {s.url && <a className="text-xs underline" href={s.url} target="_blank" rel="noreferrer">Open the file in a new tab</a>}
      {s.status !== "pending" ? <p className="text-sm">Already {s.status}.</p>
        : own ? <p className="text-sm text-ink-soft">Your own entry: another admin reviews it.</p>
        : <div className="border-t border-line pt-3"><ReviewForm dojo={dojo} id={s.id} /></div>}
    </>
  );
  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <ItemDialog label={`Open ${s.name}`} title={s.name} className="block w-full text-left" trigger={<SkinPreview type={s.skin_type} url={s.url} meta={s.meta} name={who} />}>{body}</ItemDialog>
      <div className="text-sm"><b>{s.name}</b> by {who} · {spec?.label}{t ? ` · “${t.title}”` : ""}</div>
      <ItemDialog label={s.status === "pending" && !own ? "Review" : "Open"} title={s.name} className="btn btn-primary py-1 text-xs">{body}</ItemDialog>
    </div>
  );
}
