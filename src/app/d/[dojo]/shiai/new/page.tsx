import { notFound, redirect } from "next/navigation";
import { balances, loadDojo } from "@/lib/data";
import { RecordForm } from "./RecordForm";

export default async function NewShiai({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (d.mode !== "live" || !d.me?.memberId) redirect(`/d/${dojo}/shiai`);
  const bal = balances(d);
  const players = d.members.filter((m) => !m.isBank).map((m) => ({ id: m.id, name: m.name, balance: bal.get(m.id) ?? 0 }));
  const isOfficial = ["owner", "admin", "recorder"].includes(d.me.role ?? "");
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="h-display text-4xl font-semibold">Record a bout</h1>
      <p className="text-ink-soft">Tap the strikes in the order they scored. The first ippon is circled automatically. Your opponent (or a recorder) confirms the result before it counts.</p>
      <RecordForm dojo={dojo} players={players} me={d.me.memberId} lockSelf={!isOfficial} currency={d.dojo.currency} regulation={d.rules.elo.regulationSec} />
    </div>
  );
}
