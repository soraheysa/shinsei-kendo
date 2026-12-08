import Link from "next/link";
import { balances, fmtNum, type DojoData } from "@/lib/data";
import { SKIN_SPECS, skinRules } from "@/lib/engine/skins";
import { ownedSkins } from "@/lib/skinData";
import { SkinPreview } from "@/components/SkinPreview";
import { BuySkin } from "../creative/forms";
import { equipSkin } from "../creative/actions";

/** Skins in the market (Sò, 2026-12-08): one of each per member, kept forever, worn from the locker. */
export function SkinsMarket({ d, dojo }: { d: DojoData; dojo: string }) {
  const me = d.me?.memberId ?? null;
  const live = d.mode === "live";
  const cur = d.dojo.currency;
  const owned = me ? ownedSkins(d).get(me) ?? new Set<string>() : new Set<string>();
  const bal = me ? balances(d).get(me) ?? 0 : 0;
  const forSale = d.skins.filter((s) => s.active && s.price != null);
  const mine = d.skins.filter((s) => owned.has(s.id));
  const equipped = me ? d.members.find((m) => m.id === me)?.equipped ?? {} : {};
  const pct = Math.round(skinRules((d.rules as { skins?: Partial<{ creatorShare: number }> }).skins).creatorShare * 100);
  const name = (id: string | null) => d.members.find((m) => m.id === id)?.name ?? null;
  const myName = name(me) ?? "Your name";
  const hid = (slot: string, id: string) => (<><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="slot" value={slot} /><input type="hidden" name="id" value={id} /></>);

  return (
    <section id="skins" className="space-y-4">
      <div>
        <h2 className="h-display text-2xl font-semibold">Skins</h2>
        <p className="text-sm text-ink-soft">Change how you look in the app: plate art, a badge by your name, your own app colours, name colour, profile banner, victory hanko and koban. Bought once, yours to keep; wear them from your locker. Skins are made by members through <Link className="underline" href={`/d/${dojo}/creative`}>Creative quests</Link>, and the creator gets {pct}% of every sale.</p>
      </div>

      {me && mine.length > 0 && (
        <div className="card space-y-3 p-4">
          <h3 className="h-display text-xl font-semibold">My locker</h3>
          {SKIN_SPECS.filter((t) => mine.some((s) => s.skinType === t.key)).map((t) => (
            <div key={t.key} className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <b>{t.icon} {t.label}</b>
                {equipped[t.key] && <form action={equipSkin}>{hid(t.key, "")}<button className="text-xs underline">Take off</button></form>}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {mine.filter((s) => s.skinType === t.key).map((s) => {
                  const on = equipped[t.key] === s.id;
                  return (
                    <div key={s.id} className={`space-y-2 rounded-lg border p-2 ${on ? "border-brand ring-2 ring-brand" : "border-line"}`}>
                      <SkinPreview type={s.skinType} url={s.assetUrl} meta={s.meta} name={myName} />
                      <div className="truncate text-sm font-semibold">{s.name}</div>
                      {on ? <div className="text-xs font-semibold text-ok">Wearing</div>
                        : live && <form action={equipSkin}>{hid(t.key, s.id)}<button className="btn w-full justify-center py-1 text-xs">Wear</button></form>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {forSale.length === 0 ? (
        <p className="card p-4 text-sm text-ink-soft">No skins on sale yet. The first ones come from Creative quests.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {forSale.map((s) => {
            const spec = SKIN_SPECS.find((t) => t.key === s.skinType);
            const have = owned.has(s.id);
            const why = !me ? "Sign in as a member to buy." : have ? null : bal < s.price! ? `You have ${fmtNum(bal)} ${cur}.` : null;
            return (
              <article key={s.id} className="card flex flex-col gap-2 p-3">
                <SkinPreview type={s.skinType} url={s.assetUrl} meta={s.meta} name={myName} />
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{spec?.icon} {spec?.label}</div>
                <div className="font-semibold leading-snug">{s.name}</div>
                {s.description && <p className="text-xs text-ink-soft">{s.description}</p>}
                <p className="text-xs text-ink-soft">{s.creatorId ? <>by <b className="text-ink">{name(s.creatorId)}</b></> : "Club skin"}</p>
                <div className="mt-auto">
                  {have ? <p className="text-sm font-semibold text-ok">In your locker</p>
                    : live && me ? <BuySkin dojo={dojo} id={s.id} price={s.price!} currency={cur} disabled={!!why} why={why} />
                    : <p className="num text-sm font-semibold">{fmtNum(s.price!)} {cur}</p>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
