import { loadDojo } from "@/lib/data";
import { KIND_LABELS, canSeeTransactions, filterTx, loadAllLedger, vnDateTime } from "@/lib/transactionsData";

const csv = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  // Quote everything and neutralise spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** CSV of the filtered Transaction history. Same permission as the page. */
export async function GET(req: Request, { params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d || !canSeeTransactions(d)) return new Response("Not allowed", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const byId = new Map(d.members.map((m) => [m.id, m.name]));
  const byProfile = new Map(d.members.filter((m) => m.profileId).map((m) => [m.profileId!, m.name]));
  const nameOf = (id: string | null) => (id ? byId.get(id) ?? "Unknown" : "System");
  const rows = filterTx(await loadAllLedger(d), sp, nameOf);
  const lines = [["id", "when (Vietnam)", "type", "from", "to", "amount", "memo", "by"].map(csv).join(",")];
  for (const r of rows) lines.push([r.id, vnDateTime(r.createdAt), KIND_LABELS[r.kind] ?? r.kind, nameOf(r.from), nameOf(r.to), r.amount, r.memo, r.by ? byProfile.get(r.by) ?? "" : ""].map(csv).join(","));
  return new Response("﻿" + lines.join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${dojo}-transactions-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
