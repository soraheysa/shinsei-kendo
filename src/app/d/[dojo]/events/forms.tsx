"use client";
import { useActionState, useState } from "react";
import {
  cancelEvent, checkIn, deleteEvent, createEvent, decideEventForm, decideResultsForm, linkQuest, markPaid, proposeDates, rsvp, saveActivity,
  saveEventTypes, saveGrading, saveReport, saveResults, saveScores, updateEvent,
} from "./actions";
import { SCORE_MAX, SCORE_MIN, SHEET_LABEL, sheetText, type Criterion, type GradingRules, type SheetKey, type Suggestion } from "@/lib/engine/grading";
import { GRADES } from "@/lib/engine/access";
import { EVENT_KINDS, EXAM_TARGETS, KYU_AWARDS, KYU_GROUP, examTargetLabel, type KyuResult, type ActivityKind, type EventKind, type EventTypeDef } from "@/lib/engine/events";
import type { ClubEvent, EventActivity } from "@/lib/eventsData";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="w-full text-sm font-medium text-shu">{s.error}</p>}{s?.ok && <p className="w-full text-sm font-medium text-ok">{s.ok}</p>}</>);
const Hidden = ({ v }: { v: Record<string, string> }) => <>{Object.entries(v).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}</>;
const Field = ({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) => (
  <label className={`space-y-1 ${className}`}><span className="block text-xs text-ink-soft">{label}</span>{children}</label>
);
type Person = { id: string; name: string };
/** Tap-to-pick button look for radios and checkboxes (Sò: buttons, not checkboxes). */
const chip = (on: boolean) => `cursor-pointer select-none rounded-lg border px-3 py-1.5 transition ${on ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand-amber)_18%,transparent)] font-semibold" : "border-line hover:bg-washi"}`;

/** Checkbox list of members with a filter box (works on phones, unlike multi-selects). */
function PeoplePicker({ name, people, picked, onChange }: { name: string; people: Person[]; picked: string[]; onChange?: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(new Set(picked));
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); onChange?.([...n]); return n; });
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="rounded-lg border border-line p-2">
      <input className="input mb-2 w-full" placeholder={`Filter (${sel.size} picked)`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2" data-no-pull>
        {shown.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={name} value={p.id} checked={sel.has(p.id)} onChange={() => toggle(p.id)} /> {p.name}
          </label>
        ))}
        {/* Keep picks that the filter hides. */}
        {[...sel].filter((id) => !shown.some((p) => p.id === id)).map((id) => <input key={id} type="hidden" name={name} value={id} />)}
      </div>
    </div>
  );
}

const local = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 16) : "");

export function EventForm({ dojo, types, people, canPickHost, me, event, defaultType, boards = [], examiners }: {
  dojo: string; types: EventTypeDef[]; people: Person[]; canPickHost: boolean; me: string; event?: ClubEvent | null; defaultType?: string;
  /** Members who may sit on the grading panel (verified 3 dan+); only passed to BoT and above. */
  examiners?: Person[];
  /** Boards this member may host as. */
  boards?: { key: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(event ? updateEvent : createEvent, {} as S);
  const [type, setType] = useState(event?.type ?? defaultType ?? types[0]?.key ?? "");
  const def = types.find((t) => t.key === type);
  const kind: EventKind = def?.kind ?? "social";
  const [mode, setMode] = useState<"fixed" | "poll">(event ? (event.startsOn ? "fixed" : "poll") : "fixed");
  const [vis, setVis] = useState(event?.visibility ?? (kind === "meeting" ? "board" : "club"));
  const [flags, setFlags] = useState({ activity: event?.countsActivity ?? def?.countsActivity ?? true, achievement: event?.countsAchievement ?? def?.countsAchievement ?? true });
  const pickType = (k: string) => {
    setType(k);
    const t = types.find((x) => x.key === k);
    if (t && !event) setFlags({ activity: t.countsActivity, achievement: t.countsAchievement });
  };
  const det = event?.details ?? {};
  const tripLike = kind === "trip" || kind === "camp";
  return (
    <form action={action} className="space-y-5 text-sm">
      <Hidden v={{ dojo, ...(event ? { id: event.id } : {}) }} />
      <section className="card space-y-3 p-4">
        <div className="h-display text-lg font-semibold">Basics</div>
        <div className="flex flex-wrap gap-2">
          {types.map((t) => (
            <label key={t.key} className={`cursor-pointer rounded-full border px-3 py-1 ${type === t.key ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand-amber)_18%,transparent)] font-semibold" : "border-line"}`}>
              <input type="radio" name="type" value={t.key} checked={type === t.key} onChange={() => pickType(t.key)} className="sr-only" />{t.emoji} {t.label}
            </label>
          ))}
        </div>
        {def && <p className="text-xs text-ink-soft">{EVENT_KINDS.find((k) => k.key === kind)?.hint}</p>}
        <Field label="Name"><input name="title" className="input w-full" required maxLength={100} defaultValue={event?.title} placeholder="Year-end party" /></Field>
        <Field label="Description"><textarea name="description" className="input min-h-24 w-full" maxLength={4000} defaultValue={event?.description ?? ""} placeholder="What it's about, what to expect" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cover image link (optional, https://)"><input name="cover_url" className="input w-full" defaultValue={event?.coverUrl ?? ""} /></Field>
          <Field label="Dress code / what to wear (optional)"><input name="dress_code" className="input w-full" maxLength={200} defaultValue={det.dressCode ?? ""} /></Field>
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <div className="h-display text-lg font-semibold">When</div>
        <div className="flex gap-2">
          {(["fixed", "poll"] as const).map((m) => (
            <label key={m} className={`cursor-pointer rounded-lg border px-3 py-1.5 ${mode === m ? "border-[var(--brand)] font-semibold" : "border-line"}`}>
              <input type="radio" name="date_mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />{m === "fixed" ? "Dates are set" : "Let members vote on dates"}
            </label>
          ))}
        </div>
        {mode === "fixed" ? (
          <div className="flex flex-wrap gap-3">
            <Field label="Start day"><input type="date" name="starts_on" className="input" defaultValue={event?.startsOn ?? ""} /></Field>
            <Field label="End day (same day if empty)"><input type="date" name="ends_on" className="input" defaultValue={event?.endsOn ?? ""} /></Field>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-ink-soft">Add up to 4 date ranges (a 3D2N trip = Fri to Sun). Members tick the ones that work and can suggest their own; you pick the winner on the event page.</p>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <input type="date" name={`opt_start_${i}`} className="input" aria-label={`Option ${i + 1} start`} />
                <span className="self-center text-ink-soft">to</span>
                <input type="date" name={`opt_end_${i}`} className="input" aria-label={`Option ${i + 1} end`} />
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <Field label="RSVP deadline (optional)"><input type="datetime-local" name="rsvp_deadline" className="input" defaultValue={local(event?.rsvpDeadline ?? null)} /></Field>
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <div className="h-display text-lg font-semibold">People</div>
        {(boards.length > 0 || event?.details.hostBoard) && (
          <Field label="Hosted by">
            <select name="host_board" className="input" defaultValue={event?.details.hostBoard ?? ""}>
              <option value="">A person (the host below)</option>
              {[...boards, ...(event?.details.hostBoard && !boards.some((b) => b.key === event.details.hostBoard) ? [{ key: event.details.hostBoard, label: event.details.hostBoard.toUpperCase() }] : [])]
                .map((b) => <option key={b.key} value={b.key}>{b.label}{b.key === "club" ? "" : " (the board)"}</option>)}
            </select>
            <span className="block text-xs text-ink-soft">A board host lets every member of that board manage the event; the person below is the contact in charge.</span>
          </Field>
        )}
        {canPickHost && (
          <Field label="Person in charge">
            <select name="host" className="input" defaultValue={event?.hostMember ?? me}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </Field>
        )}
        <div><span className="mb-1 block text-xs text-ink-soft">Co-hosts (can edit, track payments, check people in)</span>
          <PeoplePicker name="co_hosts" people={people.filter((p) => p.id !== (event?.hostMember ?? me))} picked={event?.coHosts ?? []} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Field label="Who can see it">
            <select name="visibility" className="input" value={vis} onChange={(e) => setVis(e.target.value as typeof vis)}>
              <option value="club">Whole club</option><option value="invite">Invited members only</option><option value="board">Board members only</option>
            </select>
          </Field>
          <Field label="Capacity (people incl. guests, empty = no limit)"><input name="capacity" inputMode="numeric" className="input w-32" defaultValue={event?.capacity ?? ""} /></Field>
          {kind !== "exam" && <Field label="Guests (+1) per member"><input name="max_guests" inputMode="numeric" className="input w-24" defaultValue={event?.maxGuests ?? 1} /></Field>}
          <Field label="Expected head count (for the budget before RSVPs)"><input name="expected_pax" inputMode="numeric" className="input w-32" defaultValue={event?.expectedPax ?? ""} /></Field>
        </div>
        {vis === "invite" && <div><span className="mb-1 block text-xs text-ink-soft">Invited members</span><PeoplePicker name="invitees" people={people} picked={event?.invitees ?? []} /></div>}
      </section>

      {(kind === "exam" || kind === "taikai" || tripLike || kind === "meeting") && (
        <section className="card space-y-3 p-4">
          <div className="h-display text-lg font-semibold">{def?.emoji} {def?.label} details</div>
          {kind === "exam" && (<>
            <div><span className="mb-1 block text-xs text-ink-soft">Grades tested. The bogu &amp; kyu test is one group anyone can take; its result says whether they may wear bogu and which kyu (9 to 3) they get. 2 kyu and up need the verified grade below.</span>
              <div className="flex flex-wrap gap-2">
                {EXAM_TARGETS.map((g) => (
                  <label key={g} className="flex items-center gap-1 rounded-md border border-line px-2 py-1"><input type="checkbox" name="grades" value={g} defaultChecked={det.grades?.includes(g)} />{examTargetLabel(g)}</label>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Examiners from outside the club (names, optional)"><input name="examiners" className="input w-full" maxLength={300} defaultValue={det.examiners ?? ""} placeholder="Names of the panel" /></Field>
              <Field label="Exam fee (VND, optional)"><input name="fee" inputMode="numeric" className="input w-40" defaultValue={det.fee ?? ""} /></Field>
            </div>
            {examiners ? (
              <div><span className="mb-1 block text-xs text-ink-soft">Grading panel: examiners who score candidates on the grading sheet (verified 3 dan and above).</span>
                {examiners.length ? <PeoplePicker name="examiner_ids" people={examiners} picked={det.examinerIds ?? []} /> : <p className="text-sm text-ink-soft">No member has a verified 3 dan or above yet.</p>}
              </div>
            ) : (det.examinerIds ?? []).map((x) => <input key={x} type="hidden" name="examiner_ids" value={x} />)}
            <div><span className="mb-1 block text-xs text-ink-soft">Exam venue. Needed for 1 kyu and above, which the club can&apos;t host.</span>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Venue"><input name="venue_place" className="input w-full" maxLength={200} defaultValue={det.venue?.place ?? ""} placeholder="e.g. VKF dojo" /></Field>
                <Field label="Address"><input name="venue_address" className="input w-full" maxLength={300} defaultValue={det.venue?.address ?? ""} /></Field>
                <Field label="Google Maps link (optional)"><input name="venue_maps" className="input w-full" defaultValue={det.venue?.mapsUrl ?? ""} /></Field>
              </div>
            </div>
            <p className="text-xs text-ink-soft">The RSVP deadline above is the registration cut-off.</p>
          </>)}
          {kind === "taikai" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Divisions"><input name="divisions" className="input w-full" maxLength={300} defaultValue={det.divisions ?? ""} placeholder="Men's kyu, women's dan, team" /></Field>
              <Field label="Entry fee (VND)"><input name="entry_fee" inputMode="numeric" className="input w-40" defaultValue={det.entryFee ?? ""} /></Field>
              <Field label="Organiser link"><input name="organiser_url" className="input w-full" defaultValue={det.organiserUrl ?? ""} /></Field>
              <Field label="Line-up" className="sm:col-span-2"><textarea name="lineup" className="input min-h-20 w-full" maxLength={1000} defaultValue={det.lineup ?? ""} placeholder="Senpo: …, Jiho: …" /></Field>
            </div>
          )}
          {tripLike && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Accommodation"><input name="accommodation" className="input w-full" defaultValue={det.accommodation ?? ""} /></Field>
              <Field label="Transport"><input name="transport" className="input w-full" defaultValue={det.transport ?? ""} placeholder="Sleeper bus from District 1" /></Field>
              <Field label="Meeting point"><input name="meeting_point" className="input w-full" defaultValue={det.meetingPoint ?? ""} /></Field>
              <Field label="Packing list" className="sm:col-span-2"><textarea name="packing" className="input min-h-20 w-full" maxLength={1000} defaultValue={det.packing ?? ""} /></Field>
              <p className="text-xs text-ink-soft sm:col-span-2">Members give an emergency contact when they RSVP. Only the hosts and approvers see it.</p>
            </div>
          )}
          {kind === "meeting" && (
            <label className="flex items-center gap-2"><input type="checkbox" name="mandatory" defaultChecked={event?.mandatory} /> Mandatory (members who can&apos;t come must give a reason)</label>
          )}
        </section>
      )}

      <section className="card space-y-3 p-4">
        <div className="h-display text-lg font-semibold">Money (real VND)</div>
        <p className="text-xs text-ink-soft">Activity costs are added on the event page. Here: an optional deposit, and the account members pay into (shown as a VietQR code).</p>
        <div className="flex flex-wrap gap-3">
          <Field label="Deposit per person (VND, 0 = none)"><input name="deposit" inputMode="numeric" className="input w-40" defaultValue={event?.deposit ?? 0} /></Field>
          <Field label="Bank (short name, e.g. MB, VCB, TCB)"><input name="bank" className="input w-32" defaultValue={event?.payment.bank ?? ""} /></Field>
          <Field label="Account number"><input name="account" className="input w-44" defaultValue={event?.payment.account ?? ""} /></Field>
          <Field label="Account name"><input name="acct_name" className="input w-48" defaultValue={event?.payment.name ?? ""} /></Field>
          <Field label="Transfer note" className="min-w-[12rem] flex-1"><input name="pay_note" className="input w-full" defaultValue={event?.payment.note ?? ""} placeholder="Your name + event" /></Field>
        </div>
      </section>

      <section className="card space-y-2 p-4">
        <div className="h-display text-lg font-semibold">SHC</div>
        <label className="flex items-center gap-2"><input type="checkbox" name="counts_activity" checked={flags.activity} onChange={(e) => setFlags({ ...flags, activity: e.target.checked })} /> Checking in counts as activity (stops SHC decay)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="counts_achievement" checked={flags.achievement} onChange={(e) => setFlags({ ...flags, achievement: e.target.checked })} /> Counts toward the Event-goer achievement</label>
        {(kind === "service" || kind === "taikai") && <p className="text-xs text-ink-soft">To pay SHC, link a {kind === "taikai" ? "Taikai" : "club"} quest on the event page after saving.</p>}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={pending}>{event ? "Save changes" : "Create event"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

export function ActivityForm({ dojo, eventId, kinds, days, activity, onDone }: { dojo: string; eventId: string; kinds: ActivityKind[]; days: number; activity?: EventActivity; onDone?: () => void }) {
  const [state, action, pending] = useActionState(async (p: S, f: FormData) => { const r = await saveActivity(p, f); if (r.ok) onDone?.(); return r; }, {} as S);
  const a = activity;
  return (
    <form action={action} className="grid gap-2 rounded-lg border border-line p-3 text-sm sm:grid-cols-6">
      <Hidden v={{ dojo, event: eventId, ...(a ? { activity: a.id } : {}) }} />
      <KindPicker kinds={kinds} initial={a ? a.kind.split(",") : ["food"]} />
      <Field label="Name" className="sm:col-span-6"><input name="title" className="input w-full" required maxLength={100} defaultValue={a?.title} placeholder="Hotpot dinner" /></Field>
      <Field label="Day"><select name="day_no" className="input w-full" defaultValue={a?.dayNo ?? 1}>{Array.from({ length: Math.max(1, days) }, (_, i) => <option key={i} value={i + 1}>Day {i + 1}</option>)}</select></Field>
      <Field label="Start"><input type="time" name="starts_at" className="input w-full" defaultValue={a?.startsAt ?? ""} /></Field>
      <Field label="End"><input type="time" name="ends_at" className="input w-full" defaultValue={a?.endsAt ?? ""} /></Field>
      <Field label="Cost (VND)"><input name="cost" inputMode="numeric" className="input w-full" defaultValue={a?.cost || ""} placeholder="0" /></Field>
      <Field label="Cost is"><select name="cost_mode" className="input w-full" defaultValue={a?.costMode ?? "person"}><option value="person">per person</option><option value="shared">shared total, split</option></select></Field>
      <Field label="Capacity"><input name="capacity" inputMode="numeric" className="input w-full" defaultValue={a?.capacity ?? ""} placeholder="no limit" /></Field>
      <Field label="Place name" className="sm:col-span-2"><input name="place" className="input w-full" maxLength={120} defaultValue={a?.place ?? ""} placeholder="Haidilao Vincom" /></Field>
      <Field label="Address (for directions)" className="sm:col-span-2"><input name="address" className="input w-full" maxLength={300} defaultValue={a?.address ?? ""} /></Field>
      <Field label="Google Maps link (optional)" className="sm:col-span-2"><input name="maps_url" className="input w-full" defaultValue={a?.mapsUrl ?? ""} placeholder="https://maps.app.goo.gl/…" /></Field>
      <Field label="Note" className="sm:col-span-6"><input name="note" className="input w-full" maxLength={500} defaultValue={a?.note ?? ""} /></Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
        <button className="btn btn-primary" disabled={pending}>{a ? "Save activity" : "Add activity"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

/** Pick one or more activity types (food + drink + karaoke can happen at once). */
function KindPicker({ kinds, initial }: { kinds: ActivityKind[]; initial: string[] }) {
  const [sel, setSel] = useState(new Set(initial));
  const toggle = (k: string) => setSel((p) => { const n = new Set(p); if (n.has(k)) { if (n.size > 1) n.delete(k); } else n.add(k); return n; });
  return (
    <div className="space-y-1 sm:col-span-6">
      <span className="block text-xs text-ink-soft">Type (pick one or more)</span>
      <div className="flex flex-wrap gap-1.5">
        {kinds.map((k) => (
          <label key={k.key} className={`cursor-pointer rounded-full border px-2.5 py-1 ${sel.has(k.key) ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand-amber)_18%,transparent)] font-semibold" : "border-line"}`}>
            <input type="checkbox" name="kind" value={k.key} checked={sel.has(k.key)} onChange={() => toggle(k.key)} className="sr-only" />{k.emoji} {k.label}
          </label>
        ))}
      </div>
    </div>
  );
}

export function EditActivity(props: { dojo: string; eventId: string; kinds: ActivityKind[]; days: number; activity: EventActivity }) {
  const [open, setOpen] = useState(false);
  return open ? <div className="mt-2"><ActivityForm {...props} onDone={() => setOpen(false)} /><button className="mt-1 text-xs underline" onClick={() => setOpen(false)}>Close</button></div>
    : <button className="text-xs underline" onClick={() => setOpen(true)}>Edit</button>;
}

export function RsvpForm({ dojo, eventId, activities, mine, maxGuests, kind, grades, emergency, mandatory }: {
  dojo: string; eventId: string; activities: { id: string; label: string; full: boolean }[];
  mine: { status: string; whole: boolean; activities: string[]; guests: number; note: string | null; examTarget: string | null; emergencyName: string | null; emergencyPhone: string | null } | null;
  maxGuests: number; kind: EventKind; grades: { key: string; label: string; problem: string | null }[]; emergency: { name: string; phone: string }; mandatory: boolean;
}) {
  const [state, action, pending] = useActionState(rsvp, {} as S);
  const [status, setStatus] = useState(mine?.status === "waitlist" ? "going" : mine?.status ?? "going");
  const [scope, setScope] = useState(mine && !mine.whole ? "pick" : "whole");
  const [picks, setPicks] = useState(new Set(mine?.activities ?? []));
  const togglePick = (id: string) => setPicks((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exam = kind === "exam", trip = kind === "trip" || kind === "camp";
  return (
    <form action={action} className="space-y-3 text-sm">
      <Hidden v={{ dojo, event: eventId }} />
      <div className="flex flex-wrap gap-2">
        {[["going", exam ? "Register" : "Going"], ["maybe", "Maybe"], ["declined", "Can't go"]].map(([k, label]) => (
          <label key={k} className={`cursor-pointer rounded-lg border px-3 py-1.5 ${status === k ? "border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand-amber)_18%,transparent)] font-semibold" : "border-line"}`}>
            <input type="radio" name="status" value={k} checked={status === k} onChange={() => setStatus(k)} className="sr-only" />{label}
          </label>
        ))}
      </div>
      {status !== "declined" && exam && (
        <Field label="Grade you're taking">
          <select name="exam_target" className="input" defaultValue={mine?.examTarget ?? grades.find((g) => !g.problem)?.key}>
            {grades.map((g) => <option key={g.key} value={g.key} disabled={!!g.problem}>{g.label}{g.problem ? ` (${g.problem})` : ""}</option>)}
          </select>
        </Field>
      )}
      {status !== "declined" && !exam && activities.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {[["whole", "The whole event"], ["pick", "Only some activities"]].map(([k, label]) => (
              <label key={k} className={chip(scope === k)}>
                <input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)} className="sr-only" />{label}
              </label>
            ))}
          </div>
          {scope === "pick" && (
            <div className="flex flex-wrap gap-2">
              {activities.map((a) => {
                const on = picks.has(a.id), locked = a.full && !mine?.activities.includes(a.id);
                return (
                  <label key={a.id} className={`${chip(on)} ${locked ? "cursor-not-allowed opacity-50" : ""}`} aria-disabled={locked}>
                    <input type="checkbox" name="activities" value={a.id} checked={on} disabled={locked} onChange={() => togglePick(a.id)} className="sr-only" />
                    {on ? "✓ " : ""}{a.label}{a.full ? " · full" : ""}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
      {status !== "declined" && !exam && maxGuests > 0 && (
        <Field label={`Guests you bring (+1, up to ${maxGuests})`}><input name="guests" type="number" min={0} max={maxGuests} className="input w-24" defaultValue={mine?.guests ?? 0} /></Field>
      )}
      {status === "going" && trip && (
        <div className="flex flex-wrap gap-3">
          <Field label="Emergency contact name"><input name="emergency_name" className="input" defaultValue={mine?.emergencyName ?? emergency.name} required /></Field>
          <Field label="Emergency contact phone"><input name="emergency_phone" className="input" defaultValue={mine?.emergencyPhone ?? emergency.phone} required /></Field>
        </div>
      )}
      <Field label={status === "declined" && mandatory ? "Reason (required, this meeting is mandatory)" : "Note to the host (optional)"}>
        <input name="note" className="input w-full" maxLength={300} defaultValue={mine?.note ?? ""} placeholder={status === "declined" ? "" : "Dietary needs, arriving late…"} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={pending}>{mine ? "Update RSVP" : "Send RSVP"}</button>
        <Msg s={state} />
      </div>
    </form>
  );
}

export function CheckInButton({ dojo, eventId }: { dojo: string; eventId: string }) {
  const [state, action, pending] = useActionState(checkIn, {} as S);
  if (state?.ok) return <p className="text-sm font-medium text-ok">{state.ok}</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <Hidden v={{ dojo, event: eventId }} />
      <button className="btn btn-primary" disabled={pending}>Check in</button>
      <Msg s={state} />
    </form>
  );
}

export function ProposeDates({ dojo, eventId }: { dojo: string; eventId: string }) {
  const [state, action, pending] = useActionState(proposeDates, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <Hidden v={{ dojo, event: eventId }} />
      <Field label="Suggest dates: from"><input type="date" name="starts_on" className="input" required /></Field>
      <Field label="to"><input type="date" name="ends_on" className="input" /></Field>
      <button className="btn" disabled={pending}>Suggest</button>
      <Msg s={state} />
    </form>
  );
}

export function PaidCell({ dojo, eventId, member, paid, due }: { dojo: string; eventId: string; member: string; paid: number; due: number }) {
  const [state, action, pending] = useActionState(markPaid, {} as S);
  return (
    <form action={action} className="flex items-center justify-end gap-1">
      <Hidden v={{ dojo, event: eventId, member }} />
      <input name="paid" inputMode="numeric" className="input w-28 py-1 text-right" defaultValue={paid || ""} placeholder={due ? String(due) : "0"} aria-label="Paid (VND)" />
      <button className="btn px-2 py-1 text-xs" disabled={pending}>{state?.ok ? "✓" : "Save"}</button>
      {state?.error && <span className="text-xs text-shu">{state.error}</span>}
    </form>
  );
}

export function ReportForm({ dojo, eventId, report }: { dojo: string; eventId: string; report: ClubEvent["report"] }) {
  const [state, action, pending] = useActionState(saveReport, {} as S);
  return (
    <form action={action} className="space-y-2 text-sm">
      <Hidden v={{ dojo, event: eventId }} />
      <div className="flex flex-wrap gap-3">
        <Field label="Actual total cost (VND)"><input name="actual_cost" inputMode="numeric" className="input w-40" defaultValue={report?.actualCost ?? ""} /></Field>
        <Field label="Photo album link" className="min-w-[14rem] flex-1"><input name="photos_url" className="input w-full" defaultValue={report?.photosUrl ?? ""} /></Field>
      </div>
      <Field label="Notes: what went well, what to change"><textarea name="notes" className="input min-h-24 w-full" maxLength={4000} defaultValue={report?.notes ?? ""} /></Field>
      <div className="flex flex-wrap items-center gap-2"><button className="btn btn-primary" disabled={pending}>Save report</button><Msg s={state} /></div>
    </form>
  );
}

export function LinkQuestForm({ dojo, eventId, quests, linked }: { dojo: string; eventId: string; quests: { id: string; label: string }[]; linked: string | null }) {
  const [state, action, pending] = useActionState(linkQuest, {} as S);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <Hidden v={{ dojo, event: eventId }} />
      <select name="task" className="input max-w-xs" defaultValue={linked ?? ""}>
        <option value="">No quest linked</option>
        {quests.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
      </select>
      <button className="btn" disabled={pending}>Save link</button>
      <Msg s={state} />
    </form>
  );
}

const suggestionText = (s: Suggestion) => (s.kind === "kyu" ? `${s.bogu ? "Bogu ✓" : "No bogu"} · ${s.grade ? examTargetLabel(s.grade) : "no kyu"}` : s.pass ? "Pass" : "Fail");
export function ResultsForm({ dojo, eventId, rows }: { dojo: string; eventId: string; rows: { memberId: string; name: string; target: string; result: string | null; kyu?: KyuResult; average?: number | null; examiners?: number; suggestion?: Suggestion | null }[] }) {
  const [state, action, pending] = useActionState(saveResults, {} as S);
  return (
    <form action={action} className="space-y-2 text-sm">
      <Hidden v={{ dojo, event: eventId }} />
      <table className="w-full text-left">
        <thead className="text-xs text-ink-soft"><tr><th className="py-1">Candidate</th><th>Grade</th><th className="text-right">Final kyu / result</th></tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.memberId}>
              <td className="py-1.5">{r.name}
                {r.suggestion && <span className="block text-xs text-ink-soft">Sheet: {r.average} avg ({r.examiners} examiner{r.examiners === 1 ? "" : "s"}) → {suggestionText(r.suggestion)}</span>}
              </td><td>{examTargetLabel(r.target)}</td>
              <td className="text-right">
                {r.target === KYU_GROUP ? (
                  <div className="flex flex-wrap justify-end gap-1">
                    <select name={`bogu_${r.memberId}`} className="input py-1" defaultValue={(r.kyu ? r.kyu.bogu : r.suggestion?.kind === "kyu" && r.suggestion.bogu) ? "yes" : "no"} aria-label="Bogu">
                      <option value="no">No bogu</option><option value="yes">Bogu allowed</option>
                    </select>
                    <select name={`kyu_${r.memberId}`} className="input py-1" defaultValue={r.result === "absent" ? "absent" : r.kyu ? r.kyu.grade ?? "none" : r.suggestion?.kind === "kyu" ? r.suggestion.grade ?? "none" : ""} aria-label="Final kyu">
                      <option value="">Final kyu…</option><option value="none">No kyu</option>
                      {KYU_AWARDS.map((g) => <option key={g} value={g}>{examTargetLabel(g)}</option>)}
                      <option value="absent">Absent</option>
                    </select>
                  </div>
                ) : (
                  <select name={`result_${r.memberId}`} className="input py-1" defaultValue={r.result ?? (r.suggestion?.kind === "pass" ? (r.suggestion.pass ? "pass" : "fail") : "")}>
                    <option value="">—</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="absent">Absent</option>
                  </select>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2"><button className="btn btn-primary" disabled={pending}>Submit for Head of BoT approval</button><Msg s={state} /></div>
    </form>
  );
}

export function DecideForm({ dojo, id, what }: { dojo: string; id: string; what: "event" | "results" }) {
  const [state, action, pending] = useActionState(what === "event" ? decideEventForm : decideResultsForm, {} as S);
  if (state?.ok) return <p className="text-sm font-medium text-ok">{state.ok}</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <Hidden v={{ dojo, id }} />
      <input name="note" className="input min-w-[12rem] flex-1" maxLength={300} placeholder="Note (optional)" />
      <button className="btn btn-primary" name="decision" value="approve" disabled={pending}>Approve</button>
      <button className="btn" name="decision" value="reject" disabled={pending}>{what === "event" ? "Deny" : "Send back"}</button>
      <Msg s={state} />
    </form>
  );
}

export function CancelForm({ dojo, id }: { dojo: string; id: string }) {
  const [state, action, pending] = useActionState(cancelEvent, {} as S);
  const [open, setOpen] = useState(false);
  if (state?.ok) return <p className="text-sm font-medium text-ok">{state.ok}</p>;
  if (!open) return <button type="button" className="btn text-xs" onClick={() => setOpen(true)}>Cancel event</button>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <Hidden v={{ dojo, id }} />
      <input name="reason" className="input" maxLength={300} placeholder="Reason (sent to attendees)" />
      <button className="btn" disabled={pending}>Confirm cancel</button>
      <button type="button" className="text-xs underline" onClick={() => setOpen(false)}>Keep it</button>
      <Msg s={state} />
    </form>
  );
}

export function DeleteForm({ dojo, id }: { dojo: string; id: string }) {
  const [state, action, pending] = useActionState(deleteEvent, {} as S);
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="btn text-xs text-shu" onClick={() => setOpen(true)}>Delete event</button>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <Hidden v={{ dojo, id }} />
      <span className="text-shu">Deletes the event, its activities, RSVPs and payments record for good.</span>
      <input name="confirm" className="input w-28" placeholder="Type DELETE" autoComplete="off" />
      <button className="btn text-shu" disabled={pending}>Delete for good</button>
      <button type="button" className="text-xs underline" onClick={() => setOpen(false)}>Keep it</button>
      <Msg s={state} />
    </form>
  );
}

export function TypesEditor({ dojo, types, kinds }: { dojo: string; types: EventTypeDef[]; kinds: ActivityKind[] }) {
  const [state, action, pending] = useActionState(saveEventTypes, {} as S);
  const [rows, setRows] = useState(types.map((t, i) => ({ ...t, uid: i })));
  return (
    <form action={action} className="space-y-4 text-sm">
      <Hidden v={{ dojo }} />
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-xs text-ink-soft"><tr><th className="py-1">Emoji</th><th>Name</th><th>Key</th><th>Works as</th><th>Stops decay</th><th>Achievement</th><th>Hidden</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((t, i) => (
              <tr key={t.uid}>
                <td className="py-1.5"><input name="t_emoji" className="input w-14" defaultValue={t.emoji} /></td>
                <td><input name="t_label" className="input w-40" defaultValue={t.label} /></td>
                <td><input name="t_key" className="input w-28" defaultValue={t.key} readOnly={types.some((x) => x.key === t.key)} title="Fixed once used" /></td>
                <td><select name="t_kind" className="input" defaultValue={t.kind}>{EVENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></td>
                <td className="text-center"><input type="checkbox" name="t_activity" value={String(i)} defaultChecked={t.countsActivity} /></td>
                <td className="text-center"><input type="checkbox" name="t_achievement" value={String(i)} defaultChecked={t.countsAchievement} /></td>
                <td className="text-center"><input type="checkbox" name="t_hidden" value={String(i)} defaultChecked={t.active === false} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn text-xs" onClick={() => setRows([...rows, { key: `type_${rows.length + 1}`, label: "", emoji: "📅", kind: "social", countsActivity: true, countsAchievement: true, uid: rows.length + 100 }])}>+ Add type</button>
      <p className="text-xs text-ink-soft">“Works as” sets the extra fields and rules: {EVENT_KINDS.map((k) => `${k.label}: ${k.hint}`).join(" ")} Hidden types can&apos;t be picked for new events; old events keep them.</p>
      <Field label="Activity types, one per line: emoji then name">
        <textarea name="activity_kinds" className="input min-h-40 w-full font-mono" defaultValue={kinds.map((k) => `${k.emoji} ${k.label}`).join("\n")} />
      </Field>
      <div className="flex flex-wrap items-center gap-2"><button className="btn btn-primary" disabled={pending}>Save</button><Msg s={state} /></div>
    </form>
  );
}

// ---------- Exam grading sheet (Sò, 2026-12-15) ----------

/**
 * Score matrix for one examiner (Sò, 2026-12-16): first row = the sheet's criteria, first column = the examinees,
 * a 1-10 number in each cell, a comment per row. One Save stores every complete row.
 */
export function ScoreMatrix({ dojo, eventId, sheetKey, sheet, rows, locked }: {
  dojo: string; eventId: string; sheetKey: SheetKey; sheet: Criterion[]; locked?: boolean;
  rows: { id: string; name: string; target: string; mine?: { scores: Record<string, number>; comment: string | null } }[];
}) {
  const [state, action, pending] = useActionState(saveScores, {} as S);
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const r of rows) for (const c of sheet) if (r.mine?.scores[c.key] != null) v[`${r.id}_${c.key}`] = String(r.mine.scores[c.key]);
    return v;
  });
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.mine?.comment ?? ""])));
  const ok = (x: string | undefined) => { const n = Number(x); return x !== undefined && x !== "" && Number.isInteger(n) && n >= SCORE_MIN && n <= SCORE_MAX; };
  const groups: { name: string; span: number }[] = [];
  for (const c of sheet) { const g = c.group ?? ""; if (groups.length && groups[groups.length - 1].name === g) groups[groups.length - 1].span++; else groups.push({ name: g, span: 1 }); }
  const hasGroups = groups.some((g) => g.name);
  const complete = rows.filter((r) => sheet.every((c) => ok(vals[`${r.id}_${c.key}`]))).length;
  const stick = "sticky left-0 z-10 bg-paper";
  return (
    <form action={action} className="space-y-2 text-sm">
      <Hidden v={{ dojo, event: eventId, sheet: sheetKey, candidates: rows.map((r) => r.id).join(",") }} />
      <div className="overflow-x-auto rounded-lg border border-line" data-no-pull>
        <table className="w-full border-collapse text-sm">
          <thead className="text-xs text-ink-soft">
            {hasGroups && (
              <tr>
                <th className={`${stick} border-b border-line`} />
                {groups.map((g, i) => <th key={i} colSpan={g.span} className={`border-b border-line px-1 pt-1 text-center font-semibold uppercase tracking-wide ${g.name ? "border-x" : ""}`}>{g.name}</th>)}
                <th className="border-b border-line" colSpan={2} />
              </tr>
            )}
            <tr>
              <th className={`${stick} min-w-28 sm:min-w-36 border-b border-line px-2 py-1 text-left`}>Examinee</th>
              {sheet.map((c) => (
                <th key={c.key} className="min-w-16 border-b border-line px-1 py-1 text-center align-bottom font-medium" title={c.throughout ? "Assessed throughout the test" : undefined}>
                  {c.label}{c.throughout && <span className="text-ink-soft">*</span>}
                </th>
              ))}
              <th className="border-b border-line px-1 py-1 text-center">Avg</th>
              <th className="min-w-48 border-b border-line px-1 py-1 text-left">Comment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => {
              const nums = sheet.map((c) => vals[`${r.id}_${c.key}`]).filter(ok).map(Number);
              const avg = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
              const done = nums.length === sheet.length;
              return (
                <tr key={r.id}>
                  <th className={`${stick} px-2 py-1 text-left font-medium`}>
                    {r.name}<span className="block text-xs font-normal text-ink-soft">{examTargetLabel(r.target)}{r.mine ? " · saved" : ""}</span>
                  </th>
                  {sheet.map((c) => {
                    const k = `${r.id}_${c.key}`, v = vals[k] ?? "";
                    return (
                      <td key={c.key} className="px-1 py-1 text-center">
                        <input name={`s_${k}`} type="number" inputMode="numeric" min={SCORE_MIN} max={SCORE_MAX} step={1} value={v} disabled={locked}
                          aria-label={`${r.name}: ${c.label}`}
                          onChange={(ev) => setVals((p) => ({ ...p, [k]: ev.target.value }))}
                          className={`input w-12 px-1 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${v && !ok(v) ? "!border-shu !text-shu" : ""}`} />
                      </td>
                    );
                  })}
                  <td className={`px-1 text-center tabular-nums ${done ? "font-semibold" : "text-ink-soft"}`}>{avg ?? "—"}</td>
                  <td className="px-1 py-1">
                    <input name={`c_${r.id}`} className="input w-full" maxLength={1000} value={notes[r.id] ?? ""} disabled={locked} placeholder="Optional"
                      onChange={(ev) => setNotes((p) => ({ ...p, [r.id]: ev.target.value }))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!locked && <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={pending || !complete}>Save scores</button>
        <span className="text-xs text-ink-soft">{complete}/{rows.length} rows complete · {SCORE_MIN}–{SCORE_MAX} per cell · * = throughout the test</span><Msg s={state} />
      </div>}
    </form>
  );
}

/** Admin: grading sheet items and the score → result suggestion. */
export function GradingEditor({ dojo, grading }: { dojo: string; grading: GradingRules }) {
  const [state, action, pending] = useActionState(saveGrading, {} as S);
  const band = (g: string) => grading.kyuBands.find((b) => b.grade === g)?.min ?? "";
  return (
    <form action={action} className="space-y-3 text-sm">
      <Hidden v={{ dojo }} />
      <p className="text-ink-soft">One item per line. Start a line with <code>*</code> for items assessed throughout the test, and write <code>Group: Item</code> to group items (e.g. <code>Waza: Dou</code>). Examiners score each item {SCORE_MIN} to {SCORE_MAX}.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {(["kyu", "2kyu"] as SheetKey[]).map((k) => (
          <Field key={k} label={`${SHEET_LABEL[k]} sheet`}><textarea name={`sheet_${k}`} className="input min-h-56 w-full font-mono text-xs" defaultValue={sheetText(grading.sheets[k])} /></Field>
        ))}
      </div>
      <div className="h-display text-base font-semibold">Suggested result from the average score</div>
      <p className="text-ink-soft">BoT still picks the final result. Leave a kyu blank to never suggest it.</p>
      <div className="flex flex-wrap gap-3">
        <Field label="Bogu allowed from"><input name="bogu_from" inputMode="decimal" className="input w-24" defaultValue={grading.boguFrom} /></Field>
        {KYU_AWARDS.slice().reverse().map((g) => (
          <Field key={g} label={`${examTargetLabel(g)} from`}><input name={`band_${g}`} inputMode="decimal" className="input w-20" defaultValue={band(g)} /></Field>
        ))}
        <Field label="2 kyu pass from"><input name="pass_2kyu" inputMode="decimal" className="input w-24" defaultValue={grading.passFrom["2kyu"] ?? 6} /></Field>
        <Field label="Examiners need at least">
          <select name="examiner_from" className="input" defaultValue={grading.examinerFrom}>
            {GRADES.filter((g) => g.endsWith("dan")).map((g) => <option key={g} value={g}>{examTargetLabel(g)}</option>)}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2"><button className="btn btn-primary" disabled={pending}>Save grading</button><Msg s={state} /></div>
    </form>
  );
}
