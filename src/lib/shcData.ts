import type { DojoData } from "./data";
import { shcStats, type ShcBetWin, type ShcMove } from "./engine/shcStats";
import type { SeasonLine } from "./engine/season";

/** A member's SHC ledger moves (oldest first) and won-bet profits, for SHC titles and achievements. */
export function shcFactsFor(d: DojoData, memberId: string): { moves: ShcMove[]; bets: ShcBetWin[] } {
  const boards = new Set(d.boardWallets.map((w) => w.id));
  const bank = new Set(d.members.filter((m) => m.isBank).map((m) => m.id));
  const other = (id: string | null) => ({ board: !!id && boards.has(id), member: !!id && !boards.has(id) && !bank.has(id) });
  const moves: ShcMove[] = d.ledger
    .filter((l) => l.to === memberId || l.from === memberId)
    .map((l) => l.to === memberId
      ? { on: l.createdAt.slice(0, 10), amount: l.amount, kind: l.kind, dir: "in" as const, ...other(l.from) }
      : { on: l.createdAt.slice(0, 10), amount: l.amount, kind: l.kind, dir: "out" as const, ...other(l.to) })
    .sort((a, b) => a.on.localeCompare(b.on));
  const bets = d.bets.filter((b) => b.memberId === memberId && b.status === "won")
    .map((b) => ({ on: b.createdAt.slice(0, 10), profit: Math.max(0, (b.payout ?? 0) - b.amount) }))
    .sort((a, b) => a.on.localeCompare(b.on));
  return { moves, bets };
}

/** Adds each member's SHC over the season to their season line. */
export function withShc(d: DojoData, lines: SeasonLine[], startsOn: string, endsOn: string): SeasonLine[] {
  return lines.map((l) => { const f = shcFactsFor(d, l.id); return { ...l, shc: shcStats(f.moves, f.bets, startsOn, endsOn) }; });
}
