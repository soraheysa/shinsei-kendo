import { notFound, redirect } from "next/navigation";
import { balances, isRecorder, loadDojo, isListed } from "@/lib/data";
import { RecordForm } from "./RecordForm";

export default async function NewShiai({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (d.mode !== "live" || !d.me || !isRecorder(d.me)) redirect(`/d/${dojo}/shiai`);
  const bal = balances(d);
  const players = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name, balance: bal.get(m.id) ?? 0 }));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="h-display text-4xl font-semibold">Back-fill a bout</h1>
      <p className="text-ink-soft">For bouts that weren&apos;t recorded live. Tap the strikes in the order they scored; the first ippon is circled automatically. It counts as soon as you submit.</p>
      <RecordForm dojo={dojo} players={players} me={d.me.memberId ?? ""} lockSelf={false} currency={d.dojo.currency} regulation={d.rules.elo.regulationSec} />
    </div>
  );
}
