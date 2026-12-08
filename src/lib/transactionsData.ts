// Server only. System-wide ledger view for the Admin panel's Transaction history.
import { supabaseServer } from "@/lib/supabase/server";
import { isAdmin, isEmb, type DojoData, type LedgerRow } from "@/lib/data";

/** Who may see every ledger row: owner, admins and EMB (which includes the CFO). */
export const canSeeTransactions = (d: DojoData) => isAdmin(d.me) || isEmb(d.me);

export interface TxRow extends LedgerRow { by: string | null }
export interface TxFilter { kind?: string; member?: string; from?: string; to?: string; q?: string }

/** Every ledger row, newest first, read in pages so it isn't capped at the API's 1,000-row limit. */
export async function loadAllLedger(d: DojoData): Promise<TxRow[]> {
  if (d.mode !== "live") return d.ledger.map((l) => ({ ...l, by: null })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sb = await supabaseServer();
  const out: TxRow[] = [];
  for (let page = 0; page < 200; page++) {
    const { data, error } = await sb.from("ledger").select("id, from_member, to_member, amount, kind, memo, created_by, created_at")
      .eq("dojo_id", d.dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    for (const l of data ?? []) out.push({ id: l.id, from: l.from_member, to: l.to_member, amount: l.amount, kind: l.kind, memo: l.memo, createdAt: l.created_at, by: l.created_by });
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Vietnam calendar date (YYYY-MM-DD) of a timestamp. */
export const vnDate = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
export const vnDateTime = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export function filterTx(rows: TxRow[], f: TxFilter, nameOf: (id: string | null) => string): TxRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) =>
    (!f.kind || r.kind === f.kind) &&
    (!f.member || r.from === f.member || r.to === f.member) &&
    (!f.from || vnDate(r.createdAt) >= f.from) &&
    (!f.to || vnDate(r.createdAt) <= f.to) &&
    (!q || [r.memo, nameOf(r.from), nameOf(r.to), r.kind].some((x) => x?.toLowerCase().includes(q))));
}

export const KIND_LABELS: Record<string, string> = {
  opening: "Opening balance", match: "Shiai stake", purchase: "Market purchase", grant: "Grant / charge", buy_in: "Buy-in",
  refund: "Refund", adjustment: "Adjustment", transfer: "Transfer", bet: "Bet", income: "Semester income", decay: "Decay",
  expiry: "Semester wipe", referral: "Referral reward", gacha: "Daily gacha", royalty: "Creator royalty",
};
