import Link from "next/link";
import { notFound } from "next/navigation";
import { isPublisher } from "@/lib/eventsData";
import { canManagePractice } from "@/lib/practiceData";
import { balances, can, isEmb, isOfficial, lastActive, loadDojo, standings, isListed, fmtNum, orderDeciders, isBoguRental } from "@/lib/data";
import { RecalibrateForm } from "./RecalibrateForm";
import { decayOwed } from "@/lib/engine/shc";
import { Notice } from "@/components/ui";
import { approveGradeClaim, rejectGradeClaim, approveAdjustment, rejectAdjustment, decideGradeClaim, decideAdjustment, decideBuyBack, decideOrder, grantShc, paySemesterIncome, runDecay } from "../actions";
import { GameLinkForm } from "./GameLinkForm";
import { Registrations } from "./Registrations";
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
  const toConfirm = d.registrations.filter((r) => r.status === "payment_submitted");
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
      <div>
        <h1 className="h-display text-4xl font-semibold">Admin panel</h1>
        <nav aria-label="Admin sections" className="mt-3 flex flex-wrap gap-2 text-sm">
          {[
            ["#membership", isAdmin || emb ? `Membership${emb && toConfirm.length ? ` (${toConfirm.length})` : ""}` : null],
            ["#grades", grader ? `Grades${claimsToCheck.length ? ` (${claimsToCheck.length})` : ""}` : null],
            ["#orders", isAdmin || pendingOrders.length > 0 ? `Orders${pendingOrders.length ? ` (${pendingOrders.length})` : ""}` : null],
            ["#semesters", "Semesters & Season Reset"],
            ["#credits", canShc || canElo || isAdmin ? `${d.dojo.currency} & Elo` : null],
            ["#tools", "Settings & tools"],
          ].filter(([, l]) => l).map(([h, l]) => <a key={h} href={h!} className="rounded-full border border-line px-3 py-1 hover:bg-washi">{l}</a>)}
          {can(d.me, "grade") && <Link href={`/d/${dojo}/admin/grading`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Grading →</Link>}
          {isPublisher(d) && <Link href={`/d/${dojo}/admin/events`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Event types →</Link>}
          {(isAdmin || emb) && <Link href={`/d/${dojo}/admin/dashboard`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Activity dashboard →</Link>}
          {(isAdmin || emb) && <Link href={`/d/${dojo}/admin/transactions`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Transaction history →</Link>}
          {canManagePractice(d) && <Link href={`/d/${dojo}/admin/practice`} className="rounded-full border border-line px-3 py-1 hover:bg-washi">Practice schedule →</Link>}
        </nav>
      </div>

      {isAdmin ? (
        <section id="membership" className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="h-display text-xl font-semibold">Membership</h2>
            <p className="text-sm text-ink-soft">{d.members.filter((m) => isListed(m)).length} members{emb ? <> · <b className={toConfirm.length ? "text-shu" : ""}>{toConfirm.length} waiting for approval</b></> : null}. Add and approve members, set access levels and board seats, edit profiles or remove members in one place.</p>
          </div>
          <Link className="btn btn-primary" href={`/d/${dojo}/admin/members`}>Open Membership</Link>
        </section>
      ) : emb ? <div id="membership"><Registrations d={d} dojo={dojo} /></div> : null}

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

      {(() => {
        const closed = new Set(d.rules.closedSeasons ?? []);
        const toClose = sems.filter((x) => x.endsOn < today && !closed.has(x.id));
        return (
          <section id="semesters" className="card p-4">
            <span id="season-reset" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="h-display text-xl font-semibold">Semesters &amp; Season Reset</h2>
              <Link className="btn" href={`/d/${dojo}/admin/season`}>Season reset &amp; history</Link>
            </div>
            <p className="text-sm text-ink-soft">
              Board members, admins and the owner set the dates. The current semester sets when semester income is due, how long without activity wipes a balance, and the buy-back window. Each season is one semester: closing it pays the rank bonus, gives the season titles and pays the next income. Elo carries over.
              {curSem ? <> Now: <b>{curSem.name}</b> ({curSem.startsOn} to {curSem.endsOn}, {semesterDays(curSem)} days).</> : <> <b>No semester covers today</b>, so the default numbers apply ({d.rules.shc.decay?.wipeAfterDays ?? "∞"}-day wipe, {d.rules.shc.buyBack.windowDays}-day buy-back window).</>}
              {nextSem && <> Next: <b>{nextSem.name}</b> from {nextSem.startsOn}.</>}
            </p>
            {toClose.length > 0 && <p className="mt-2 rounded-lg bg-washi p-2 text-sm"><b>Season ready to close:</b> {toClose.map((x) => <Link key={x.id} className="underline" href={`/d/${dojo}/admin/season?semester=${x.id}`}>{x.name}</Link>).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, ", ", el] : [el]), [])}</p>}
            <div className="mt-2">
              {sems.map((x) => (
                <SemesterRow key={x.id + x.startsOn + x.endsOn + x.name} dojo={dojo} s={x} current={x.id === curSem?.id}
                  season={{ href: `/d/${dojo}/admin/season?semester=${x.id}`, label: closed.has(x.id) ? "Season history" : x.endsOn < today ? "Close season" : "Season preview" }} />
              ))}
              <SemesterRow dojo={dojo} />
            </div>
          </section>
        );
      })()}

      <div id="credits" className="space-y-6">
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

      <section id="tools" className="card p-4">
        <h2 className="h-display text-xl font-semibold">Settings &amp; tools</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {(isAdmin || emb) && <Link className="btn" href={`/d/${dojo}/admin/dashboard`}>Activity dashboard</Link>}
          {(isAdmin || emb) && <Link className="btn" href={`/d/${dojo}/admin/transactions`}>Transaction history</Link>}
          {canShc && <Link className="btn" href={`/d/${dojo}/admin/market`}>Market prices</Link>}
          {can(d.me, "grade") && <Link className="btn" href={`/d/${dojo}/admin/grading`}>Grading</Link>}
          <Link className="btn" href={`/d/${dojo}/admin/bogu`}>Bogu status</Link>
          {canManagePractice(d) && <Link className="btn" href={`/d/${dojo}/admin/practice`}>Practice schedule</Link>}
          <Link className="btn" href={`/d/${dojo}/quests`}>Quests</Link>
          {isAdmin && <Link className="btn" href={`/d/${dojo}/admin/modifiers`}>Buffs &amp; nerfs</Link>}
          {isAdmin && <Link className="btn" href={`/d/${dojo}/admin/terms`}>Terms &amp; Charter</Link>}
          {isAdmin ? <Link className="btn" href={`/d/${dojo}/admin/ranks`}>Tiers &amp; achievements</Link> : <Link className="btn" href={`/d/${dojo}/admin/ranks#title-icons`}>Title icons</Link>}
          <Link className="btn" href={`/d/${dojo}/shiai/live`}>Live recorder</Link>
        </div>
        {isAdmin && (
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-sm font-semibold">Kendo Game link</h3>
            <p className="text-xs text-ink-soft">Shown on the Kendo Game page.</p>
            <GameLinkForm dojo={dojo} url={d.rules.extras?.kendoGameUrl ?? ""} note={d.rules.extras?.kendoGameNote ?? ""} />
          </div>
        )}
      </section>
    </div>
  );
}
