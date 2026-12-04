import { notFound } from "next/navigation";
import { balances, fmtNum, isAdmin, loadDojo, seesBoardWallet } from "@/lib/data";
import { POSTED_AS_LABEL } from "@/lib/engine/quests";
import { Notice } from "@/components/ui";
import { FundBoardWallet } from "../shc-forms";

/** Board wallets (Sò, 2026-12-04): each board's fund for the quests it posts. */
export default async function BoardWallets({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const cur = d.dojo.currency;
  const visible = d.boardWallets.filter((w) => seesBoardWallet(d, w.board));
  const bal = balances(d);
  const name = (id: string | null) => (id ? d.members.find((m) => m.id === id)?.name ?? d.boardWallets.find((w) => w.id === id)?.name ?? "?" : "Central Bank");
  const held = (board: string) => d.tasks.filter((t) => t.postedAs === board && t.active && t.approval !== "rejected").reduce((s, t) => s + t.reward, 0);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Board wallets</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">
          Each board pays its quests from its own wallet: the reward leaves the wallet when a completion is confirmed. The owner and admins fund a wallet from the house, and any member can send {cur} to one from their wallet (the usual transfer fee applies). Heads and Deputies see their board&apos;s wallet; the EMB CFO sees the EMB wallet.
        </p>
      </div>
      {d.mode !== "live" && <Notice>Preview: board wallets switch on once the database is connected.</Notice>}
      {d.mode === "live" && d.boardWallets.length === 0 && <Notice tone="warn">Board wallets need SQL 19 (board wallets) to be run in Supabase.</Notice>}
      {d.mode === "live" && d.boardWallets.length > 0 && visible.length === 0 && <Notice>Only a board&apos;s Head and Deputy (and the EMB CFO), the owner and admins see board wallets.</Notice>}
      {visible.map((w) => {
        const rows = d.ledger.filter((l) => l.from === w.id || l.to === w.id);
        const open = held(w.board);
        const b = bal.get(w.id) ?? 0;
        return (
          <section key={w.id} className="card overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-3 p-4">
              <div>
                <h2 className="h-display text-2xl font-semibold">{POSTED_AS_LABEL[w.board]}</h2>
                <p className="text-sm text-ink-soft">Open quests on the board could pay out up to <b className="num">{fmtNum(open)}</b> {cur} each round{open > b ? <span className="text-shu"> (more than the wallet holds)</span> : null}.</p>
              </div>
              <div className="num text-3xl font-bold">{fmtNum(b)} <span className="text-base font-semibold text-ink-soft">{cur}</span></div>
            </div>
            {isAdmin(d.me) && d.mode === "live" && <div className="border-t border-line p-4"><FundBoardWallet dojo={dojo} board={w.board} currency={cur} /></div>}
            <div className="overflow-x-auto border-t border-line">
              {rows.length === 0 ? <p className="p-4 text-sm text-ink-soft">No movements yet.</p> : (
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Counterparty</th><th>Memo</th><th className="text-right">Amount</th></tr></thead>
                  <tbody>
                    {rows.map((l) => {
                      const incoming = l.to === w.id;
                      return (
                        <tr key={l.id}>
                          <td className="num text-ink-soft">{l.createdAt.slice(0, 10)}</td>
                          <td>{name(incoming ? l.from : l.to)}</td>
                          <td className="text-ink-soft">{l.memo}</td>
                          <td className={`num text-right font-semibold ${incoming ? "text-ok" : "text-shu"}`}>{incoming ? "+" : "−"}{fmtNum(l.amount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
