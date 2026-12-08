import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, isLevel3, isListed, loadDojo } from "@/lib/data";
import { DEFAULT_ACHIEVEMENTS, type AchievementDef } from "@/lib/engine/achievements";
import { Notice } from "@/components/ui";
import { AchievementEditor, AwardForm, TierEditor, TitleAwardForm, TitleEditor, TitleIconForm } from "./editors";
import { DEFAULT_TITLES, activeTitles, tierBonus, type TitleDef } from "@/lib/engine/season";

export default async function RanksEditor({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  // Title icons (Sò, 2026-12-04): Level 3+ set them; the rest of this page stays owner/admin.
  const iconSection = (
    <section id="title-icons" className="card p-4">
      <h2 className="h-display text-xl font-semibold">Title icons</h2>
      <p className="mb-3 text-sm text-ink-soft">Give each title its own icon: it shows wherever the title does, including next to display names. Board members (Level 3) and above can change them.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {activeTitles(d.rules.titles as TitleDef[] | undefined).map((t) => <TitleIconForm key={t.key + (d.rules.titleIcons?.[t.key] ?? "")} dojo={dojo} title={{ key: t.key, name: t.name }} current={d.rules.titleIcons?.[t.key] ?? null} />)}
      </div>
    </section>
  );
  if (!isAdmin(d.me)) {
    if (!isLevel3(d.me)) return <Notice tone="warn">Only the owner and admins can edit tiers and achievements.</Notice>;
    return (
      <div className="space-y-6">
        <div>
          <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
          <h1 className="h-display text-4xl font-semibold">Title icons</h1>
          <p className="text-ink-soft">Tiers, titles and achievements are edited by the owner and admins; board members can set title icons.</p>
        </div>
        {d.mode !== "live" && <Notice>Preview: saving works once the database is connected.</Notice>}
        {iconSection}
      </div>
    );
  }
  const raw = d.rules.achievements as AchievementDef[] | undefined;
  const catalog = raw?.length ? raw : DEFAULT_ACHIEVEMENTS;
  const manual = catalog.filter((a) => a.metric === "manual" && a.enabled !== false);
  const awards = d.rules.achievementAwards ?? {};
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const medal = ["", "Bronze", "Silver", "Gold"];
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Tiers &amp; achievements</h1>
        <p className="text-ink-soft">Owner and admins only. Changes apply to the whole site right away; nothing is lost, everything is recalculated from bouts.</p>
      </div>
      {d.mode !== "live" && <Notice>Preview: saving works once the database is connected.</Notice>}
      <section className="card p-4">
        <h2 className="h-display mb-2 text-xl font-semibold">Rank tiers</h2>
        <TierEditor key={JSON.stringify(d.rules.tiers)} dojo={dojo} initial={[...d.rules.tiers].sort((a, b) => a.rank - b.rank).map((t) => ({ name: t.name, role: t.role, min: t.min, color: t.color, bonus: tierBonus(t) }))} />
      </section>
      <section className="card p-4">
        <h2 className="h-display mb-2 text-xl font-semibold">Season titles</h2>
        <TitleEditor key={JSON.stringify(d.rules.titles ?? null)} dojo={dojo} initial={(d.rules.titles as TitleDef[] | undefined)?.length ? (d.rules.titles as TitleDef[]) : DEFAULT_TITLES} custom={Boolean(d.rules.titles?.length)} />
        {(() => {
          const anytime = activeTitles(d.rules.titles as TitleDef[] | undefined).filter((t) => t.metric === "manual" && t.anytime);
          if (!anytime.length) return null;
          const held = (d.rules.titleAwards ?? []).filter((a) => anytime.some((t) => t.key === a.title));
          return (
            <div className="mt-4 space-y-2 border-t border-line pt-3">
              <h3 className="font-semibold">Give an “any time” title</h3>
              <TitleAwardForm dojo={dojo} titles={anytime.map((t) => ({ key: t.key, name: t.name }))} members={d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))} />
              <p className="text-sm">{held.length ? held.map((a) => `${a.titleName}: ${name(a.member)} (${a.seasonName})`).join(" · ") : <span className="text-ink-soft">Nobody holds one yet.</span>}</p>
            </div>
          );
        })()}
      </section>
      {iconSection}
      <section className="card p-4">
        <h2 className="h-display mb-2 text-xl font-semibold">Achievements</h2>
        <AchievementEditor key={JSON.stringify(catalog)} dojo={dojo} initial={catalog} custom={Boolean(raw?.length)} decreeDefault={d.rules.decreeMessage ?? null} />
      </section>
      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Give a hand-awarded achievement</h2>
        {manual.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">Create an achievement that counts “awarded by the board” above (for example “Camp finisher” or “Taikai medal”), save, then give it to members here.</p>
        ) : (
          <div className="mt-2 space-y-3">
            <AwardForm dojo={dojo} achievements={manual.map((a) => ({ key: a.key, name: a.name }))} members={d.members.filter((m) => isListed(m) && !m.isBank).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))} />
            <ul className="text-sm">
              {manual.map((a) => {
                const given = Object.entries(awards[a.key] ?? {});
                return <li key={a.key}><b>{a.name}:</b> {given.length ? given.map(([id, l]) => `${name(id)} (${medal[l]})`).join(", ") : <span className="text-ink-soft">nobody yet</span>}</li>;
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
