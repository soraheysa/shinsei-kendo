import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum, isAdmin, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { SkinPreview } from "@/components/SkinPreview";
import { skinRules, skinSpec, isSkinType } from "@/lib/engine/skins";
import { loadSubmissions, type Submission } from "@/lib/creativeData";
import { EntryReview } from "./EntryReview";
import { waitingForArchive } from "@/lib/creativeArchive";
import { driveConfigured } from "@/lib/gdrive";
import { withdrawSubmission } from "./actions";
import { ArchiveButton, PostCreativeQuest, PublishForm, SkinEditRow, SubmitArtwork } from "./forms";

/**
 * Creative studio (Sò, 2026-12-08; SQL 30): Creative quests, where members send skin artwork for review. The owner
 * or an admin posts the quests, reviews entries, and publishes approved ones to the market. Creators earn a
 * share of every sale.
 */
export default async function Creative({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const live = d.mode === "live";
  const me = d.me?.memberId ?? null;
  const admin = isAdmin(d.me);
  const cur = d.dojo.currency;
  const rules = skinRules((d.rules as { skins?: Partial<{ creatorShare: number; enabled: boolean }> }).skins);
  const pct = Math.round(rules.creatorShare * 100);
  const name = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? "—";
  const handle = me ? (d.members.find((m) => m.id === me)?.slug ?? "yourhandle") : "yourhandle";
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const quests = d.tasks.filter((t) => t.category === "creative" && t.active && t.approval === "approved");
  const closed = d.tasks.filter((t) => t.category === "creative" && !t.active);

  // Entries: admins see all, members their own. Previews come from the private bucket with short-lived links.
  const { ready, subs } = me ? await loadSubmissions(d) : { ready: true, subs: [] as Submission[] };
  const mine = subs.filter((s) => s.member_id === me && s.status !== "withdrawn");
  const toReview = admin ? subs.filter((s) => s.status === "pending") : [];
  const toPublish = admin ? subs.filter((s) => s.status === "approved" && !s.shop_item_id) : [];
  const drive = admin && live ? driveConfigured() : false;
  const toArchive = admin && live && ready ? (await waitingForArchive(d)).length : 0;
  const royalties = me ? d.ledger.filter((l) => l.kind === "royalty" && l.to === me).reduce((a, l) => a + l.amount, 0) : 0;
  const myProducts = me ? d.skins.filter((s) => s.creatorId === me) : [];
  const STATUS: Record<string, string> = { pending: "Waiting for review", approved: "Approved", rejected: "Sent back", withdrawn: "Withdrawn" };

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/d/${dojo}/quests?type=creative`} className="text-sm underline">← Quest board</Link>
        <h1 className="h-display text-4xl font-semibold">Creative studio</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">
          Design skins for the club. Pick a Creative quest, follow its file spec, and send your artwork. The app checks the file first; then the owner or an admin reviews it.
          An approved entry pays the quest reward, goes to the <Link className="underline" href={`/d/${dojo}/shop#skins`}>market</Link>, and earns you <b>{pct}%</b> of every sale. Your own copy is free.
        </p>
        <p className="mt-2 text-sm"><Link className="underline" href={`/d/${dojo}/creative/spec`}>File spec and templates for every skin type →</Link></p>
      </div>
      {!live && <Notice>Preview: the Creative studio opens once the database is connected.</Notice>}
      {live && !ready && <Notice tone="warn">The Creative studio needs SQL 30 (skins and creative quests) in Supabase.</Notice>}

      {me && (myProducts.length > 0 || royalties > 0) && (
        <section className="card flex flex-wrap items-center gap-6 p-4">
          <div><div className="text-xs uppercase tracking-wider text-ink-soft">My skins in the market</div><div className="num text-2xl font-semibold">{myProducts.length}</div></div>
          <div><div className="text-xs uppercase tracking-wider text-ink-soft">Royalties earned</div><div className="num text-2xl font-semibold">{fmtNum(royalties)} {cur}</div></div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Open Creative quests</h2>
        {quests.length === 0 && <p className="card p-4 text-sm text-ink-soft">No Creative quests right now.{admin ? " Post one below." : ""}</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {quests.map((t) => {
            const spec = isSkinType(t.subtype) ? skinSpec(t.subtype)! : null;
            const over = !!t.eventOn && today > t.eventOn;
            const pend = mine.filter((s) => s.task_id === t.id && s.status === "pending").length;
            return (
              <article key={t.id} id={`q-${t.id}`} className="card overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-white" style={{ background: "linear-gradient(120deg, #4c1d95 0%, #7c3aed 45%, #db2777 80%, #f2af43 100%)" }}>
                  <span>🎨 Creative · {spec ? `${spec.icon} ${spec.label}` : "Skin"}</span>
                  <span className="num rounded-full bg-white/25 px-2 text-xs">+{fmtNum(t.reward)} {cur} per approved entry</span>
                </div>
                <div className="space-y-3 p-4">
                  <h3 className="h-display text-lg font-semibold">{t.title}</h3>
                  {t.description && <p className="whitespace-pre-line text-sm text-ink-soft">{t.description}</p>}
                  {spec && <p className="text-xs text-ink-soft">{spec.shows} <Link className="underline" href={`/d/${dojo}/creative/spec#${spec.key}`}>Spec</Link>{spec.input === "file" && <> · <a className="underline" href={`/d/${dojo}/creative/template/${spec.key}`} download>Template</a></>}</p>}
                  {t.eventOn && <p className="text-xs">Closes <b className="num">{t.eventOn}</b>{over ? " (closed)" : ""}</p>}
                  {pend > 0 && <p className="text-xs text-ink-soft">You have {pend} entr{pend === 1 ? "y" : "ies"} waiting for review.</p>}
                  {live && me && spec && !over && (
                    <details className="border-t border-line pt-2">
                      <summary className="cursor-pointer text-sm font-semibold">Send an entry</summary>
                      <div className="mt-3"><SubmitArtwork dojo={dojo} task={t.id} type={spec.key} handle={handle} /></div>
                    </details>
                  )}
                  {!me && <p className="text-xs text-ink-soft">Sign in as a member to send artwork.</p>}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {mine.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">My entries</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((s) => (
              <div key={s.id} className="card space-y-2 p-3">
                <SkinPreview type={s.skin_type} url={s.url} meta={s.meta} name={name(me)} />
                <div className="text-sm"><b>{s.name}</b> · {skinSpec(s.skin_type)?.label}</div>
                <div className={`text-xs font-semibold ${s.status === "rejected" ? "text-shu" : s.status === "approved" ? "text-ok" : "text-ink-soft"}`}>{s.shop_item_id ? "In the market" : STATUS[s.status] ?? s.status}</div>
                {s.review_note && <p className="text-xs text-ink-soft">“{s.review_note}”</p>}
                {s.status === "pending" && <form action={withdrawSubmission}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={s.id} /><button className="text-xs underline">Withdraw</button></form>}
              </div>
            ))}
          </div>
        </section>
      )}

      {admin && live && (
        <>
          <section id="review" className="card space-y-3 p-4">
            <h2 className="h-display text-xl font-semibold">To review ({toReview.length})</h2>
            {toReview.length > 0 && <p className="text-sm text-ink-soft">Tap an entry to open it full size with its file details, then approve or send it back.</p>}
            {toReview.length === 0 && <p className="text-sm text-ink-soft">Nothing waiting.</p>}
            <div className="grid gap-4 md:grid-cols-2">
              {toReview.map((s) => <EntryReview key={s.id} d={d} dojo={dojo} s={s} />)}
            </div>
          </section>

          {toPublish.length > 0 && (
            <section className="card space-y-3 p-4">
              <h2 className="h-display text-xl font-semibold">Approved, ready to publish ({toPublish.length})</h2>
              {toPublish.map((s) => (
                <div key={s.id} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[140px_1fr]">
                  <SkinPreview type={s.skin_type} url={s.url} meta={s.meta} name={name(s.member_id)} />
                  <div className="space-y-1">
                    <div className="text-sm"><b>{s.name}</b> by {name(s.member_id)} · {skinSpec(s.skin_type)?.label}</div>
                    <PublishForm dojo={dojo} id={s.id} name={s.name} description={s.description} price={s.suggested_price} currency={cur} />
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="card space-y-2 p-4">
            <h2 className="h-display text-xl font-semibold">Google Drive archive</h2>
            <p className="text-sm text-ink-soft">
              Entries waiting for review stay in the app so they open instantly. Once an entry is sent back, withdrawn or published to the market,
              its original file moves to the <b>Shinsei Creative entries</b> folder on the owner&apos;s Google Drive (sorted into Approved, Sent back and Withdrawn).
            </p>
            {drive ? (
              toArchive > 0
                ? <><p className="text-sm">{toArchive} reviewed file{toArchive === 1 ? " is" : "s are"} still in the app.</p><ArchiveButton dojo={dojo} count={toArchive} /></>
                : <p className="text-sm text-ok">Connected. Every reviewed file is on Drive.</p>
            ) : (
              <p className="text-sm text-shu">Not connected yet: reviewed files stay in the app until the GOOGLE_DRIVE_* settings are added in Vercel.</p>
            )}
          </section>

          <section className="card space-y-3 p-4">
            <h2 className="h-display text-xl font-semibold">Post a Creative quest</h2>
            <p className="text-sm text-ink-soft">Only the owner and admins post these. The reward is paid by the Central Bank for each approved entry; members can send up to 3 entries at a time per quest. Members follow the <Link className="underline" href={`/d/${dojo}/creative/spec`}>file spec</Link> for the skin type you pick.</p>
            <PostCreativeQuest dojo={dojo} currency={cur} />
            {closed.length > 0 && <p className="text-xs text-ink-soft">Closed: {closed.map((t) => t.title).join(", ")}. Reopen or remove them from the quest board.</p>}
          </section>

          {d.skins.length > 0 && (
            <section className="card space-y-3 p-4">
              <h2 className="h-display text-xl font-semibold">Skins in the market</h2>
              <p className="text-sm text-ink-soft">Empty price = not for sale. Creator % empty = club default ({pct}%). Members keep skins they own even when a skin is taken off sale.</p>
              {d.skins.map((s) => (
                <div key={s.id} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[120px_1fr]">
                  <SkinPreview type={s.skinType} url={s.assetUrl} meta={s.meta} />
                  <div className="space-y-1">
                    <div className="text-xs text-ink-soft">{skinSpec(s.skinType)?.label} · by {s.creatorId ? name(s.creatorId) : "the club"} · sold {d.inventory.filter((v) => v.itemId === s.id && v.reason === "Bought").length}</div>
                    <SkinEditRow dojo={dojo} skin={s} defaultShare={rules.creatorShare} currency={cur} />
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
