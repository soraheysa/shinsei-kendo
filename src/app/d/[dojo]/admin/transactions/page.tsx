import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtNum, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { KIND_LABELS, canSeeTransactions, filterTx, loadAllLedger, vnDateTime } from "@/lib/transactionsData";

const PAGE = 100;

/** Every SHC movement in the system (the ledger), with filters. Owner, admins and EMB. */
export default async function Transactions({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ kind?: string; member?: string; from?: string; to?: string; q?: string; page?: string }> }) {
  const { dojo } = await params;
  const sp = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!canSeeTransactions(d)) return <Notice tone="warn">Transaction history is for the owner, admins and the Executive Management Board.</Notice>;
  const cur = d.dojo.currency;
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const byProfile = new Map(d.members.filter((m) => m.profileId).map((m) => [m.profileId!, m.name]));
  const nameOf = (id: string | null) => (id ? byId.get(id)?.name ?? "Unknown" : "System");
  const all = await loadAllLedger(d);
  const rows = filterTx(all, sp, nameOf);
  const page = Math.max(1, Number(sp.page) || 1);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const total = rows.reduce((n, r) => n + r.amount, 0);
  const kinds = [...new Set(all.map((r) => r.kind))].sort();
  const banks = new Set(d.members.filter((m) => m.isBank).map((m) => m.id));
  const memberIn = sp.member ? rows.filter((r) => r.to === sp.member).reduce((n, r) => n + r.amount, 0) : 0;
  const memberOut = sp.member ? rows.filter((r) => r.from === sp.member).reduce((n, r) => n + r.amount, 0) : 0;
  const filters = Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "page")) as Record<string, string>;
  const href = (p: number) => `?${new URLSearchParams({ ...filters, page: String(p) })}`;
  const party = (id: string | null, empty: string) => id ? <span className={banks.has(id) ? "text-ai" : ""}>{nameOf(id)}</span> : <span className="text-ink-soft">{empty}</span>;
  const people = d.members.filter((m) => !m.isBank).sort((a, b) => a.name.localeCompare(b.name));
  const wallets = d.members.filter((m) => m.isBank);

  return (
    <div className="space-y-5">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Transaction history</h1>
        <p className="text-ink-soft">Every {cur} movement in the system, newest first: stakes, bets, market, quests, gacha, income, decay, grants and transfers. Times are Vietnam time. Visible to the owner, admins and the EMB.</p>
      </div>

      <form className="card grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_1fr_auto]">
        <select name="kind" defaultValue={sp.kind ?? ""} className="input text-sm" aria-label="Type">
          <option value="">All types</option>
          {kinds.map((k) => <option key={k} value={k}>{KIND_LABELS[k] ?? k}</option>)}
        </select>
        <select name="member" defaultValue={sp.member ?? ""} className="input text-sm" aria-label="Member or wallet">
          <option value="">Everyone</option>
          <optgroup label="Wallets">{wallets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>
          <optgroup label="Members">{people.map((m) => <option key={m.id} value={m.id}>{m.name}{m.active === false ? " (removed)" : ""}</option>)}</optgroup>
        </select>
        <label className="flex items-center gap-1 text-xs text-ink-soft">From <input name="from" type="date" defaultValue={sp.from} className="input text-sm" /></label>
        <label className="flex items-center gap-1 text-xs text-ink-soft">To <input name="to" type="date" defaultValue={sp.to} className="input text-sm" /></label>
        <input name="q" defaultValue={sp.q} className="input text-sm" placeholder="Search memo or name" />
        <div className="flex gap-2">
          <button className="btn btn-primary">Filter</button>
          {Object.keys(filters).length > 0 && <Link className="btn" href="?">Clear</Link>}
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p><b className="num">{fmtNum(rows.length)}</b> transactions · <b className="num">{fmtNum(total)}</b> {cur} moved
          {sp.member && <> · {nameOf(sp.member)}: <span className="text-ok">+{fmtNum(memberIn)}</span> in, <span className="text-shu">−{fmtNum(memberOut)}</span> out, net <b className="num">{fmtNum(memberIn - memberOut)}</b></>}
        </p>
        <a className="btn py-1 text-xs" href={`/d/${dojo}/admin/transactions/export?${new URLSearchParams(filters)}`}>Download CSV</a>
      </div>

      <section className="card overflow-x-auto">
        <table className="tbl min-w-[860px]">
          <thead><tr><th>When</th><th>Type</th><th>From</th><th>To</th><th className="text-right">{cur}</th><th>Memo</th><th>By</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="num whitespace-nowrap text-ink-soft">{vnDateTime(r.createdAt)}</td>
                <td className="whitespace-nowrap text-xs"><Link className="hover:underline" href={`?${new URLSearchParams({ ...filters, kind: r.kind })}`}>{KIND_LABELS[r.kind] ?? r.kind}</Link></td>
                <td>{party(r.from, "minted")}</td>
                <td>{party(r.to, "burned")}</td>
                <td className="num text-right font-semibold">{fmtNum(r.amount)}</td>
                <td className="max-w-[320px] text-xs">{r.memo ?? <span className="text-ink-soft">—</span>}</td>
                <td className="whitespace-nowrap text-xs text-ink-soft">{r.by ? byProfile.get(r.by) ?? "—" : "—"}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} className="text-ink-soft">No transactions match.</td></tr>}
          </tbody>
        </table>
      </section>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2 text-sm">
          {page > 1 ? <Link className="btn py-1" href={href(page - 1)}>← Newer</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages}</span>
          {page < pages && <Link className="btn py-1" href={href(page + 1)}>Older →</Link>}
        </nav>
      )}
    </div>
  );
}
