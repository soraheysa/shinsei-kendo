import { notFound } from "next/navigation";
import { LEVELS, balances, can, isEmb, isOfficial, lastActive, levelLabel, loadDojo, standings, isListed, fmtNum, orderDeciders, isBoguRental } from "@/lib/data";
import { RecalibrateForm } from "./RecalibrateForm";
import { decayOwed } from "@/lib/engine/shc";
import { Notice } from "@/components/ui";
import { fmtFee } from "../join/JoinForm";
import { addMember, restoreMember, deleteMember, approveGradeClaim, rejectGradeClaim, approveAdjustment, rejectAdjustment, confirmRegistration, unpaidRegistration, rejectRegistration, decideGradeClaim, decideAdjustment, decideBuyBack, decideOrder, decideRegistration, grantShc, paySemesterIncome, runDecay } from "../actions";
import { AccessRow, GameLinkForm } from "./AccessRow";
import { SemesterRow } from "./SemesterForm";
import { clubToday, currentSemester, incomeMemo, nextSemester, semesterDays, sortSemesters } from "@/lib/engine/semester";
import { gradeLabel } from "@/lib/engine/access";
import { AssignGradeForm } from "./GradeForms";
import { supabaseService } from "@/lib/supabase/server";

export default async function Admin({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isOfficial(d.me)) return <Notice tone="warn">Admins only.</Notice>;
  const emb = isEmb(d.me);
  const byId = new Map(d.members.map((m) => [m.id, m]));
  const bal = balances(d);
  const pendingOrders = d.orders.filter((o) => o.status === "pending");
  const isAdmin = ["owner", "admin"].includes(d.me!.role!);
  const canShc = can(d.me, "grant_shc"), canElo = can(d.me, "adjust_elo") || can(d.me, "propose_elo");
  const now = new Date();
  const active = lastActive(d);
  const decayRows = d.members.filter((m) => isListed(m)).map((m) => ({
    m,
    last: active.get(m.id) ?? null,
    owed: decayOwed(active.get(m.id) ?? d.ledger.find((l) => l.to === m.id)?.createdAt ?? null, d.ledger.filter((l) => l.kind === "decay" && l.from === m.id).map((l) => l.createdAt).sort().pop() ?? null, now, bal.get(m.id) ?? 0, d.rules.shc),
  })).filter((r) => r.owed.amount > 0);
  const toConfirm = d.registrations.filter((r) => r.status === "payment_submitted").reverse();
  const awaitingPayment = d.registrations.filter((r) => r.status === "pending_payment");
  const reg = d.rules.registration;
  const typeLabel = (k: string) => reg.memberTypes.find((t) => t.key === k)?.label ?? k;
  const today = clubToday();
  const sems = sortSemesters(d.rules.semesters ?? []);
  const curSem = currentSemester(sems, today);
  const nextSem = nextSemester(sems, today);
  const incomeDue = curSem && !d.ledger.some((l) => l.kind === "income" && l.memo === incomeMemo(curSem)) ? curSem : null;
  const openBuyBacks = d.buyBacks.filter((b) => ["requested", "assigned"].includes(b.status));
  const grader = can(d.me, "grade");
  const claimsToCheck = grader && d.mode === "live" ? d.gradeClaims.filter((c) => c.status === "pending" && c.memberId) : [];
  const certUrls = new Map<string, string>();
  for (const c of claimsToCheck) {
    const { data } = await supabaseService().storage.from("certificates").createSignedUrl(c.certificatePath, 600);
    if (data?.signedUrl) certUrls.set(c.id, data.signedUrl);
  }
  const recentGrades = [...d.gradeEvents].reverse().slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="h-display text-4xl font-semibold">Admin desk</h1>
        {(
          <div className="flex flex-wrap gap-2">
            {canShc && <a className="btn" href={`/d/${dojo}/admin/market`}>Market prices</a>}
            <a className="btn" href={`/d/${dojo}/admin/bogu`}>Bogu status</a>
            <a className="btn" href={`/d/${dojo}/quests`}>Quests</a>
            {isAdmin && <a className="btn btn-primary" href={`/d/${dojo}/admin/members`}>Member directory (emails &amp; personal info)</a>}
            {isAdmin && <a className="btn" href={`/d/${dojo}/admin/modifiers`}>Buffs &amp; nerfs</a>}
            {isAdmin ? <a className="btn" href={`/d/${dojo}/admin/ranks`}>Tiers &amp; achievements</a> : <a className="btn" href={`/d/${dojo}/admin/ranks#title-icons`}>Title icons</a>}
          </div>
        )}
      </div>
      <p className="text-ink-soft">Log bouts with the <a className="underline" href={`/d/${dojo}/shiai/live`}>live recorder</a>. Prices, roster, roles and rule numbers are edited in the Supabase dashboard for now.</p>

      {emb && (
        <section id="applications" className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">EMB: registrations to confirm ({toConfirm.length})</h2>
          <p className="px-4 text-xs text-ink-soft">Check the person is a club member (and the transfer, if a fee applies), then confirm. Confirming gives a member number and referral code{reg.referralReward > 0 ? `, and pays the referrer ${reg.referralReward} ${d.dojo.currency}` : ""}.</p>
          <div className="space-y-3 p-4">
            {toConfirm.length === 0 && <p className="text-sm text-ink-soft">Nobody waiting.</p>}
            {toConfirm.map((r) => {
              const referrer = r.referredBy ? byId.get(r.referredBy) : undefined;
              return (
                <div key={r.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <b className="text-lg">{r.displayName}</b>{r.fullName && <span className="text-ink-soft">{r.fullName}</span>}
                    <span className="rounded-full border border-line px-2 text-xs">{typeLabel(r.memberType)}</span>
                    <span className="rounded-full border border-line px-2 text-xs text-ok">✓ email verified</span>
                    {r.rmitEmail ? <span className="rounded-full border border-line px-2 text-xs text-ok">✓ RMIT email</span> : <span className="rounded-full border border-line px-2 text-xs text-ink-soft">personal email</span>}
                    {referrer && <span className="rounded-full border border-line px-2 text-xs text-ai">referred by {referrer.name}</span>}
                    {d.gradeClaims.filter((c) => c.registrationId === r.id && c.status === "pending").map((c) => <span key={c.id} className="rounded-full border border-line px-2 text-xs">claims {gradeLabel(c.grade)}, BoT verifies after you confirm</span>)}
                    {r.declaredGrade && <span className="rounded-full border border-line px-2 text-xs text-ink-soft">says {gradeLabel(r.declaredGrade)}, no certificate yet (counts as ungraded until verified)</span>}
                  </div>
                  <div className="mt-2 text-sm">{r.email} · registered {r.createdAt.slice(0, 10)}</div>
                  {r.feeDue > 0 && (
                    <div className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">Fee <b>{fmtFee(r.feeDue, reg.feeCurrency)}</b> · transfer ref <b className="num">{r.paymentReference}</b> · submitted {r.paymentSubmittedAt?.slice(0, 10)}</div>
                  )}
                  <form action={decideRegistration} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={r.id} />
                    <select name="level" className="input w-auto" defaultValue="non_shiaisha" aria-label="Level">
                      <option value="shiaisha">L4 · Shiaisha (bogu)</option><option value="non_shiaisha">L5 · Non-shiaisha</option>
                    </select>
                    <label className="text-sm">Welcome {d.dojo.currency} <input name="welcome" type="number" min={0} className="input inline w-24" defaultValue={d.rules.shc.semesterIncome} /></label>
                    <input name="note" className="input max-w-xs" placeholder="Note to applicant (optional)" />
                    <button formAction={confirmRegistration} className="btn btn-primary">{r.feeDue > 0 ? "Payment received: confirm" : "Confirm"}</button>
                    {r.feeDue > 0 && <button formAction={unpaidRegistration} className="btn">Can&apos;t find payment</button>}
                    <button formAction={rejectRegistration} className="btn">Reject</button>
                  </form>
                </div>
              );
            })}
            {awaitingPayment.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-ink-soft">Applied, waiting for payment ({awaitingPayment.length})</summary>
                <ul className="mt-2 space-y-1">
                  {awaitingPayment.map((r) => <li key={r.id}>{r.displayName} · {typeLabel(r.memberType)} · {fmtFee(r.feeDue, reg.feeCurrency)} · applied {r.createdAt.slice(0, 10)}{r.adminNote && <span className="text-shu"> · {r.adminNote}</span>}</li>)}
                </ul>
              </details>
            )}
          </div>
        </section>
      )}

      {grader && (
        <section id="grades" className="card space-y-4 p-4">
          <div>
            <h2 className="h-display text-xl font-semibold">Grades (Board of Training and above)</h2>
            <p className="text-xs text-ink-soft">Members can&apos;t set their own grade. Assign 9 kyu to 3 kyu after club exams; confirm 2 kyu and above from the certificate members send. Every change is kept in the grade history.</p>
          </div>
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Certificates to check ({claimsToCheck.length})</h3>
            {claimsToCheck.length === 0 && <p className="text-sm text-ink-soft">Nothing waiting.</p>}
            {claimsToCheck.map((c) => {
              const m = byId.get(c.memberId!);
              return (
                <div key={c.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-baseline gap-2 text-sm">
                    <b>{m?.name ?? "Member"}</b><span>claims <b>{gradeLabel(c.grade)}</b></span>
                    <span className="text-ink-soft">now {gradeLabel(m?.grade)}{m?.grade && !m.gradeVerified ? " (self-declared)" : ""}</span>
                    <span className="text-ink-soft">· issued {c.issuedOn}, {c.issuedPlace} · sent {c.createdAt.slice(0, 10)}</span>
                    {certUrls.get(c.id) ? <a className="underline" href={certUrls.get(c.id)} target="_blank" rel="noreferrer">View certificate</a> : <span className="text-shu">certificate link unavailable</span>}
                  </div>
                  <form action={decideGradeClaim} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={c.id} />
                    <input name="note" className="input max-w-xs" placeholder="Note to member (optional)" />
                    <button formAction={approveGradeClaim} className="btn btn-primary">Confirm grade</button>
                    <button formAction={rejectGradeClaim} className="btn">Reject</button>
                  </form>
                </div>
              );
            })}
          </div>
          <div className="space-y-2 border-t border-line pt-3">
            <h3 className="text-sm font-semibold">Assign a grade</h3>
            <AssignGradeForm dojo={dojo} members={d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name, grade: m.grade ?? null }))} />
          </div>
          {recentGrades.length > 0 && (
            <details className="border-t border-line pt-3 text-sm">
              <summary className="cursor-pointer text-ink-soft">Recent grade changes</summary>
              <ul className="mt-2 space-y-1">
                {recentGrades.map((g) => <li key={g.id}>{g.createdAt.slice(0, 10)} · {byId.get(g.memberId)?.name ?? "?"}: {gradeLabel(g.from)} → <b>{gradeLabel(g.to)}</b> · {g.source === "claim" ? "certificate confirmed" : "assigned"}{g.note ? ` · ${g.note}` : ""}</li>)}
              </ul>
            </details>
          )}
        </section>
      )}

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <section className="card overflow-x-auto">
            <div className="flex items-baseline justify-between gap-2 px-4 pt-4">
              <h2 className="h-display text-xl font-semibold">Members, access levels &amp; boards</h2>
              <a className="text-sm underline" href={`/d/${dojo}/admin/members`}>Contact &amp; personal details →</a>
            </div>
            <p className="px-4 pb-2 text-xs text-ink-soft">
              L1 Owner · L2 Admin · L3 Board (EMB: approves members, no Elo changes · BoA: discipline, no approvals or Elo · BoT: proposes Elo changes for Admin approval, no approvals or {d.dojo.currency} grants) · L4 Shiaisha: challenge and bet · L5 Non-shiaisha: bet.
              Recorder lets anyone log shiai (the Shiai tab and live recorder) without other powers. Admins and board members need at least one board. EMB can&apos;t join another board. BoT and BoA can&apos;t be Head or Deputy of each other.
            </p>
            <div className="border-t border-line">
              {d.members.filter((m) => isListed(m)).map((m) => (
                <AccessRow key={m.id} dojo={dojo} canOwner={d.me!.role === "owner"}
                  member={{ id: m.id, name: m.name, role: m.role, bogu: Boolean(m.bogu), recorder: Boolean(m.recorder), no: m.membershipNo, grade: `${levelLabel(m.role)} · ${gradeLabel(m.grade)}`, self: m.id === d.me!.memberId }}
                  levels={LEVELS.map(({ role, label, level }) => ({ role, label, level }))}
                  seats={Object.fromEntries(d.boards.filter((b) => b.memberId === m.id).map((b) => [b.board, b.position]))} />
              ))}
            </div>
            {d.members.some((m) => !m.isBank && m.active === false) && (
              <details className="border-t border-line px-4 py-3 text-sm">
                <summary className="cursor-pointer text-ink-soft">Removed members ({d.members.filter((m) => !m.isBank && m.active === false).length})</summary>
                <ul className="mt-2 space-y-2">
                  {d.members.filter((m) => !m.isBank && m.active === false).map((m) => {
                    const history = [...d.matches, ...d.pending].some((x) => x.red === m.id || x.white === m.id) || d.ledger.some((l) => l.from === m.id || l.to === m.id);
                    return (
                      <li key={m.id} className="flex flex-wrap items-center gap-2">
                        <span className="flex-1">{m.name}</span>
                        <form action={restoreMember} className="flex gap-1">
                          <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="member" value={m.id} />
                          <button className="btn py-1 text-xs">Restore</button>
                          {!history && <button formAction={deleteMember} className="btn py-1 text-xs" title="No bouts or credit history, so it can be deleted for good">Delete for good</button>}
                        </form>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs text-ink-soft">Restored members come back as Shiaisha or Non-shiaisha; set their level again if needed.</p>
              </details>
            )}
          </section>
          <div className="space-y-6">
            <section className="card p-4">
              <h2 className="h-display text-xl font-semibold">Add member directly</h2>
              <form action={addMember} className="mt-2 space-y-2">
                <input type="hidden" name="dojo" value={dojo} />
                <input name="name" className="input" placeholder="Name on the ladder" required />
                <input name="email" type="email" className="input" placeholder="Email (links on first sign-in)" />
                <select name="level" className="input" defaultValue="shiaisha"><option value="shiaisha">L4 · Shiaisha (bogu)</option><option value="non_shiaisha">L5 · Non-shiaisha</option></select>
                <button className="btn btn-primary">Add</button>
              </form>
            </section>
            <section className="card p-4">
              <h2 className="h-display text-xl font-semibold">Kendo Game link</h2>
              <p className="text-xs text-ink-soft">Shown on the Kendo Game page.</p>
              <GameLinkForm dojo={dojo} url={d.rules.extras?.kendoGameUrl ?? ""} note={d.rules.extras?.kendoGameNote ?? ""} />
            </section>
          </div>
        </div>
      )}

      {(isAdmin || pendingOrders.length > 0) && (
        <section id="orders" className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Item orders &amp; bogu rentals ({pendingOrders.length})</h2>
          <p className="px-4 text-sm text-ink-soft">Club items need the EMB CFO, then the Head of EMB. {d.dojo.currency} is taken when the Head approves. Bogu rentals need any EMB member to confirm a set is free; the fee is held and refunded if denied. With no CFO or Head seated, the owner or an admin signs that step.</p>
          <table className="tbl mt-2"><tbody>
            {pendingOrders.length === 0 && <tr><td className="text-ink-soft">Nothing waiting.</td></tr>}
            {pendingOrders.map((o) => (
              <tr key={o.id}>
                <td className="num text-ink-soft">{o.createdAt.slice(0, 10)}</td>
                <td><b>{byId.get(o.memberId)?.name}</b> <span className="text-ink-soft">({fmtNum(bal.get(o.memberId) ?? 0)} {d.dojo.currency})</span></td>
                <td>{o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}{o.targetId && <span className="text-ink-soft"> → {byId.get(o.targetId)?.name}</span>}{o.note && !isBoguRental(o) && <div className="text-xs text-ink-soft">{o.note}</div>}</td>
                <td className="num text-right font-semibold">{fmtNum(o.total)}</td>
                <td className="text-xs text-ink-soft">{isBoguRental(o) ? `Bogu rental · ${d.dojo.currency} held · any EMB confirms` : o.stage === "cfo" ? "Waiting for EMB CFO" : "Waiting for Head of EMB"}</td>
                <td className="text-right whitespace-nowrap">
                  {orderDeciders(d, o).includes(d.me!.memberId ?? "") ? <><form action={decideOrder} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="approve" /><button className="btn btn-primary py-1 text-xs">Approve</button></form>{" "}
                  <form action={decideOrder} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="reject" /><button className="btn py-1 text-xs">Reject</button></form></> : <span className="text-xs text-ink-soft">Not your step</span>}
                </td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}

      <section id="semesters" className="card p-4">
        <h2 className="h-display text-xl font-semibold">Semesters</h2>
        <p className="text-sm text-ink-soft">
          Board members, admins and the owner set the dates. The current semester sets when semester income is due, how long without activity wipes a balance, and the buy-back window.
          {curSem ? <> Now: <b>{curSem.name}</b> ({curSem.startsOn} to {curSem.endsOn}, {semesterDays(curSem)} days).</> : <> <b>No semester covers today</b>, so the default numbers apply ({d.rules.shc.decay?.wipeAfterDays ?? "∞"}-day wipe, {d.rules.shc.buyBack.windowDays}-day buy-back window).</>}
          {nextSem && <> Next: <b>{nextSem.name}</b> from {nextSem.startsOn}.</>}
        </p>
        <div className="mt-2">
          {sems.map((x) => <SemesterRow key={x.id + x.startsOn + x.endsOn + x.name} dojo={dojo} s={x} current={x.id === curSem?.id} />)}
          <SemesterRow dojo={dojo} />
        </div>
      </section>

      {(() => {
        const closed = new Set(d.rules.closedSeasons ?? []);
        const toClose = sems.filter((x) => x.endsOn < today && !closed.has(x.id));
        return (
          <section id="season-reset" className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="h-display text-xl font-semibold">Season reset</h2>
              <a className="btn" href={`/d/${dojo}/admin/season`}>Open season reset</a>
            </div>
            <p className="text-sm text-ink-soft">Each season is one semester. Closing a season pays the rank bonus by end-of-season tier, gives the season titles, pays the next semester&apos;s income, and starts the seasonal achievements again. Elo carries over.</p>
            {toClose.length > 0
              ? <p className="mt-2 rounded-lg bg-washi p-2 text-sm"><b>Ready to close:</b> {toClose.map((x) => <a key={x.id} className="underline" href={`/d/${dojo}/admin/season?semester=${x.id}`}>{x.name}</a>).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, ", ", el] : [el]), [])}</p>
              : <p className="mt-2 text-sm text-ink-soft">{curSem ? `${curSem.name} closes after ${curSem.endsOn}.` : "No finished season waiting."}</p>}
          </section>
        );
      })()}

      {canShc && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card p-4">
            <h2 className="h-display text-xl font-semibold">Semester income</h2>
            <p className="text-sm text-ink-soft">Once per semester, from its start date. Bogu members (shiaisha) get the amount below; board seats add a bonus on top, whether or not they have bogu: member +{d.rules.shc.seatBonus?.member ?? 50}, deputy or CFO +{d.rules.shc.seatBonus?.deputy ?? 75}, head +{d.rules.shc.seatBonus?.head ?? 100} (highest seat only). Non-bogu members without a seat get nothing.</p>
            {incomeDue ? <p className="mt-2 rounded-lg bg-washi p-2 text-sm"><b>Due now:</b> {incomeDue.name} started {incomeDue.startsOn} and hasn&apos;t been paid.</p>
              : curSem ? <p className="mt-2 text-sm text-ok">{curSem.name} has been paid.</p>
              : <p className="mt-2 text-sm text-ink-soft">Set the semesters above to see when it&apos;s due.</p>}
            <form action={paySemesterIncome} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="dojo" value={dojo} />
              <input name="amount" type="number" min={1} className="input max-w-28" defaultValue={d.rules.shc.semesterIncome} />
              <input name="label" className="input max-w-64" placeholder="e.g. Semester income · Semester 1, 2027" defaultValue={incomeDue ? incomeMemo(incomeDue) : ""} required />
              <button className="btn btn-primary">Pay semester income</button>
            </form>
          </section>
          <section className="card p-4">
            <h2 className="h-display text-xl font-semibold">Inactivity decay</h2>
            {d.rules.shc.decay ? (
              <>
                <p className="text-sm text-ink-soft">{d.rules.shc.decay.percentPerDay}%/day after {d.rules.shc.decay.graceDays} days without a bout or quest; wiped after {d.rules.shc.decay.wipeAfterDays ?? "∞"} days. Decayed credit returns to the Central Bank.</p>
                <ul className="mt-2 text-sm">
                  {decayRows.length === 0 && <li className="text-ink-soft">Nobody owes decay right now.</li>}
                  {decayRows.map((r) => <li key={r.m.id}>{r.m.name}: <b className="num">−{r.owed.amount}</b> <span className="text-ink-soft">(last bout {r.last ?? "never"})</span></li>)}
                </ul>
                {decayRows.length > 0 && (
                  <form action={runDecay} className="mt-3"><input type="hidden" name="dojo" value={dojo} /><button className="btn btn-danger">Post decay</button></form>
                )}
              </>
            ) : <p className="text-sm text-ink-soft">Switched off.</p>}
          </section>
        </div>
      )}

      {isAdmin && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Buy-backs ({openBuyBacks.length})</h2>
          <table className="tbl mt-2"><tbody>
            {openBuyBacks.length === 0 && <tr><td className="text-ink-soft">No open buy-backs.</td></tr>}
            {openBuyBacks.map((b) => (
              <tr key={b.id}>
                <td><b>{byId.get(b.memberId)?.name}</b></td>
                <td>Level {b.level}: {b.challenge}</td>
                <td className="num text-right">+{b.reward}</td>
                <td className="whitespace-nowrap text-right">
                  <form action={decideBuyBack} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={b.id} /><input type="hidden" name="decision" value="completed" /><button className="btn btn-primary py-1 text-xs">Completed</button></form>{" "}
                  <form action={decideBuyBack} className="inline"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={b.id} /><input type="hidden" name="decision" value="failed" /><button className="btn py-1 text-xs">Failed</button></form>
                </td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}

      {(canShc || canElo) && (() => {
        const t = standings(d);
        const rows = d.members.filter((m) => isListed(m)).map((m) => ({ id: m.id, name: m.name, rating: t.get(m.id)?.rating ?? d.rules.elo.defaultRating, tier: t.get(m.id)?.tier.name ?? "", balance: bal.get(m.id) ?? 0 })).sort((a, b) => b.rating - a.rating);
        return (
          <section id="recalibrate" className="card">
            <div className="p-4 pb-2">
              <h2 className="h-display text-xl font-semibold">Recalibrate Elo and {d.dojo.currency}</h2>
              <p className="text-sm text-ink-soft">Type the new value next to any player and leave the rest blank. Each change is saved as a logged adjustment with your reason, so bout history stays intact.</p>
            </div>
            {d.pendingAdjustments.length > 0 && (
              <div className="mx-4 mb-3 rounded-xl border border-line p-3 text-sm">
                <div className="font-semibold">Elo changes proposed by BoT ({d.pendingAdjustments.length})</div>
                <ul className="mt-2 space-y-2">
                  {d.pendingAdjustments.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-2">
                      <span className="flex-1">{byId.get(a.member)?.name ?? "—"} <b className="num">{a.delta > 0 ? "+" : ""}{Math.round(a.delta)}</b> · {a.reason} <span className="text-xs text-ink-soft">{a.createdAt.slice(0, 10)}</span></span>
                      {can(d.me, "adjust_elo") ? (
                        <form action={decideAdjustment} className="flex gap-1">
                          <input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={a.id} />
                          <button formAction={rejectAdjustment} className="btn py-1 text-xs">Reject</button>
                          <button formAction={approveAdjustment} className="btn btn-primary py-1 text-xs">Approve</button>
                        </form>
                      ) : <span className="text-xs text-ink-soft">Waiting for Admin</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <RecalibrateForm dojo={dojo} rows={rows} currency={d.dojo.currency} disabled={d.mode !== "live"} showElo={canElo} showShc={canShc} eloNeedsApproval={!can(d.me, "adjust_elo")} />
          </section>
        );
      })()}

      {canShc && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Grant or charge {d.dojo.currency}</h2>
          <p className="text-sm text-ink-soft">For hayasuburi rewards, attendance, buy-ins or corrections. Every entry is logged with your name.</p>
          <form action={grantShc} className="mt-3 grid gap-3 sm:grid-cols-5">
            <input type="hidden" name="dojo" value={dojo} />
            <select name="direction" className="input"><option value="grant">Grant to</option><option value="charge">Charge from</option></select>
            <select name="member" className="input" required><option value="">Member</option>{d.members.filter((m) => isListed(m)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            <input name="amount" type="number" min={1} step={1} className="input" placeholder="Amount" required />
            <input name="memo" className="input" placeholder="Reason" required />
            <button className="btn btn-primary justify-center">Post</button>
          </form>
        </section>
      )}
    </div>
  );
}
