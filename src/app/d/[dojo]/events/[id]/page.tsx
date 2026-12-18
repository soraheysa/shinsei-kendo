import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import {
  activityKindOf, activitySpan, checkInState, daysBetween, addDays, directionsUrl, eventBudget, eventHeads, eventSpan, examProblem, examTargetLabel,
  googleCalendarUrl, KYU_GROUP, kyuResultLabel, myEstimate, placeUrl, vietQrUrl, vnd,
} from "@/lib/engine/events";
import { questType, taikaiExpired } from "@/lib/engine/quests";
import { sheetFor, tally } from "@/lib/engine/grading";
import { clubToday } from "@/lib/engine/semester";
import {
  canApprove, canDelete, canManage, registrationFrozen, resultsFinal, canOpenSheet, loadScores, canReadReport, canRecordResults, canSeeEmergency, canTrackPay, canWriteReport, hostBoardLabel, isExamApprover, kindOf, loadEvents, typeDefOf,
} from "@/lib/eventsData";
import { Notice, Stat } from "@/components/ui";
import { deleteActivity, markAttendance, pickDates, toggleDateVote } from "../actions";
import {
  ActivityForm, CancelForm, DeleteForm, CheckInButton, DecideForm, EditActivity, LinkQuestForm, PaidCell, ProposeDates, ReportForm, RsvpForm,
} from "../forms";
import { dateRange, dayLabel } from "../util";
import { ShareEvent } from "../share";

export const dynamic = "force-dynamic";

const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const H = ({ children }: { children: React.ReactNode }) => <div className="h-display text-xl font-semibold">{children}</div>;
const STATUS: Record<string, string> = { going: "Going", maybe: "Maybe", waitlist: "Waitlist", declined: "Can't go" };

export default async function EventPage({ params, searchParams }: { params: Promise<{ dojo: string; id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { dojo, id } = await params;
  const { created } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d, { id });
  const e = data.events[0];
  if (!data.ready) return <Notice>{d.mode === "demo" || !d.me ? "Events need the live club database. Sign in on the live site." : "Events aren't set up in the database yet (SQL 32)."}</Notice>;
  if (!e) notFound();

  const r = data.rules, def = typeDefOf(d, e), kind = kindOf(d, e), taikaiKind = kind === "taikai";
  const name = (mid: string | null) => d.members.find((m) => m.id === mid)?.name ?? "—";
  const slug = (mid: string | null) => d.members.find((m) => m.id === mid)?.slug;
  const who = (mid: string | null) => (slug(mid) ? <Link className="underline" href={`/d/${dojo}/p/${slug(mid)}`}>{name(mid)}</Link> : name(mid));
  const myId = d.me?.memberId ?? null;
  const acts = data.activities;
  const rs = data.rsvps;
  const mine = rs.find((x) => x.memberId === myId) ?? null;
  const manager = canManage(d, e);
  const budget = eventBudget(acts, rs, e.expectedPax);
  const mineEst = mine && mine.status !== "declined" ? myEstimate(budget, mine) : myEstimate(budget, { whole: true, activities: [], guests: 0 });
  const span = eventSpan(e.startsOn, e.endsOn, acts);
  const now = Date.now();
  const ended = !!span && now > span.end;
  const started = !!span && now >= span.start;
  const deadlinePassed = !!e.rsvpDeadline && now > Date.parse(e.rsvpDeadline);
  const ci = checkInState(span, now, r.checkInOpensMin);
  const days = e.startsOn && e.endsOn ? daysBetween(e.startsOn, e.endsOn) + 1 : Math.max(1, ...acts.map((a) => a.dayNo));
  const heads = eventHeads(rs);
  const going = rs.filter((x) => x.status === "going"), maybe = rs.filter((x) => x.status === "maybe"), wait = rs.filter((x) => x.status === "waitlist"), declined = rs.filter((x) => x.status === "declined");
  const location = acts.find((a) => a.address || a.place);
  const calUrl = span ? googleCalendarUrl({ title: e.title, start: span.start, end: span.end, details: `${e.description ?? ""}\n\nhttps://shinsei-challengers.vercel.app/d/${dojo}/events/${e.id}`.trim(), location: location ? [location.place, location.address].filter(Boolean).join(", ") : undefined }) : null;
  const me = d.members.find((m) => m.id === myId);
  const myDetails = d.details.find((x) => x.memberId === myId);
  const qr = e.payment.bank && e.payment.account ? vietQrUrl({ bank: e.payment.bank, account: e.payment.account, name: e.payment.name, amount: e.deposit || mineEst || null, memo: e.payment.note || `${me?.name ?? ""} ${e.title}`.trim() }) : null;
  const linked = e.linkedTask ? d.tasks.find((t) => t.id === e.linkedTask) : null;
  const examRegs = going.filter((x) => x.examTarget);
  // Grading sheets (SQL 33): BoT+ see all for the suggestion; a candidate sees their own once results are approved.
  const myReg = examRegs.find((x) => x.memberId === myId);
  const needScores = kind === "exam" && e.resultsStatus === "approved" && !!sheetFor(myReg?.examTarget);
  const scores = needScores ? await loadScores(d, e.id) : {};
  const mySheet = (() => {
    const sk = e.resultsStatus === "approved" ? sheetFor(myReg?.examTarget) : null;
    const mine = myId ? scores[myId] ?? [] : [];
    if (!sk || !mine.length || myReg?.examResult === "absent") return null;
    const sheet = r.grading.sheets[sk];
    return { sheet, t: tally(sheet, mine), comments: mine.filter((x) => x.comment) };
  })();
  const resultText = (x: (typeof rs)[number]) => x.examResult === "absent" ? "Absent"
    : x.examTarget === KYU_GROUP ? kyuResultLabel(e.details.kyuResults?.[x.memberId]) : x.examResult === "pass" ? "Pass" : x.examResult === "fail" ? "Fail" : "—";

  return (
    <div className="space-y-6">
      <Link href={`/d/${dojo}/events`} className="text-sm underline">← Events</Link>
      {created === "pending" && <Notice>Saved. It&apos;s waiting for {kind === "exam" ? "the Head of BoT" : "a Head or Deputy Head"} to approve; until then only you, the hosts and approvers see it. Add the activities below meanwhile.</Notice>}
      {created === "published" && <Notice>Published and announced. Add the activities below.</Notice>}

      <header className="card overflow-hidden">
        {e.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.coverUrl} alt="" className="h-40 w-full object-cover sm:h-56" />
        )}
        <div className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-line px-2 py-0.5">{def.emoji} {def.label}</span>
            {e.status === "pending" && <span className="rounded-full bg-[color-mix(in_srgb,var(--brand-amber)_25%,transparent)] px-2 py-0.5 font-medium">Waiting for approval</span>}
            {e.status === "cancelled" && <span className="font-semibold text-shu">Cancelled{e.decisionNote ? `: ${e.decisionNote}` : ""}</span>}
            {e.status === "rejected" && <span className="font-semibold text-shu">Not approved{e.decisionNote ? `: ${e.decisionNote}` : ""}</span>}
            {e.visibility !== "club" && <span className="text-ink-soft">{e.visibility === "invite" ? "🔒 Invite only" : "🔒 Board only"}</span>}
            {e.mandatory && <span className="font-semibold text-shu">Mandatory</span>}
          </div>
          <h1 className="h-display text-4xl font-semibold">{e.title}</h1>
          <div className="text-sm">{dateRange(e)}{days > 1 && e.startsOn ? ` · ${days} days` : ""}</div>
          <div className="text-sm">{hostBoardLabel(e.details.hostBoard) ? <>Hosted by <b>{hostBoardLabel(e.details.hostBoard)}</b> · in charge {who(e.hostMember)}</> : <>Host {who(e.hostMember)}</>}{e.coHosts.length ? <> · Co-hosts {e.coHosts.map((c, i) => <span key={c}>{i ? ", " : ""}{who(c)}</span>)}</> : null}</div>
          {e.description && <p className="whitespace-pre-line text-sm">{e.description}</p>}
          {(manager || canDelete(d, e)) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {manager && e.status !== "cancelled" && e.status !== "rejected" && !resultsFinal(e) && <>
                <Link href={`/d/${dojo}/events/${e.id}/edit`} className="btn text-xs">Edit event</Link>
                <CancelForm dojo={dojo} id={e.id} />
              </>}
              {canDelete(d, e) && <DeleteForm dojo={dojo} id={e.id} />}
            </div>
          )}
        </div>
      </header>

      {e.status === "pending" && canApprove(d, e) && (
        <section className="card space-y-2 border-[var(--brand)] p-4">
          <H>Approve this event?</H>
          <p className="text-sm text-ink-soft">Proposed by {who(e.createdByMember)}. Approving shows it to {e.visibility === "club" ? "the whole club" : e.visibility === "board" ? "the board" : "the invited members"} and notifies them.</p>
          <DecideForm dojo={dojo} id={e.id} what="event" />
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Host" value={<span className="text-lg">{hostBoardLabel(e.details.hostBoard) ?? name(e.hostMember)}</span>} hint={[hostBoardLabel(e.details.hostBoard) ? `In charge: ${name(e.hostMember)}` : "", e.coHosts.length ? `+ ${e.coHosts.length} co-host(s)` : ""].filter(Boolean).join(" · ") || undefined} />
        <Stat label="Budget / pax (estimate)" value={budget.perPax ? vnd(budget.perPax) : "Free"} hint={acts.length ? `Sum of ${acts.length} activities; shared costs split by heads` : "Add activities to see it"} />
        <Stat label="Your estimate" value={vnd(mineEst)} hint={mine && mine.status !== "declined" ? (mine.whole ? "Whole event" : `${mine.activities.length} activities`) + (mine.guests ? ` · you + ${mine.guests}` : "") : "If you join everything"} />
        <Stat label="Going" value={`${heads}${e.capacity ? ` / ${e.capacity}` : ""}`} hint={[maybe.length ? `${maybe.length} maybe` : "", wait.length ? `${wait.length} waitlist` : "", e.rsvpDeadline ? `RSVP by ${when(e.rsvpDeadline)}` : ""].filter(Boolean).join(" · ") || undefined} />
      </section>

      {e.status === "published" && (
        <div className="flex flex-wrap gap-2 text-sm">
          <ShareEvent
            path={`/d/${dojo}/events/${e.id}`}
            title={`${def.emoji} ${e.title}`}
            lines={[
              `🗓 ${dateRange(e)}${location?.place ? ` · 📍 ${location.place}` : ""}`,
              budget.perPax ? `💰 ≈ ${vnd(budget.perPax)} / pax` : "",
              e.rsvpDeadline ? `✋ RSVP by ${when(e.rsvpDeadline)}` : "RSVP on Shinsei Challengers:",
            ]}
          />
          {calUrl && <a className="btn" href={calUrl} target="_blank" rel="noreferrer">📅 Add to Google Calendar</a>}
          {e.startsOn && <a className="btn" href={`/d/${dojo}/events/${e.id}/ics`}>⬇️ Calendar file (.ics)</a>}
        </div>
      )}

      {!e.startsOn && e.status !== "cancelled" && e.status !== "rejected" && (
        <section className="card space-y-3 p-4">
          <H>Pick the dates</H>
          <p className="text-sm text-ink-soft">Tick every option that works for you. {manager ? "Pick the winner when you're ready; everyone is told." : "The host picks the winner."}</p>
          {data.options.length === 0 && <p className="text-sm text-ink-soft">No options yet. Suggest one below.</p>}
          <ul className="space-y-2">
            {[...data.options].sort((a, b) => b.voters.length - a.voters.length).map((o) => {
              const voted = !!myId && o.voters.includes(myId);
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2 text-sm">
                  <div><b>{dayLabel(o.startsOn)}{o.endsOn !== o.startsOn ? ` – ${dayLabel(o.endsOn)}` : ""}</b>
                    <span className="ml-2 text-xs text-ink-soft">{o.voters.length} vote(s){o.voters.length ? `: ${o.voters.map(name).join(", ")}` : ""}{o.proposedBy ? ` · suggested by ${name(o.proposedBy)}` : ""}</span></div>
                  <div className="flex gap-2">
                    {myId && (
                      <form action={toggleDateVote}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="event" value={e.id} /><input type="hidden" name="option" value={o.id} />
                        <button className={`btn text-xs ${voted ? "btn-primary" : ""}`}>{voted ? "✓ Works for me" : "Works for me"}</button></form>
                    )}
                    {manager && (
                      <form action={pickDates}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="event" value={e.id} /><input type="hidden" name="option" value={o.id} />
                        <button className="btn text-xs">Pick these dates</button></form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {myId && <ProposeDates dojo={dojo} eventId={e.id} />}
        </section>
      )}

      {(kind === "exam" || kind === "taikai" || kind === "trip" || kind === "camp" || e.details.dressCode || linked || (manager && kind === "service")) && (
        <section className="card space-y-2 p-4 text-sm">
          <H>{def.emoji} Details</H>
          {kind === "exam" && (<>
            <div><b>Grades tested:</b> {(e.details.grades ?? []).map(examTargetLabel).join(", ") || "—"}</div>
            {(e.details.examinerIds?.length || e.details.examiners) ? <div><b>Examiners:</b> {[...(e.details.examinerIds ?? []).map(name), ...(e.details.examiners ? [e.details.examiners] : [])].join(", ")}</div> : null}
            {e.details.venue && (e.details.venue.place || e.details.venue.address || e.details.venue.mapsUrl) && (() => {
              const v = { name: e.details.venue.place, address: e.details.venue.address, mapsUrl: e.details.venue.mapsUrl };
              const dir = directionsUrl(v);
              return <div><b>Venue:</b> {[v.name, v.address].filter(Boolean).join(", ") || "see map"} {dir && <a className="btn btn-primary ml-1 px-3 py-1 text-xs" href={dir} target="_blank" rel="noreferrer">🧭 Directions</a>}</div>;
            })()}
            {e.status === "published" && canOpenSheet(d, e) && examRegs.some((x) => sheetFor(x.examTarget)) && (
              <div className="pt-1"><Link href={`/d/${dojo}/admin/grading/${e.id}`} className="btn btn-primary text-xs">📝 Open in Grading →</Link></div>
            )}
            {e.details.fee ? <div><b>Exam fee:</b> {vnd(e.details.fee)}</div> : null}
            <div className="text-xs text-ink-soft">Anyone may take the bogu &amp; kyu test; its result says whether you may wear bogu and which kyu (9 to 3) you get. 2 kyu and up need the verified grade directly below. Results update grades and bogu once the Head of BoT approves them.</div>
          </>)}
          {kind === "taikai" && (<>
            {e.details.divisions && <div><b>Divisions:</b> {e.details.divisions}</div>}
            {e.details.entryFee ? <div><b>Entry fee:</b> {vnd(e.details.entryFee)}</div> : null}
            {e.details.organiserUrl && <div><b>Organiser:</b> <a className="underline" href={e.details.organiserUrl} target="_blank" rel="noreferrer">{e.details.organiserUrl}</a></div>}
            {e.details.lineup && <div><b>Line-up:</b> <span className="whitespace-pre-line">{e.details.lineup}</span></div>}
          </>)}
          {(kind === "trip" || kind === "camp") && (<>
            {e.details.meetingPoint && <div><b>Meeting point:</b> {e.details.meetingPoint} {directionsUrl({ address: e.details.meetingPoint }) && <a className="ml-1 underline" href={directionsUrl({ address: e.details.meetingPoint })!} target="_blank" rel="noreferrer">Directions</a>}</div>}
            {e.details.transport && <div><b>Transport:</b> {e.details.transport}</div>}
            {e.details.accommodation && <div><b>Stay:</b> {e.details.accommodation}</div>}
            {e.details.packing && <div><b>Packing list:</b> <span className="whitespace-pre-line">{e.details.packing}</span></div>}
          </>)}
          {e.details.dressCode && <div><b>Dress code:</b> {e.details.dressCode}</div>}
          {linked && <div><b>Linked quest:</b> <Link className="underline" href={`/d/${dojo}/quests`}>{questType(linked.category).icon} {linked.title}</Link> · {linked.reward} {d.dojo.currency}{linked.category === "donation" ? " per unit" : ""}</div>}
          {manager && (kind === "service" || kind === "taikai" || linked) && (
            <div className="pt-1">
              <div className="mb-1 text-xs text-ink-soft">Link a {kind === "taikai" ? "Taikai" : "club"} quest so attendees earn {d.dojo.currency}. <Link className="underline" href={`/d/${dojo}/quests`}>Post one on Quests</Link> first if needed.</div>
              <LinkQuestForm dojo={dojo} eventId={e.id} linked={e.linkedTask}
                quests={d.tasks.filter((t) => t.approval === "approved" && t.active && !taikaiExpired(t, clubToday()) && (taikaiKind ? t.category === "taikai" : t.postedAs !== "personal")).map((t) => ({ id: t.id, label: `${questType(t.category).icon} ${t.title} (${t.reward} ${d.dojo.currency})` }))} />
            </div>
          )}
        </section>
      )}

      <section className="card space-y-3 p-4">
        <H>Activities</H>
        {acts.length === 0 && <p className="text-sm text-ink-soft">{manager ? "No activities yet. Add the first one below." : "The host hasn't added activities yet."}</p>}
        {Array.from({ length: days }, (_, i) => i + 1).filter((day) => acts.some((a) => a.dayNo === day)).map((day) => (
          <div key={day} className="space-y-2">
            {days > 1 && <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Day {day}{e.startsOn ? ` · ${dayLabel(addDays(e.startsOn, day - 1))}` : ""}</div>}
            {acts.filter((a) => a.dayNo === day).map((a) => {
              const k = activityKindOf(r, a.kind);
              const s = activitySpan(e.startsOn, a);
              const line = budget.lines.find((l) => l.id === a.id)!;
              const dir = directionsUrl(a), pin = placeUrl(a);
              return (
                <div key={a.id} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-semibold">{k.emoji} {a.title} <span className="text-xs font-normal text-ink-soft">{k.label}</span></div>
                    <div className="num text-sm">{s ? `${clock(s.start)}${a.endsAt ? ` – ${clock(s.end)}` : ""}` : a.startsAt ? `${a.startsAt}${a.endsAt ? ` – ${a.endsAt}` : ""}` : "Time TBC"}</div>
                  </div>
                  {(a.place || a.address) && <div className="mt-1 text-sm">📍 {a.place}{a.place && a.address ? " · " : ""}<span className="text-ink-soft">{a.address}</span></div>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    {dir && <a className="btn btn-primary px-3 py-1 text-xs" href={dir} target="_blank" rel="noreferrer">🧭 Directions</a>}
                    {pin && pin !== dir && <a className="text-xs underline" href={pin} target="_blank" rel="noreferrer">Open in Google Maps</a>}
                    <span>{a.cost ? <>{vnd(a.cost)} {a.costMode === "shared" ? <span className="text-ink-soft">shared → ≈ {vnd(line.perPerson)} / pax</span> : <span className="text-ink-soft">per person</span>}</> : <span className="text-ink-soft">Free</span>}</span>
                    <span className="text-xs text-ink-soft">{line.heads} in{a.capacity ? ` of ${a.capacity}` : ""}</span>
                  </div>
                  {a.note && <div className="mt-1 text-xs text-ink-soft">{a.note}</div>}
                  {manager && (
                    <div className="mt-2 flex items-center gap-3">
                      <EditActivity dojo={dojo} eventId={e.id} kinds={r.activityKinds} days={days} activity={a} />
                      <form action={deleteActivity}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="event" value={e.id} /><input type="hidden" name="activity" value={a.id} />
                        <button className="text-xs text-shu underline">Delete</button></form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {manager && e.status !== "cancelled" && e.status !== "rejected" && (
          <details className="rounded-lg border border-dashed border-line p-2" open={acts.length === 0}>
            <summary className="cursor-pointer text-sm font-medium">+ Add an activity</summary>
            <div className="mt-2"><ActivityForm dojo={dojo} eventId={e.id} kinds={r.activityKinds} days={days} /></div>
          </details>
        )}
      </section>

      {e.status === "published" && myId && (
        <section className="card space-y-3 p-4">
          <H>{kind === "exam" ? "Register" : "Your RSVP"}</H>
          {mine && <p className="text-sm">You: <b>{STATUS[mine.status]}</b>{mine.examTarget ? ` · ${examTargetLabel(mine.examTarget)}` : ""}{mine.status === "waitlist" ? " (you move up automatically when a seat frees)" : ""}
            {e.deposit > 0 && mine.status === "going" && (mine.paid >= e.deposit ? <span className="ml-2 font-medium text-ok">Deposit paid</span> : <span className="ml-2 font-medium text-shu">Deposit {vnd(e.deposit)} not received yet</span>)}</p>}
          {ci === "open" && !mine?.checkedInAt && <CheckInButton dojo={dojo} eventId={e.id} />}
          {mine?.checkedInAt && <p className="text-sm font-medium text-ok">Checked in {when(mine.checkedInAt)}{e.countsActivity ? ". Counts as activity for SHC decay." : "."}</p>}
          {kind === "exam" && registrationFrozen(e) ? <p className="text-sm text-ink-soft">{resultsFinal(e) ? "Results are approved and final. Registrations are closed." : "Results are with the Head of BoT. Registrations are closed."}</p>
            : ended ? <p className="text-sm text-ink-soft">This event is over.</p>
            : deadlinePassed && !manager ? <p className="text-sm text-ink-soft">RSVP closed {when(e.rsvpDeadline!)}. Ask the host for changes.</p>
            : (
              <RsvpForm dojo={dojo} eventId={e.id} kind={kind} maxGuests={e.maxGuests} mandatory={e.mandatory}
                emergency={{ name: myDetails?.emergencyName ?? "", phone: myDetails?.emergencyPhone ?? "" }}
                mine={mine ? { status: mine.status, whole: mine.whole, activities: mine.activities, guests: mine.guests, note: mine.note, examTarget: mine.examTarget, emergencyName: mine.emergencyName, emergencyPhone: mine.emergencyPhone } : null}
                activities={acts.map((a) => ({ id: a.id, label: `${activityKindOf(r, a.kind).emoji} ${a.title}`, full: !!a.capacity && (budget.lines.find((l) => l.id === a.id)?.heads ?? 0) >= a.capacity }))}
                grades={(e.details.grades ?? []).map((g) => ({ key: g, label: examTargetLabel(g), problem: examProblem(g, e.details.grades ?? [], me?.grade ?? null, Boolean(me?.gradeVerified)) }))} />
            )}
          {started && !ended && ci !== "open" && ci !== "undated" && !mine?.checkedInAt && <p className="text-xs text-ink-soft">Check-in is closed.</p>}
          {ci === "early" && <p className="text-xs text-ink-soft">Check-in opens {r.checkInOpensMin} minutes before the first activity.</p>}
        </section>
      )}

      {e.status === "published" && (qr || e.deposit > 0) && (
        <section className="card flex flex-wrap items-start gap-4 p-4 text-sm">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="VietQR code for the transfer" className="h-48 w-48 rounded-lg border border-line bg-white object-contain" />
          )}
          <div className="space-y-1">
            <H>Pay</H>
            {e.deposit > 0 && <div>Deposit: <b>{vnd(e.deposit)}</b> per person to hold your seat.</div>}
            <div>Your estimate: <b>{vnd(mineEst)}</b>{mine?.paid ? <> · paid so far <b>{vnd(mine.paid)}</b></> : null}</div>
            {e.payment.bank && <div>{e.payment.bank} · <span className="num">{e.payment.account}</span>{e.payment.name ? ` · ${e.payment.name}` : ""}</div>}
            {e.payment.note && <div className="text-ink-soft">Note: {e.payment.note}</div>}
            <div className="text-xs text-ink-soft">Real money, not {d.dojo.currency}. The host marks you as paid.</div>
          </div>
        </section>
      )}

      <section className="card space-y-3 p-4">
        <H>Who&apos;s coming</H>
        {rs.length === 0 && <p className="text-sm text-ink-soft">No RSVPs yet.</p>}
        {[["Going", going], ["Waitlist", wait], ["Maybe", maybe], ["Can't go", declined]].map(([label, list]) => (list as typeof rs).length > 0 && (
          <div key={label as string} className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{label as string} ({(list as typeof rs).reduce((n, x) => n + 1 + (x.status === "declined" ? 0 : x.guests), 0)})</div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <tbody className="divide-y divide-line">
                  {(list as typeof rs).map((x) => (
                    <tr key={x.id}>
                      <td className="py-1.5 pr-2">{who(x.memberId)}{x.guests && x.status !== "declined" ? <span className="text-ink-soft"> +{x.guests}</span> : null}
                        {x.checkedInAt && <span className="ml-1 text-ok" title={`Checked in ${when(x.checkedInAt)}`}>✓</span>}</td>
                      <td className="pr-2 text-xs text-ink-soft">{x.examTarget ? examTargetLabel(x.examTarget) : x.status === "declined" ? "" : x.whole ? "Whole event" : x.activities.map((aid) => acts.find((a) => a.id === aid)?.title).filter(Boolean).join(", ")}</td>
                      {manager && <td className="pr-2 text-xs text-ink-soft">{x.note}</td>}
                      {canSeeEmergency(d, e) && (kind === "trip" || kind === "camp") && <td className="pr-2 text-xs">{x.emergencyName ? `🆘 ${x.emergencyName} ${x.emergencyPhone ?? ""}` : ""}</td>}
                      {canTrackPay(d, e) && x.status !== "declined" && <td className="text-right"><PaidCell dojo={dojo} eventId={e.id} member={x.memberId} paid={x.paid} due={e.deposit || myEstimate(budget, x)} /></td>}
                      {manager && e.status === "published" && x.status !== "declined" && span && now >= span.start - r.checkInOpensMin * 60_000 && (
                        <td className="text-right">
                          <form action={markAttendance}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="event" value={e.id} /><input type="hidden" name="member" value={x.memberId} /><input type="hidden" name="on" value={x.checkedInAt ? "0" : "1"} />
                            <button className="text-xs underline">{x.checkedInAt ? "Undo check-in" : "Check in"}</button></form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {canTrackPay(d, e) && going.length > 0 && (
          <p className="text-xs text-ink-soft">Collected {vnd(rs.reduce((s, x) => s + x.paid, 0))} of about {vnd(going.reduce((s, x) => s + (e.deposit || myEstimate(budget, x)), 0))} {e.deposit ? "in deposits" : "estimated"}.</p>
        )}
      </section>

      {kind === "exam" && e.status === "published" && (canRecordResults(d) || e.resultsStatus === "approved") && (
        <section className="card space-y-3 p-4">
          <H>Exam results</H>
          {e.resultsStatus === "approved" ? (<>
            <p className="text-xs text-ink-soft">Approved by the Head of BoT. These results are final.</p>
            <ul className="text-sm">
              {examRegs.map((x) => <li key={x.id}>{who(x.memberId)} · {examTargetLabel(x.examTarget!)}: <b className={x.examResult === "pass" ? "text-ok" : "text-shu"}>{resultText(x)}</b></li>)}
            </ul>
          </>) : e.resultsStatus === "pending" ? (
            <div className="space-y-2">
              <p className="text-sm">Waiting for the Head of BoT: {examRegs.filter((x) => x.examResult === "pass").length} pass of {examRegs.length}.</p>
              <ul className="text-sm">{examRegs.map((x) => <li key={x.id}>{name(x.memberId)} · {examTargetLabel(x.examTarget!)}: {resultText(x)}</li>)}</ul>
              {isExamApprover(d) && <DecideForm dojo={dojo} id={e.id} what="results" />}
            </div>
          ) : examRegs.length === 0 ? <p className="text-sm text-ink-soft">No one has registered yet.</p>
            : !e.startsOn || e.startsOn > clubToday() ? <p className="text-sm text-ink-soft">{examRegs.length} registered. Record results on the exam day.</p>
            : <p className="text-sm">{examRegs.length} registered. The Board of Training confirms the final kyu in <Link className="underline" href={`/d/${dojo}/admin/grading/${e.id}#final`}>Grading →</Link></p>}
        </section>
      )}

      {mySheet && (
        <section className="card space-y-2 p-4 text-sm">
          <H>Your grading sheet</H>
          <p className="text-xs text-ink-soft">Average of {mySheet.t.examiners} examiner{mySheet.t.examiners === 1 ? "" : "s"}, from 1 to 10. Overall <b>{mySheet.t.average ?? "—"}</b>.</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {mySheet.sheet.map((c) => <li key={c.key} className="flex justify-between gap-2 border-b border-line py-0.5"><span>{c.group ? `${c.group}: ` : ""}{c.label}</span><b>{mySheet.t.byItem[c.key] ?? "—"}</b></li>)}
          </ul>
          {mySheet.comments.map((c, i) => <p key={i} className="whitespace-pre-line rounded-md bg-washi p-2"><b>{name(c.examiner)}:</b> {c.comment}</p>)}
        </section>
      )}

      {e.status === "published" && canReadReport(d, e) && (started || e.report) && (
        <section className="card space-y-3 p-4">
          <H>After-event report</H>
          <p className="text-xs text-ink-soft">Seen by the hosts and board members. Attendance: {rs.filter((x) => x.checkedInAt).length} checked in of {going.length} going{e.mandatory && declined.length ? `; ${declined.length} excused with a reason` : ""}.</p>
          {e.report && (
            <div className="space-y-1 text-sm">
              {e.report.actualCost != null && <div>Actual cost <b>{vnd(e.report.actualCost)}</b> vs estimate {vnd(budget.total)}{heads ? ` (≈ ${vnd(e.report.actualCost / heads)} per head)` : ""}</div>}
              {e.report.photosUrl && <div><a className="underline" href={e.report.photosUrl} target="_blank" rel="noreferrer">📸 Photo album</a></div>}
              {e.report.notes && <p className="whitespace-pre-line">{e.report.notes}</p>}
              {e.report.by && <div className="text-xs text-ink-soft">By {name(e.report.by)}{e.report.at ? `, ${when(e.report.at)}` : ""}</div>}
            </div>
          )}
          {canWriteReport(d, e) && <details open={!e.report}><summary className="cursor-pointer text-sm font-medium">{e.report ? "Edit report" : "Write the report"}</summary><div className="mt-2"><ReportForm dojo={dojo} eventId={e.id} report={e.report} /></div></details>}
        </section>
      )}
    </div>
  );
}
