import Link from "next/link";
import { notFound } from "next/navigation";
import { balances, fmtNum, isAdmin, standings, isLevel3, isListed, loadDojo, type Task } from "@/lib/data";
import { Notice } from "@/components/ui";
import { BOARD_GIVERS, FREE_ABANDONS, MAX_ACTIVE_QUESTS, POSTED_AS_LABEL, POSTING_FEE, QUEST_TYPES, type PostedAs, abandonPenalty, bountyEligible, choreWeekLabel, choreWeekOver, claimPay, holdsSlot, isChore, isTaikai, perUnit, taikaiOpen, taikaiExpired, claimExpired, questSubtype, questType, unitName, postedStatus, postedTally, POSTED_STATUS_LABEL, type PostedStatus } from "@/lib/engine/quests";
import { abandonsThisSemester, confirmsQuest } from "@/lib/questsData";
import { abandonQuest, approveQuestPost, approveTaskClaim, deleteTask, rejectQuestPost, rejectTaskClaim, toggleTask } from "../actions";
import { GuildPlate } from "@/components/GuildPlate";
import { plateFor } from "@/lib/plateData";
import { clubToday } from "@/lib/engine/semester";
import { AssignQuest, FinishQuest, PickQuest, QuestEditor } from "./forms";
import { GachaCard } from "@/components/Gacha";
import { ItemDialog } from "@/components/ItemDialog";
import { loadSubmissions, type Submission } from "@/lib/creativeData";
import { isSkinType, skinSpec } from "@/lib/engine/skins";
import { SubmitArtwork } from "../creative/forms";
import { MyEntries } from "../creative/MyEntries";
import { EntryReview } from "../creative/EntryReview";
import { gachaCard, loadGacha } from "@/lib/gachaData";

/** The plate a quest sits on: brand band with its type, the reward as a stamp. */
function Plate({ t, cur, children, tone, poster, target }: { t: Task; cur: string; children?: React.ReactNode; tone?: "active" | "pending" | "off"; poster?: string | null; target?: React.ReactNode }) {
  const ty = questType(t.category);
  const sub = questSubtype(t.category, t.subtype);
  return (
    <article className={`card relative flex flex-col overflow-hidden ${tone === "off" ? "opacity-60" : ""} ${tone === "active" ? "ring-2 ring-brand" : ""}`} style={{ boxShadow: `inset 4px 0 0 ${ty.color}` }}>
      <div className="flex items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-white" style={{ background: ty.band ?? ty.color }}>
        <span>{ty.icon} {ty.label}{sub ? ` · ${sub}` : ""}</span>
        {tone === "pending" && <span className="rounded-full bg-white/25 px-2 text-xs">Waiting for the board</span>}
        {tone === "active" && <span className="rounded-full bg-white/25 px-2 text-xs">On it</span>}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="h-display text-lg font-semibold leading-snug">{t.title}</h3>
          <div className="grid h-16 w-16 shrink-0 -rotate-6 place-items-center rounded-full border-2 border-shu text-center text-shu" aria-label={`Reward ${t.reward} ${cur}`}>
            <span className="num text-base font-bold leading-none">+{fmtNum(t.reward)}<span className="block text-[10px] font-semibold">{cur}{perUnit(t) ? ` / ${unitName(t)}` : ""}</span></span>
          </div>
        </div>
        {target}
        {t.description && <p className="whitespace-pre-line text-sm text-ink-soft">{t.description}</p>}
        <p className="text-xs text-ink-soft">
          <span className="mr-1 rounded-full border border-line px-1.5 font-semibold text-ink">{POSTED_AS_LABEL[t.postedAs as PostedAs] ?? "Club"}</span>
          {poster ? `Posted by ${poster} · ` : ""}{perUnit(t) ? `Pays per ${unitName(t)}${t.maxUnits ? `, up to ${t.maxUnits}` : ""} · ` : ""}{t.category === "bounty" ? "First to collect, pays once" : t.category === "creative" ? `Pays for each approved entry${t.eventOn ? ` · closes ${t.eventOn}` : ""}` : isTaikai(t) ? `For ${t.forMembers.length} member${t.forMembers.length === 1 ? "" : "s"}, each paid once` : t.postedAs === "self" ? "One taker, pays once" : isChore(t) ? `Weekly: confirmed after each week${t.repeatable ? ", can be taken again" : ""}` : t.repeatable ? "Can be done more than once" : "Once per member"}
        </p>
        <div className="mt-auto space-y-2">{children}</div>
      </div>
    </article>
  );
}

export default async function Quests({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ type?: string; tab?: string; by?: string }> }) {
  const { dojo } = await params;
  const { type, tab, by } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const live = d.mode === "live";
  const me = d.me?.memberId ?? null;
  const board = isLevel3(d.me) && live;
  const cur = d.dojo.currency;
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const task = (id: string) => d.tasks.find((t) => t.id === id);
  const today = clubToday();
  // A taikai quest expires once its tournament day is over (Sò, 2026-12-16): it leaves the board and My quests for the
  // Expired list, where the members on it can still report it.
  const expired = (c: { taskId: string; status: string }) => claimExpired(task(c.taskId), c.status, today);
  const mineOpen = me ? d.taskClaims.filter((c) => c.memberId === me && holdsSlot(c.status) && !expired(c)) : [];
  // Taikai quests don't take a slot (Sò, 2026-12-05).
  const used = mineOpen.filter((c) => !isTaikai(task(c.taskId) ?? { category: "" })).length;
  const abandoned = me ? abandonsThisSemester(d, me) : 0;
  const freeLeft = Math.max(0, FREE_ABANDONS - abandoned);
  const admin = isAdmin(d.me);
  const manages = (t: Task | undefined) => !!t && live && (board || (t.postedAs === "self" && t.posterMember === me));
  // Who approves a quest a board member proposed: that board's Head (any Head for a club quest), or owner/admin; never the poster.
  const approves = (t: Task) => !!me && t.posterMember !== me && (admin || d.boards.some((x) => x.memberId === me && x.position === "head" && (t.postedAs === "club" || x.board === t.postedAs)));
  const onBoard = d.tasks.filter((t) => t.active && t.approval === "approved" && !taikaiExpired(t, today) && (!type || t.category === type));
  const removed = d.tasks.filter((t) => !t.active && t.approval !== "pending" && manages(t) && !(t.postedAs === "self" && t.escrow === 0 && t.approval === "approved" && d.taskClaims.some((c) => c.taskId === t.id && c.status === "approved")));
  const bal = balances(d);
  const st = standings(d);
  // Daily gacha (Sò, 2026-12-08; SQL 29).
  // Gacha state and pending creative entries load side by side (speed pass, Sò 2026-12-16).
  const creativeP = admin && live ? loadSubmissions(d, { status: "pending" }).then((r) => r.subs) : Promise.resolve([]);
  // The member's own Creative entries, shown with their review details on each Creative quest card (Sò, 2026-12-17).
  const hasCreative = d.tasks.some((t) => t.category === "creative" && t.active && t.approval === "approved");
  const myEntriesP = me && live && hasCreative ? loadSubmissions(d).then((r) => r.subs.filter((s) => s.member_id === me && s.status !== "withdrawn")) : Promise.resolve([] as Submission[]);
  const g = me && live ? await loadGacha(d) : null;
  const gachaProps = g ? gachaCard(g, bal.get(me!) ?? 0, cur) : null;
  const prizeIcon = (k: string) => [...(g?.rules.table ?? []), ...(g?.rules.free.table ?? [])].find((p) => p.key === k)?.icon ?? "🎁";
  const PAID: Record<string, string> = { free: "free", shc: "paid", bundle: "bundle", ticket: "ticket" };
  // Side tabs (Sò, 2026-12-08): the quest board and the member's own gacha history.
  const tabs = me && live ? (
    <nav className="flex gap-1 overflow-x-auto border-b border-line text-sm" aria-label="Quest page sections">
      {[{ key: "", label: "Quest board", href: `/d/${dojo}/quests` }, { key: "history", label: "My quest history", href: `/d/${dojo}/quests?tab=history` }, { key: "posted", label: "Posting history", href: `/d/${dojo}/quests?tab=posted` }, { key: "gacha", label: "Gacha history", href: `/d/${dojo}/quests?tab=gacha` }].map((x) => (
        <Link key={x.key} href={x.href} aria-current={(tab ?? "") === x.key ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2 font-semibold ${(tab ?? "") === x.key ? "border-brand text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}>{x.label}</Link>
      ))}
    </nav>
  ) : null;
  if (tab === "gacha" && g) {
    const sign = (n: number) => (n > 0 ? `+${fmtNum(n)}` : fmtNum(n));
    const total = g.mine.reduce((a, p) => a + p.net, 0);
    return (
      <div className="space-y-6">
        <h1 className="h-display text-4xl font-semibold">Quest board</h1>
        {tabs}
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="h-display text-2xl font-semibold">Gacha history</h2>
            {g.mine.length > 0 && <span className="text-sm text-ink-soft">Last {g.mine.length} pulls: <b className={`num ${total > 0 ? "text-ok" : total < 0 ? "text-shu" : "text-ink"}`}>{sign(total)} {cur}</b></span>}
          </div>
          {g.mine.length === 0 ? <p className="text-sm text-ink-soft">No pulls yet. <Link href={`/d/${dojo}/quests#gacha`} className="underline">Pull the gacha</Link>.</p> : (
            <ul className="card divide-y divide-line text-sm">
              {g.mine.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span><span className="num text-ink-soft">{p.pulledOn}</span> · <span aria-hidden>{prizeIcon(p.prizeKey)}</span> {p.prizeLabel}{p.kind === "duty" ? ` · ${p.item?.name ?? "hayasuburi owed"}` : p.item ? ` · ${p.item.name} (in your inventory)` : ""}{p.tickets ? ` · +${p.tickets} ticket${p.tickets > 1 ? "s" : ""}` : ""}{p.kind === "secret" ? " · Sò will hand it over" : ""}
                    <span className="ml-1 rounded-full border border-line px-1.5 text-[10px] uppercase tracking-wider text-ink-soft">{PAID[p.paid] ?? p.paid}</span>{p.pity && <span className="ml-1 rounded-full bg-[#fff6e6] px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#A16207]">pity</span>}</span>
                  <span className={`num font-semibold ${p.net > 0 ? "text-ok" : p.net < 0 ? "text-shu" : ""}`}>{p.kind === "secret" ? "🌟" : `${sign(p.net)} ${cur}`}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ink-soft">Net = what you got minus what the pull cost (free pulls cost 0, a bundle pull {Math.round(g.rules.bundle.price / g.rules.bundle.count)}, a ticket counts as {g.rules.cost}); items and tickets count at their {cur} value. {cur} prizes are already in your <Link href={`/d/${dojo}/wallet`} className="underline">wallet</Link>.</p>
        </section>
      </div>
    );
  }
  if ((tab === "history" || tab === "posted") && me && live) {
    // Quest history (Sò, 2026-12-16): "My quest history" = every quest I took and every quest I posted;
    // "Posting history" = every quest posted in the club. Quests still waiting for approval or rejected
    // show only to board members (Level 3+) and their poster.
    const nm = name;
    const claimsOf = (id: string) => d.taskClaims.filter((c) => c.taskId === id);
    const STATUS_TONE: Record<PostedStatus, string> = { waiting: "text-[#A16207]", rejected: "text-shu", open: "text-ok", expired: "text-ink-soft", done: "text-ok", withdrawn: "text-ink-soft", removed: "text-ink-soft" };
    const seesAll = isLevel3(d.me);
    const visible = d.tasks.filter((t) => t.approval === "approved" || seesAll || t.posterMember === me);
    const giver = (t: Task) => `${POSTED_AS_LABEL[t.postedAs as PostedAs] ?? "Club"}${t.posterMember ? ` · ${nm(t.posterMember)}` : ""}`;
    const qLabel = (t: Task) => { const ty = questType(t.category); const sub = questSubtype(t.category, t.subtype); return `${ty.icon} ${ty.label}${sub ? ` · ${sub}` : ""}`; };
    const postedRows = (list: Task[], showBy: boolean) => (
      <div className="card overflow-x-auto">
        <table className="tbl"><thead><tr><th>Posted</th><th>Quest</th>{showBy && <th>Given by</th>}<th className="text-right">Reward</th><th>Status</th><th className="text-right">Taken / done</th><th className="text-right">Paid out</th></tr></thead><tbody>
          {list.map((t) => {
            const cl = claimsOf(t.id);
            const st0 = postedStatus(t, cl, today);
            const n = postedTally(t, cl);
            return (
              <tr key={t.id}>
                <td className="num whitespace-nowrap text-ink-soft">{t.createdAt.slice(0, 10)}</td>
                <td><b>{t.title}</b><span className="block text-xs text-ink-soft">{qLabel(t)}{t.category === "bounty" && t.target ? ` · on ${nm(t.target)}` : ""}{isTaikai(t) && t.eventOn ? ` · ${t.eventOn}` : ""}</span></td>
                {showBy && <td className="whitespace-nowrap text-sm">{giver(t)}</td>}
                <td className="num whitespace-nowrap text-right">+{fmtNum(t.reward)}{perUnit(t) ? <span className="text-xs text-ink-soft"> / {unitName(t)}</span> : ""}</td>
                <td className={`whitespace-nowrap text-sm font-semibold ${STATUS_TONE[st0]}`}>{POSTED_STATUS_LABEL[st0]}{n.working > 0 ? <span className="block text-xs font-normal text-ink-soft">{n.working} on it now</span> : null}</td>
                <td className="num text-right">{n.takers} / {n.done}</td>
                <td className="num whitespace-nowrap text-right">{n.paid ? `${fmtNum(n.paid)} ${cur}` : "—"}</td>
              </tr>
            );
          })}
        </tbody></table>
      </div>
    );
    if (tab === "posted") {
      const byKeys = ["self", "emb", "boa", "bot", "club"] as PostedAs[];
      const list = visible.filter((t) => (!type || t.category === type) && (!by || t.postedAs === by)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const q = (k: Record<string, string | undefined>) => { const p = new URLSearchParams({ tab: "posted" }); for (const [a, v] of Object.entries({ type, by, ...k })) if (v) p.set(a, v); return `/d/${dojo}/quests?${p}`; };
      const paidAll = list.reduce((a, t) => a + postedTally(t, claimsOf(t.id)).paid, 0);
      return (
        <div className="space-y-6">
          <h1 className="h-display text-4xl font-semibold">Quest board</h1>
          {tabs}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="h-display text-2xl font-semibold">Posting history</h2>
              <span className="text-sm text-ink-soft"><b className="num text-ink">{list.length}</b> quest{list.length === 1 ? "" : "s"} · <b className="num text-ink">{fmtNum(paidAll)} {cur}</b> paid out</span>
            </div>
            <p className="text-sm text-ink-soft">Every quest posted in the club, newest first: who gave it, where it stands now, how many members took it and finished it, and what it paid.{seesAll ? " As a board member you also see quests waiting for approval and rejected ones." : ""}</p>
            <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter by type">
              <Link className={`btn py-1 ${!type ? "btn-primary" : ""}`} href={q({ type: "" })}>All types</Link>
              {QUEST_TYPES.map((t) => <Link key={t.key} className="btn py-1" style={type === t.key ? { background: t.band ?? t.color, borderColor: t.color, color: "#fff" } : { borderColor: t.color, color: t.color }} href={q({ type: t.key })}>{t.icon} {t.label}</Link>)}
            </nav>
            <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter by giver">
              <Link className={`btn py-1 ${!by ? "btn-primary" : ""}`} href={q({ by: "" })}>All givers</Link>
              {byKeys.map((k) => <Link key={k} className={`btn py-1 ${by === k ? "btn-primary" : ""}`} href={q({ by: k })}>{POSTED_AS_LABEL[k]}</Link>)}
            </nav>
            {list.length === 0 ? <p className="card p-4 text-sm text-ink-soft">No quests posted{type || by ? " with these filters" : " yet"}.</p> : postedRows(list, true)}
          </section>
        </div>
      );
    }
    const STATUS_TAKEN: Record<string, string> = { active: "On it", pending: "Reported, waiting to be confirmed", approved: "Confirmed", rejected: "Not confirmed", abandoned: "Abandoned" };
    const took = d.taskClaims.filter((c) => c.memberId === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const mine = d.tasks.filter((t) => t.posterMember === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const earned = took.filter((c) => c.status === "approved").reduce((a, c) => { const t = d.tasks.find((x) => x.id === c.taskId); return a + (t ? claimPay(t, c) : 0); }, 0);
    const penalties = took.reduce((a, c) => a + (c.penalty ?? 0), 0);
    const gave = mine.reduce((a, t) => a + postedTally(t, claimsOf(t.id)).paid, 0);
    const stat = (label: string, value: React.ReactNode) => <div className="card p-3"><div className="text-xs uppercase tracking-wider text-ink-soft">{label}</div><div className="num mt-1 text-2xl font-semibold">{value}</div></div>;
    return (
      <div className="space-y-6">
        <h1 className="h-display text-4xl font-semibold">Quest board</h1>
        {tabs}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat("Quests done", took.filter((c) => c.status === "approved").length)}
          {stat(`Earned (${cur})`, `+${fmtNum(earned)}`)}
          {stat("Quests posted", mine.length)}
          {stat(`Paid to others (${cur})`, fmtNum(gave))}
        </div>
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Quests I took</h2>
          {took.length === 0 ? <p className="card p-4 text-sm text-ink-soft">You haven&apos;t taken a quest yet. <Link href={`/d/${dojo}/quests`} className="underline">Pick one from the board</Link>.</p> : (
            <div className="card overflow-x-auto">
              <table className="tbl"><thead><tr><th>Taken</th><th>Quest</th><th>Given by</th><th>Status</th><th className="text-right">{cur}</th></tr></thead><tbody>
                {took.map((c) => {
                  const t = d.tasks.find((x) => x.id === c.taskId);
                  const exp = claimExpired(t, c.status, today);
                  const pay = c.status === "approved" && t ? claimPay(t, c) : 0;
                  return (
                    <tr key={c.id}>
                      <td className="num whitespace-nowrap text-ink-soft">{c.createdAt.slice(0, 10)}</td>
                      <td><b>{t?.title ?? "Quest"}</b>{t && <span className="block text-xs text-ink-soft">{qLabel(t)}{c.paidUnits ? ` · ${c.paidUnits} × ${fmtNum(t.reward)}` : c.units ? ` · reported ${c.units} ${unitName(t)}${c.units > 1 ? "s" : ""}` : ""}</span>}{c.note && <span className="block text-xs text-ink-soft">“{c.note}”</span>}</td>
                      <td className="whitespace-nowrap text-sm">{t ? giver(t) : "—"}</td>
                      <td className="text-sm">{exp ? `On it · tournament day ${t?.eventOn} is over, still reportable` : STATUS_TAKEN[c.status] ?? c.status}{c.decidedAt && !holdsSlot(c.status) ? <span className="num block text-xs text-ink-soft">{c.decidedAt.slice(0, 10)}</span> : null}</td>
                      <td className={`num whitespace-nowrap text-right font-semibold ${pay ? "text-ok" : c.penalty ? "text-shu" : "text-ink-soft"}`}>{pay ? `+${fmtNum(pay)}` : c.penalty ? `−${fmtNum(c.penalty)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody></table>
            </div>
          )}
          {penalties > 0 && <p className="text-xs text-ink-soft">Abandon charges so far: <b className="num">{fmtNum(penalties)} {cur}</b>.</p>}
        </section>
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Quests I posted</h2>
          <p className="text-sm text-ink-soft">Personal quests and the ones you posted for a board or the club.</p>
          {mine.length === 0 ? <p className="card p-4 text-sm text-ink-soft">You haven&apos;t posted a quest yet.{isLevel3(d.me) && <> <Link href={`/d/${dojo}/quests#post`} className="underline">Post one</Link>.</>}</p> : postedRows(mine, false)}
        </section>
      </div>
    );
  }
  const awaiting = d.tasks.filter((t) => t.approval === "pending");
  const toApprove = live && me ? awaiting.filter(approves) : [];
  const myAwaiting = awaiting.filter((t) => t.posterMember === me && !toApprove.includes(t));
  // The quest giver confirms (Sò, 2026-12-04): see confirmsQuest.
  const visibleClaim = (taskId: string) => { const t = task(taskId); return live && !!t && confirmsQuest(d, t, d.me); };
  const toConfirm = d.taskClaims.filter((c) => c.status === "pending" && visibleClaim(c.taskId));
  const inProgress = d.taskClaims.filter((c) => c.status === "active" && visibleClaim(c.taskId));
  // Creative entries waiting for the owner/admin (Sò, 2026-12-15): shown here too, each opens in a pop-up.
  const creative = await creativeP;
  const myEntries = await myEntriesP;
  const handle = me ? (d.members.find((m) => m.id === me)?.slug ?? "yourhandle") : "yourhandle";
  // Every quest is given by a board (Sò, 2026-12-17): board members post for a board they sit on, owner/admin for any board.
  const walletOf = (b: string) => `${fmtNum(bal.get(d.boardWallets.find((w) => w.board === b)?.id ?? "") ?? 0)} ${cur}`;
  const postAs = !me || !isLevel3(d.me) ? [] : BOARD_GIVERS.filter((b) => admin || d.boards.some((x) => x.memberId === me && x.board === b))
    .map((b) => ({ key: b as string, label: `${POSTED_AS_LABEL[b]}: paid from the ${POSTED_AS_LABEL[b]} wallet (${walletOf(b)})${admin ? "" : `; Head of ${POSTED_AS_LABEL[b]} approves`}` }));
  // Chores are paid out of the EMB fund (Sò, 2026-12-17), whichever board proposes them.
  const choreNote = `Chores are EMB quests, paid from the EMB wallet (${walletOf("emb")})${admin ? "" : "; Head of EMB approves"}.`;
  const posterName = (t: Task) => (t.posterMember ? name(t.posterMember) : null);
  const expiredList = d.tasks.filter((t) => t.active && t.approval === "approved" && taikaiExpired(t, today) && (!type || t.category === type) && ((!!me && t.forMembers.includes(me)) || manages(t)))
    .sort((a, b) => (b.eventOn ?? "").localeCompare(a.eventOn ?? ""));
  const roster = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  const members = roster.filter((m) => m.id !== me);
  const reason = (t: Task) => {
    if (!me) return "Sign in as a member to take quests.";
    const c = d.taskClaims.filter((x) => x.taskId === t.id && x.memberId === me);
    if (c.some((x) => holdsSlot(x.status))) return "You're on this quest.";
    if (isTaikai(t)) return !t.forMembers.includes(me) ? "Only for the members picked for this tournament." : c.some((x) => x.status === "approved") ? "You've done this one." : null;
    if (!t.repeatable && c.some((x) => x.status === "approved")) return "You've done this one.";
    if (used >= MAX_ACTIVE_QUESTS) return `You're on ${MAX_ACTIVE_QUESTS} quests. Finish or abandon one first.`;
    return null;
  };
  // A bounty shows its target's guild plate.
  const bountyTarget = (t: Task) => {
    if (isTaikai(t)) return (
      <div className="space-y-1 text-sm">
        {t.eventOn && <div><span className="text-xs font-semibold uppercase tracking-wider text-[#A16207]">Tournament day</span> <b className="num">{t.eventOn}</b></div>}
        <div className="flex flex-wrap gap-1">{t.forMembers.map((id) => <span key={id} className={`rounded-full border px-2 py-0.5 text-xs ${id === me ? "border-brand font-semibold" : "border-line"}`}>{name(id)}</span>)}</div>
      </div>
    );
    if (t.category !== "bounty" || !t.target) return null;
    const p = plateFor(d, t.target, st);
    return (
      <div className="space-y-1">
        <div className="text-xs font-semibold uppercase tracking-wider text-shu">{t.subtype === "ippon" ? "Score an ippon on" : "Win against"}</div>
        {p ? <GuildPlate p={p} dojo={dojo} size="sm" /> : <b>{name(t.target)}</b>}
      </div>
    );
  };
  const hid = (id: string) => (<><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={id} /></>);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h-display text-4xl font-semibold">Quest board</h1>
        <p className="mt-1 max-w-3xl text-ink-soft">
          Take a quest, do it, and report it. Every quest is given by a board (EMB, BoA or BoT) and paid from that board&apos;s wallet; anyone on that board, the owner or an admin confirms it and the {cur} goes to your wallet. You can hold {MAX_ACTIVE_QUESTS} quests at a time.
          Chores are EMB quests paid from the EMB fund and run a week at a time: report one after its week, and any board member (Level 3+) confirms it. Donations pay per unit: report how many you gave, and the confirmer sets how many count.
          🏆 Taikai quests are for members the board picks for an outside tournament: they land in your quests straight away, don&apos;t use a slot, can be reported from the tournament day, and dropping one is free. Once the tournament day is over the quest expires: it leaves the board for the Expired list, where you can still report it.
          Abandoning is free {FREE_ABANDONS} times each semester; after that it costs 10% of the quest&apos;s reward. Nobody confirms their own quest.
        </p>
      </div>
      {!live && <Notice>Preview: quests switch on once the database is connected.</Notice>}

      {tabs}
      {g && gachaProps && (g.rules.enabled || g.todayPull) && (
        <GachaCard dojo={dojo} currency={cur} {...gachaProps} admin={admin} />
      )}

      {me && live && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="h-display text-2xl font-semibold">My quests <span className="num text-ink-soft">{used}/{MAX_ACTIVE_QUESTS}</span></h2>
            <span className="text-sm text-ink-soft">Free abandons left this semester: <b className="num text-ink">{freeLeft}</b></span>
          </div>
          {mineOpen.length === 0 && <p className="card p-4 text-sm text-ink-soft">No quests yet. Pick one from the board below.</p>}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {mineOpen.map((c) => {
              const t = task(c.taskId);
              if (!t) return null;
              const pen = abandonPenalty(t.reward, abandoned);
              return (
                <Plate key={c.id} t={t} cur={cur} tone={c.status === "pending" ? "pending" : "active"} target={isTaikai(t) && t.eventOn ? <p className="text-sm">Tournament day <b className="num">{t.eventOn}</b>{t.eventOn === today ? <span className="text-xs text-ink-soft"> · expires tonight (still reportable after)</span> : null}</p> : undefined}>
                  {c.status === "active" ? (
                    <>
                      {isChore(t) && <p className="text-xs text-ink-soft">Week runs to <b>{choreWeekLabel(c.createdAt)}</b>. Report it after that; a board member confirms the week.</p>}
                      {isTaikai(t) && !taikaiOpen(t, today) && <p className="text-xs text-ink-soft">Report it from the tournament day on. Doesn&apos;t use a quest slot.</p>}
                      <FinishQuest dojo={dojo} claim={c.id} locked={(isChore(t) && !choreWeekOver(c.createdAt)) || (isTaikai(t) && !taikaiOpen(t, today))} units={perUnit(t) ? { name: unitName(t), max: t.maxUnits } : undefined} />
                      <form action={abandonQuest}>{hid(c.id)}<button className="text-xs text-ink-soft underline">{isTaikai(t) ? "Can't make it (free)" : `Abandon (${pen ? `costs ${fmtNum(pen)} ${cur}` : "free"})`}</button></form>
                    </>
                  ) : <p className="text-sm text-ink-soft">Reported {c.doneAt?.slice(0, 10)}{c.units ? ` · ${c.units} ${unitName(t)}${c.units > 1 ? "s" : ""}` : ""}{c.note ? `: “${c.note}”` : ""}.</p>}
                </Plate>
              );
            })}
          </div>
        </section>
      )}

      {toApprove.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Quests to approve ({toApprove.length})</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {toApprove.map((t) => (
              <li key={t.id} id={`approve-${t.id}`} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1"><b>{POSTED_AS_LABEL[t.postedAs as PostedAs]}</b> · {t.title} <span className="num text-ink-soft">(+{fmtNum(t.reward)})</span> <span className="text-xs text-ink-soft">posted by {posterName(t)}</span>{t.description && <span className="block text-xs text-ink-soft">{t.description}</span>}</span>
                <form action={approveQuestPost}>{hid(t.id)}<button className="btn btn-primary py-1 text-xs">Approve</button></form>
                <form action={rejectQuestPost}>{hid(t.id)}<button className="btn py-1 text-xs">Reject</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
      {myAwaiting.length > 0 && (
        <p className="card p-4 text-sm">Waiting for approval: {myAwaiting.map((t) => `${t.title} (${POSTED_AS_LABEL[t.postedAs as PostedAs]})`).join(", ")}.</p>
      )}

      {(toConfirm.length > 0 || inProgress.length > 0 || creative.length > 0) && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">To confirm</h2>
          <p className="text-sm text-ink-soft">Tap Details (or a Creative entry) to open everything the member sent in a pop-up and decide there.</p>
          {creative.length > 0 && (
            <div className="mt-3">
              <div className="text-xs uppercase tracking-wider text-ink-soft">🎨 Creative entries ({creative.length}) · <Link className="underline" href={`/d/${dojo}/creative#review`}>Creative Studio</Link></div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {creative.map((s) => <EntryReview key={s.id} d={d} dojo={dojo} s={s} />)}
              </div>
            </div>
          )}
          {[["Reported done", toConfirm], ["In progress", inProgress]].map(([label, list]) => (list as typeof toConfirm).length > 0 && (
            <div key={label as string} className="mt-3">
              <div className="text-xs uppercase tracking-wider text-ink-soft">{label as string} ({(list as typeof toConfirm).length})</div>
              <ul className="divide-y divide-line text-sm">
                {(list as typeof toConfirm).map((c) => {
                  const t = task(c.taskId);
                  const pu = !!t && perUnit(t);
                  const decide = c.memberId === me ? <span className="text-xs text-ink-soft">Your own: someone else confirms</span> : (
                      <>
                        <form action={approveTaskClaim} className="flex items-center gap-1">{hid(c.id)}
                          {pu && <label className="flex items-center gap-1 text-xs">Units<input name="units" type="number" min={1} max={t!.maxUnits ?? undefined} defaultValue={c.units ?? 1} required className="input num w-16 py-1" title={`Confirmed ${unitName(t!)}s to pay for`} /></label>}
                          <button className="btn btn-primary py-1 text-xs" disabled={!!t && isChore(t) && !choreWeekOver(c.createdAt)} title={t && isChore(t) && !choreWeekOver(c.createdAt) ? "Confirm once the week is over" : undefined}>Confirm &amp; pay</button>
                        </form>
                        <form action={rejectTaskClaim}>{hid(c.id)}<button className="btn py-1 text-xs">Reject</button></form>
                      </>
                    );
                  const pl = plateFor(d, c.memberId, st);
                  return (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="flex-1"><b>{name(c.memberId)}</b>: {t?.title} <span className="num text-ink-soft">(+{fmtNum(t?.reward ?? 0)}{pu ? ` per ${unitName(t!)}` : ""})</span>{pu && c.units ? <span className="text-ink-soft"> · reported <b className="num text-ink">{c.units}</b></span> : null}{t && isChore(t) ? <span className="text-xs text-ink-soft"> · week to {choreWeekLabel(c.createdAt)}</span> : null}{c.note && <span className="block text-xs text-ink-soft">“{c.note}”</span>}</span>
                    {t && (
                      <ItemDialog label="Details" title={t.title}>
                        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
                          {pl ? <GuildPlate p={pl} dojo={dojo} size="sm" /> : <b>{name(c.memberId)}</b>}
                          <dl className="grid h-fit grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                            <dt className="text-ink-soft">Member</dt><dd className="font-semibold">{name(c.memberId)}</dd>
                            <dt className="text-ink-soft">Quest</dt><dd>{questType(t.category).icon} {questType(t.category).label}{questSubtype(t.category, t.subtype) ? ` · ${questSubtype(t.category, t.subtype)}` : ""}</dd>
                            <dt className="text-ink-soft">Reward</dt><dd className="num">+{fmtNum(t.reward)} {cur}{pu ? ` per ${unitName(t)}${t.maxUnits ? `, up to ${t.maxUnits}` : ""}` : ""}</dd>
                            <dt className="text-ink-soft">Taken</dt><dd className="num">{c.createdAt.slice(0, 10)}{isChore(t) ? ` · week to ${choreWeekLabel(c.createdAt)}` : ""}</dd>
                            <dt className="text-ink-soft">Reported</dt><dd className="num">{c.doneAt ? c.doneAt.slice(0, 16).replace("T", " ") : "Not yet"}</dd>
                            {pu && <><dt className="text-ink-soft">Units</dt><dd className="num font-semibold">{c.units ?? "—"} {unitName(t)}{(c.units ?? 0) > 1 ? "s" : ""}</dd></>}
                            <dt className="text-ink-soft">Their note</dt><dd className="whitespace-pre-line">{c.note ? `“${c.note}”` : <span className="text-ink-soft">None</span>}</dd>
                          </dl>
                        </div>
                        {t.description && <p className="whitespace-pre-line rounded-lg bg-black/5 p-3 text-sm text-ink-soft">{t.description}</p>}
                        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">{decide}</div>
                      </ItemDialog>
                    )}
                    {decide}
                  </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">On the board</h2>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className={`btn py-1 ${!type ? "btn-primary" : ""}`} href={`/d/${dojo}/quests`}>All</Link>
          {QUEST_TYPES.map((t) => <Link key={t.key} className="btn py-1" style={type === t.key ? { background: t.band ?? t.color, borderColor: t.color, color: "#fff" } : { borderColor: t.color, color: t.color }} href={`/d/${dojo}/quests?type=${t.key}`}>{t.icon} {t.label}</Link>)}
        </nav>
        {onBoard.length === 0 && <p className="card p-4 text-sm text-ink-soft">No quests here right now.{board ? " Post one below." : ""}</p>}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {onBoard.map((t) => {
            const r = reason(t);
            const on = d.taskClaims.filter((c) => c.taskId === t.id && holdsSlot(c.status)).length;
            return (
              <Plate key={t.id} t={t} cur={cur} poster={t.postedAs === "self" ? posterName(t) : null} target={bountyTarget(t)}>
                {on > 0 && <p className="text-xs text-ink-soft">{on} member{on > 1 ? "s" : ""} on it now</p>}
                {t.category === "creative" && (() => {
                  // Submit right here, with the member's entries and their review details (Sò, 2026-12-17).
                  const spec = isSkinType(t.subtype) ? skinSpec(t.subtype) : null;
                  const closed = !!t.eventOn && today > t.eventOn;
                  const entries = myEntries.filter((s) => s.task_id === t.id);
                  return (
                    <div className="space-y-2">
                      {spec && <p className="text-xs text-ink-soft">{spec.shows} <Link className="underline" href={`/d/${dojo}/creative/spec#${spec.key}`}>File spec</Link>{spec.input === "file" && <> · <a className="underline" href={`/d/${dojo}/creative/template/${spec.key}`} download>Template</a></>}</p>}
                      {live && me && spec && !closed && (
                        <details className="rounded-lg border border-line p-2">
                          <summary className="cursor-pointer text-sm font-semibold">📤 Submit an entry</summary>
                          <div className="mt-3"><SubmitArtwork dojo={dojo} task={t.id} type={spec.key} handle={handle} /></div>
                        </details>
                      )}
                      {closed && <p className="text-xs text-ink-soft">Closed on {t.eventOn}: no new entries.</p>}
                      {!me && <p className="text-xs text-ink-soft">Sign in as a member to send artwork.</p>}
                      {entries.length > 0 && (
                        <details className="rounded-lg border border-line p-2" open>
                          <summary className="cursor-pointer text-sm font-semibold">My entries ({entries.length})</summary>
                          <div className="mt-2"><MyEntries d={d} dojo={dojo} subs={entries} single /></div>
                        </details>
                      )}
                      <Link href={`/d/${dojo}/creative#q-${t.id}`} className="block text-xs underline">Open in the Creative studio</Link>
                    </div>
                  );
                })()}
                {live && t.category !== "bounty" && t.category !== "creative" && !(isTaikai(t) && !t.forMembers.includes(me ?? "")) && <PickQuest dojo={dojo} task={t.id} disabled={!!r} reason={r} />}
                {t.category === "bounty" && <p className="text-xs text-ink-soft">{t.target === me ? "This bounty is on you. Stay sharp." : `Only players with a lower Elo than ${name(t.target!)} (${Math.round(st.get(t.target!)?.rating ?? 0)}) can collect it${me && st.get(me) && st.get(t.target!) && !bountyEligible(st.get(me)!.rating, st.get(t.target!)!.rating) ? ", so not you right now" : ""}. No need to pick it: a recorded bout that meets it claims it, then the bounty giver confirms.`}</p>}
                {manages(t) && (t.category !== "creative" || admin) && (
                  <details className="border-t border-line pt-2 text-sm">
                    <summary className="cursor-pointer text-ink-soft">{board ? "Board: edit, give, remove" : "Your quest: edit or withdraw"}</summary>
                    <div className="mt-2 space-y-3">
                      {board && t.postedAs !== "self" && t.category !== "bounty" && t.category !== "creative" && <AssignQuest dojo={dojo} task={t.id} members={isTaikai(t) ? roster.filter((m) => !t.forMembers.includes(m.id)) : members} />}
                      {t.category !== "creative" && <QuestEditor dojo={dojo} quest={t} roster={roster} />}
                      <form action={toggleTask}>{hid(t.id)}<button className="btn py-1 text-xs">{t.postedAs === "self" ? `Withdraw (refunds ${fmtNum(t.escrow)} ${cur}, fee kept)` : "Take off the board"}</button></form>
                    </div>
                  </details>
                )}
              </Plate>
            );
          })}
        </div>
      </section>

      {expiredList.length > 0 && (
        <section className="space-y-3">
          <h2 className="h-display text-2xl font-semibold">Expired <span className="num text-ink-soft">{expiredList.length}</span></h2>
          <p className="text-sm text-ink-soft">Taikai quests whose tournament day is over. They can&apos;t be taken or given any more, but members on them can still report them.</p>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {expiredList.map((t) => {
              const mine = me ? d.taskClaims.find((c) => c.taskId === t.id && c.memberId === me && holdsSlot(c.status)) : undefined;
              const doneBy = d.taskClaims.filter((c) => c.taskId === t.id && c.status === "approved").length;
              return (
                <Plate key={t.id} t={t} cur={cur} tone="off" target={bountyTarget(t)}>
                  <p className="text-xs text-ink-soft">Expired after {t.eventOn} · {doneBy}/{t.forMembers.length} confirmed</p>
                  {mine?.status === "active" && (
                    <>
                      <FinishQuest dojo={dojo} claim={mine.id} locked={false} units={perUnit(t) ? { name: unitName(t), max: t.maxUnits } : undefined} />
                      <form action={abandonQuest}>{hid(mine.id)}<button className="text-xs text-ink-soft underline">Didn&apos;t go (free)</button></form>
                    </>
                  )}
                  {mine?.status === "pending" && <p className="text-sm text-ink-soft">Reported {mine.doneAt?.slice(0, 10)}, waiting for confirmation.</p>}
                  {manages(t) && (
                    <details className="border-t border-line pt-2 text-sm">
                      <summary className="cursor-pointer text-ink-soft">Board: edit or remove</summary>
                      <div className="mt-2 space-y-3">
                        <QuestEditor dojo={dojo} quest={t} roster={roster} />
                        <form action={toggleTask}>{hid(t.id)}<button className="btn py-1 text-xs">Take off the board</button></form>
                      </div>
                    </details>
                  )}
                </Plate>
              );
            })}
          </div>
        </section>
      )}

      {me && live && postAs.length > 0 && (
        <section id="post" className="card space-y-3 p-4">
          <h2 className="h-display text-xl font-semibold">Post a quest</h2>
          <p className="text-sm text-ink-soft">Every quest is given by a board. Board members (Level 3) post for a board they sit on, paid from that board&apos;s wallet; it waits for that board&apos;s Head, or the owner or an admin, to approve. Owner and admins post for any board without approval, and nobody approves their own. 🧹 Chores always belong to EMB and are paid from the EMB fund, whichever board proposes them. A 🎯 bounty is a reward for beating a player, or scoring an ippon on them: only fighters with a lower Elo than that player can collect it, the first one whose recorded bout meets it gets the claim, and the bounty giver confirms it. A 🏆 taikai quest is for a tournament outside the club: the board picks who it&apos;s for, and each one is paid once when the board or an admin confirms. 🎨 Creative quests (artwork for market skins) are posted by the owner or an admin in the <Link className="underline" href={`/d/${dojo}/creative`}>Creative studio</Link>.</p>
          <QuestEditor dojo={dojo} postAs={postAs} choreNote={choreNote} feeRate={d.rules.shc.questFee ?? POSTING_FEE} balance={bal.get(me) ?? 0} currency={cur} players={members} roster={roster} />
          {removed.length > 0 && (
            <div className="border-t border-line pt-3 text-sm">
              <div className="mb-1 text-ink-soft">Off the board</div>
              {removed.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center gap-2 py-1">
                  <span className="flex-1">{questType(t.category).icon} {t.title} <span className="num text-ink-soft">(+{fmtNum(t.reward)})</span></span>
                  {t.postedAs !== "self" && <form action={toggleTask}>{hid(t.id)}<button className="text-xs underline">Put back</button></form>}
                  {!d.taskClaims.some((c) => c.taskId === t.id) && <form action={deleteTask}>{hid(t.id)}<button className="text-xs text-shu underline">Delete</button></form>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {me && live && (
        <p className="text-sm text-ink-soft">Every quest you took or posted is in <Link href={`/d/${dojo}/quests?tab=history`} className="underline">My quest history</Link>; every quest posted in the club is in <Link href={`/d/${dojo}/quests?tab=posted`} className="underline">Posting history</Link>.</p>
      )}
    </div>
  );
}
