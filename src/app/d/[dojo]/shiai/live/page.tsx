import { notFound } from "next/navigation";
import { balances, isRecorder, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { LiveRecorder } from "./LiveRecorder";

export default async function LivePage({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const practice = d.mode === "demo";
  if (!practice && !isRecorder(d.me?.role)) return <Notice tone="warn">Only designated personnel (recorders, admins) can log shiai results.</Notice>;
  const bal = balances(d);
  return (
    <div className="space-y-4">
      {practice && <Notice>Practice mode: everything works except saving, because the database is not connected yet.</Notice>}
      <LiveRecorder
        dojo={dojo}
        canSave={!practice}
        currency={d.dojo.currency}
        players={d.members.filter((m) => !m.isBank).map((m) => ({ id: m.id, name: m.name, balance: bal.get(m.id) ?? 0 }))}
        cfg={d.rules.recorder}
      />
    </div>
  );
}
