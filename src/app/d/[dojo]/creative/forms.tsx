"use client";
import { useActionState, useState } from "react";
import { SKIN_SPECS, THEME_TOKENS, exampleFileName, fmtBytes, nameColorProblems, skinSpec, themeProblems, type SkinType, type ThemeMeta } from "@/lib/engine/skins";
import { SkinPreview } from "@/components/SkinPreview";
import { archiveReviewed, buySkin, postCreativeQuest, publishSkin, reviewSubmission, submitArtwork, updateSkin } from "./actions";

type Receipt = { name: string; quest: string; type: string; file?: string; at: string; pending: number; max: number };
type S = { error?: string; ok?: string; receipt?: Receipt };
const Msg = ({ s }: { s: S }) => (s?.error ? <p className="text-sm text-shu" role="alert">{s.error}</p> : s?.ok ? <p className="text-sm text-ok">{s.ok}</p> : null);

export function PostCreativeQuest({ dojo, currency }: { dojo: string; currency: string }) {
  const [s, action, pending] = useActionState(postCreativeQuest, {} as S);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="dojo" value={dojo} />
      <label className="text-sm">Skin type
        <select name="skinType" className="input mt-1" required defaultValue="">
          <option value="" disabled>Pick one</option>
          {SKIN_SPECS.map((t) => <option key={t.key} value={t.key}>{t.icon} {t.label}</option>)}
        </select>
      </label>
      <label className="text-sm">Title<input name="title" className="input mt-1" maxLength={120} required placeholder="Winter plate collection" /></label>
      <label className="text-sm sm:col-span-2">Brief<textarea name="description" className="input mt-1" rows={3} maxLength={2000} placeholder="Theme, mood, colours to use or avoid…" /></label>
      <label className="text-sm">Reward per approved entry ({currency})<input name="reward" type="number" min={1} className="input num mt-1" required /></label>
      <label className="text-sm">Closes on (optional)<input name="closesOn" type="date" className="input mt-1" /></label>
      <div className="sm:col-span-2 flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Posting…" : "Post Creative quest"}</button>
        <Msg s={s} />
      </div>
    </form>
  );
}

const DEFAULT_THEME: ThemeMeta = { mode: "light", colors: { brand: "#ea4607", amber: "#f2af43", ai: "#c93a05", shu: "#b52025", washi: "#f6f3ec", paper: "#fffdf8", ink: "#1b1a17", inkSoft: "#5d5a52", line: "#e2ddd0" } };

/** The entry form for one Creative quest: a checked file upload, or colour pickers for theme / name colour. */
export function SubmitArtwork({ dojo, task, type, handle }: { dojo: string; task: string; type: SkinType; handle: string }) {
  const [s, action, pending] = useActionState(submitArtwork, {} as S);
  const spec = skinSpec(type)!;
  const [skinName, setSkinName] = useState("");
  const [theme, setTheme] = useState<ThemeMeta>(DEFAULT_THEME);
  const [names, setNames] = useState(["#f2af43", "#ea4607", ""]);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const live = type === "theme" ? themeProblems(theme) : type === "name" ? nameColorProblems(names.filter(Boolean)) : [];
  const onFile = (file: File | undefined) => {
    setPreview(null); setFileNote(null);
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    if (file.type.startsWith("image/") && file.type !== "image/svg+xml") {
      const img = new Image();
      img.onload = () => setFileNote(img.naturalWidth === spec.width && img.naturalHeight === spec.height ? `${img.naturalWidth} × ${img.naturalHeight} px, ${fmtBytes(file.size)} ✓` : `${img.naturalWidth} × ${img.naturalHeight} px: needs ${spec.width} × ${spec.height}`);
      img.src = URL.createObjectURL(file);
    } else setFileNote(fmtBytes(file.size));
  };
  return (
    <form action={action} className="space-y-3" onSubmit={() => setTimeout(() => setPreview(null), 0)}>
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Skin name<input name="name" className="input mt-1" maxLength={60} required value={skinName} onChange={(e) => setSkinName(e.target.value)} placeholder="Crimson Dawn" /></label>
        <label className="text-sm">Suggested price (optional)<input name="price" type="number" min={0} className="input num mt-1" /></label>
        <label className="text-sm sm:col-span-2">Short description<input name="description" className="input mt-1" maxLength={300} /></label>
      </div>
      {spec.input === "file" ? (
        <div className="space-y-2">
          <label className="block text-sm">Artwork file
            <input name="file" type="file" required className="input mt-1" accept={spec.formats!.map((f) => (f === "svg" ? ".svg,image/svg+xml" : `.${f}`)).join(",")} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <p className="text-xs text-ink-soft">
            {spec.formats!.map((f) => f.toUpperCase()).join(" or ")}, {spec.width} × {spec.height} px, max {fmtBytes(spec.maxBytes!)}{spec.transparent ? ", transparent background" : ""}.
            {" "}Name it <code className="rounded bg-black/5 px-1">{exampleFileName(type, skinName || "skin-name", handle, spec.formats![0])}</code>
          </p>
          {fileNote && <p className="text-xs">{fileNote}</p>}
          {preview && <div className="max-w-xs"><SkinPreview type={type} url={preview} /></div>}
        </div>
      ) : type === "theme" ? (
        <div className="space-y-2">
          <div className="flex gap-3 text-sm">
            {(["light", "dark"] as const).map((m) => <label key={m} className="flex items-center gap-1"><input type="radio" name="mode" value={m} checked={theme.mode === m} onChange={() => setTheme({ ...theme, mode: m })} /> {m === "light" ? "Light" : "Dark"}</label>)}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEME_TOKENS.map((tok) => (
              <label key={tok.key} className="flex items-center gap-2 text-xs">
                <input type="color" name={`c_${tok.key}`} value={theme.colors[tok.key]} onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, [tok.key]: e.target.value } })} className="h-8 w-10 cursor-pointer rounded border border-line" />
                <span>{tok.label}<span className="num block text-ink-soft">{theme.colors[tok.key]}</span></span>
              </label>
            ))}
          </div>
          <div className="max-w-xs"><SkinPreview type="theme" meta={theme as unknown as Record<string, unknown>} /></div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-3">
            {names.map((c, i) => (
              <label key={i} className="flex items-center gap-2 text-xs">
                <input type="color" value={c || "#888888"} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} className="h-8 w-10 cursor-pointer rounded border border-line" />
                <input type="hidden" name={`n${i + 1}`} value={c} />
                {i === 2 && (c ? <button type="button" className="underline" onClick={() => setNames([names[0], names[1], ""])}>remove</button> : <button type="button" className="underline" onClick={() => setNames([names[0], names[1], "#b52025"])}>add a third</button>)}
              </label>
            ))}
          </div>
          <div className="max-w-xs"><SkinPreview type="name" meta={{ colors: names.filter(Boolean) }} /></div>
        </div>
      )}
      {live.length > 0 && <ul className="list-inside list-disc text-xs text-shu">{live.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending || live.length > 0} aria-busy={pending}>{pending ? "Checking…" : "Send for review"}</button>
        {!s?.receipt && <Msg s={s} />}
      </div>
      {s?.receipt && !pending && (
        // Submission confirmation (Sò, 2026-12-17): what was received, and what happens next.
        <div className="rounded-lg border border-ok/40 bg-ok/5 p-3 text-sm" role="status">
          <p className="font-semibold text-ok">✓ Entry received</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-ink-soft">Entry</dt><dd className="font-semibold">{s.receipt.name}</dd>
            <dt className="text-ink-soft">Quest</dt><dd>{s.receipt.quest} · {s.receipt.type}</dd>
            {s.receipt.file && <><dt className="text-ink-soft">File check</dt><dd>{s.receipt.file} ✓ meets the spec</dd></>}
            <dt className="text-ink-soft">Sent</dt><dd className="num">{s.receipt.at}</dd>
            <dt className="text-ink-soft">Status</dt><dd>Waiting for review ({s.receipt.pending}/{s.receipt.max} entries waiting on this quest)</dd>
          </dl>
          <p className="mt-2 text-xs text-ink-soft">The owner or an admin reviews it. You get an Inbox note when it&apos;s approved (reward paid) or sent back with a reason. You can withdraw it while it waits.</p>
        </div>
      )}
    </form>
  );
}

export function ReviewForm({ dojo, id }: { dojo: string; id: string }) {
  const [s, action, pending] = useActionState(reviewSubmission, {} as S);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={id} />
      <input name="note" className="input text-sm" maxLength={300} placeholder="Note to the creator (needed to reject)" />
      <div className="flex flex-wrap gap-2">
        <button name="decision" value="approve" className="btn btn-primary py-1 text-xs" disabled={pending}>Approve &amp; pay reward</button>
        <button name="decision" value="reject" className="btn py-1 text-xs" disabled={pending}>Send back</button>
      </div>
      <Msg s={s} />
    </form>
  );
}

export function PublishForm({ dojo, id, name, description, price, currency }: { dojo: string; id: string; name: string; description: string | null; price: number | null; currency: string }) {
  const [s, action, pending] = useActionState(publishSkin, {} as S);
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_120px_auto] sm:items-end">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={id} />
      <label className="text-xs">Market name<input name="name" defaultValue={name} maxLength={60} className="input mt-1 text-sm" /></label>
      <label className="text-xs">Description<input name="description" defaultValue={description ?? ""} maxLength={300} className="input mt-1 text-sm" /></label>
      <label className="text-xs">Price ({currency})<input name="price" type="number" min={0} defaultValue={price ?? ""} required className="input num mt-1 text-sm" /></label>
      <button className="btn btn-primary py-1.5 text-xs" disabled={pending}>Publish</button>
      <div className="sm:col-span-4"><Msg s={s} /></div>
    </form>
  );
}

export function SkinEditRow({ dojo, skin, defaultShare, currency }: { dojo: string; skin: { id: string; name: string; description: string | null; price: number | null; active: boolean; creatorShare: number | null }; defaultShare: number; currency: string }) {
  const [s, action, pending] = useActionState(updateSkin, {} as S);
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_100px_100px_auto_auto] sm:items-end">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={skin.id} />
      <label className="text-xs">Name<input name="name" defaultValue={skin.name} maxLength={60} className="input mt-1 text-sm" /></label>
      <label className="text-xs">Description<input name="description" defaultValue={skin.description ?? ""} maxLength={300} className="input mt-1 text-sm" /></label>
      <label className="text-xs">Price ({currency})<input name="price" type="number" min={0} defaultValue={skin.price ?? ""} className="input num mt-1 text-sm" /></label>
      <label className="text-xs">Creator %<input name="share" type="number" min={0} max={100} step={1} defaultValue={skin.creatorShare != null ? Math.round(skin.creatorShare * 100) : ""} placeholder={String(Math.round(defaultShare * 100))} className="input num mt-1 text-sm" /></label>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={skin.active} /> On sale</label>
      <button className="btn py-1.5 text-xs" disabled={pending}>Save</button>
      <div className="sm:col-span-6"><Msg s={s} /></div>
    </form>
  );
}

export function BuySkin({ dojo, id, price, currency, disabled, why }: { dojo: string; id: string; price: number; currency: string; disabled?: boolean; why?: string | null }) {
  const [s, action, pending] = useActionState(buySkin, {} as S);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-primary w-full justify-center py-1.5 text-sm" disabled={pending || disabled} title={why ?? undefined} aria-busy={pending}>{pending ? "Buying…" : `Buy · ${price.toLocaleString("en-US")} ${currency}`}</button>
      {why && <p className="text-xs text-ink-soft">{why}</p>}
      <Msg s={s} />
    </form>
  );
}

export function ArchiveButton({ dojo, count }: { dojo: string; count: number }) {
  const [s, action, pending] = useActionState(archiveReviewed, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="dojo" value={dojo} />
      <button className="btn py-1.5 text-xs" disabled={pending || count === 0}>{pending ? "Moving…" : `Move ${Math.min(count, 20)} to Drive`}</button>
      <Msg s={s} />
    </form>
  );
}
