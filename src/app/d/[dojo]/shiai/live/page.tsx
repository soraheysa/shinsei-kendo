import { notFound } from "next/navigation";
import { balances, isRecorder, loadDojo, standings, isListed } from "@/lib/data";
import { Notice } from "@/components/ui";
import { plateFor } from "@/lib/plateData";
import { LiveRecorder } from "./LiveRecorder";
import { usesFlatStake } from "@/lib/engine/stake";
import { modifierCatalog, withEffects } from "@/lib/engine/modifiers";

export default async function LivePage({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ challenge?: string }> }) {
  const { dojo } = await params;
  const { challenge: challengeId } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const practice = d.mode === "demo";
  if (!practice && !isRecorder(d.me)) return <Notice tone="warn">Only designated personnel (recorders, admins) can log shiai results.</Notice>;
  const bal = balances(d);
  const table = standings(d);
  return (
    <div className="space-y-4">
      {practice && <Notice>Practice mode: everything works except saving, because the database is not connected yet.</Notice>}
      <LiveRecorder
        dojo={dojo}
        canSave={!practice}
        currency={d.dojo.currency}
        players={d.members.filter((m) => isListed(m)).map((m) => {
          const s = table.get(m.id);
          return { id: m.id, name: m.name, balance: bal.get(m.id) ?? 0, rating: s?.rating ?? d.rules.elo.defaultRating, matches: s?.matches ?? 0, tier: s?.tier.name ?? "", plate: plateFor(d, m.id, table), style: m.style ?? null };
        }).sort((a, b) => a.name.localeCompare(b.name))}
        cfg={d.rules.recorder}
        elo={d.rules.elo}
        stake={{ scale: d.rules.shc.stakeScale, flat: usesFlatStake(d.rules.shc, new Date().toISOString().slice(0, 10)), winTax: d.rules.shc.winTax ?? 0 }}
        mods={modifierCatalog(d.rules)}
        planned={d.challenges.filter((c) => c.status === "accepted" || c.status === "live").map((c) => ({
          id: c.id, live: c.status === "live", ranked: c.ranked !== false, team: !!c.team,
          label: c.team ? `${c.team.red.name} vs ${c.team.white.name} (${c.team.red.players.length} vs ${c.team.white.players.length})` : `${d.members.find((m) => m.id === c.challenger)?.name ?? "?"} vs ${d.members.find((m) => m.id === c.opponent)?.name ?? "?"}`,
          bets: d.bets.filter((b) => b.challengeId === c.id).length, when: c.proposedFor,
        }))}
        challenge={(() => {
          const c = challengeId ? d.challenges.find((x) => x.id === challengeId && (x.status === "live" || x.status === "accepted")) : undefined;
          return c ? { id: c.id, red: c.challenger, white: c.opponent, stake: c.stake, team: c.team ?? null, ranked: c.ranked !== false, modifiers: withEffects((c.modifiers ?? []).map((x) => ({ key: x.key, by: x.by === c.challenger ? ("red" as const) : ("white" as const) })), modifierCatalog(d.rules).defs) } : null;
        })()}
      />
    </div>
  );
}
