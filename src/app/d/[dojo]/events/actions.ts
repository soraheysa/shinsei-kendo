"use server";
/**
 * Club events (Sò, 2026-12-15; SQL 32). Permissions are checked here, then rows are written with the
 * service key (the event tables have no member policies).
 */
import { revalidatePath } from "next/cache";
import { notify } from "@/lib/push";
import { redirect } from "next/navigation";
import { GRADES, gradeLabel } from "@/lib/engine/access";
import { isListed, loadDojo, type DojoData } from "@/lib/data";
import { refLink } from "@/lib/engine/refs";
import {
  EXAM_TARGETS, KYU_AWARDS, KYU_GROUP, kyuOutcome, kyuResultLabel, type KyuResult, checkInState, cleanMapsUrl, daysBetween, eventSpan, examProblem, examTargetLabel,
  fullActivities, goingOrWaitlist, promotable, typeOf, validateTypes, type EventTypeDef, type ActivityKind, type EventKind,
} from "@/lib/engine/events";
import { clubToday } from "@/lib/engine/semester";
import { cleanScores, needsVenue, parseSheet, sheetFor, type GradingRules, type SheetKey } from "@/lib/engine/grading";
import {
  approverIds, canApprove, canDelete, registrationFrozen, resultsFinal, eligibleExaminers, isExaminer, canCreateType, canManage, canRecordResults, canSee, canTrackPay, canWriteReport, examApproverIds, isExamApprover,
  hostableBoards, isPublisher, kindOf, loadEvents, publishesDirectly, rulesOf, typeDefOf, type ClubEvent, type EventDetails, type HostBoard,
} from "@/lib/eventsData";
import { grantBogu, setGrade } from "@/lib/gradeWrite";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = str(f, k).replace(/[,.\s₫]/g, ""); return v ? Math.max(0, Math.round(Number(v))) : null; };
const list = (f: FormData, k: string) => [...new Set(f.getAll(k).map(String).filter(Boolean))];
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const base = (dojo: string) => `/d/${dojo}/events`;
const pageOf = (dojo: string, id: string) => `${base(dojo)}/${id}`;
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const range = (a: string | null, b: string | null) => (!a ? "date to be decided" : !b || b === a ? dayLabel(a) : `${dayLabel(a)} to ${dayLabel(b)}`);

async function live(dojo: string): Promise<{ d: DojoData } | { error: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!d.me.memberId) return { error: "Only club members can do this." };
  return { d };
}
async function oneEvent(d: DojoData, id: string) {
  const data = await loadEvents(d, { id, all: true });
  const e = data.events[0];
  return e ? { data, e } : null;
}

async function notifyMembers(dojoId: string, memberIds: string[], title: string, body: string, link: string) {
  const ids = [...new Set(memberIds)];
  if (!ids.length) return;
  const svc = supabaseService();
  const { data } = await svc.from("members").select("profile_id").in("id", ids).not("profile_id", "is", null);
  const rows = (data ?? []).map((m) => ({ dojo_id: dojoId, profile_id: m.profile_id, title, body, link }));
  if (rows.length) await notify(svc, rows);
}
/** Everyone who should hear that an event is on: the whole club, the invitees, or the board. */
function audience(d: DojoData, e: ClubEvent): string[] {
  const listed = d.members.filter(isListed);
  const ids = e.visibility === "club" ? listed.map((m) => m.id)
    : e.visibility === "board" ? listed.filter((m) => ["owner", "admin", "board"].includes(m.role)).map((m) => m.id)
    : e.invitees;
  return [...ids, ...(e.hostMember ? [e.hostMember] : []), ...e.coHosts];
}
const goingIds = (rsvps: { eventId: string; memberId: string; status: string }[], id: string) => rsvps.filter((r) => r.eventId === id && r.status !== "declined").map((r) => r.memberId);

/** Once decided, every approver's notification about it is read and archived (one person decides for all). */
async function closeRefs(dojoId: string, kind: "event" | "exam_results", id: string) {
  const now = new Date().toISOString();
  const run = (patch: Record<string, string>) => supabaseService().from("notifications").update(patch).eq("dojo_id", dojoId).is("read_at", null).like("link", `%ref=${kind}:${id}%`);
  const { error } = await run({ read_at: now, archived_at: now });
  if (error) await run({ read_at: now });
}

// ---------- Create and edit ----------

/** Reads the event form. Returns the row to write, or an error. */
function eventRow(d: DojoData, f: FormData, existing: ClubEvent | null): { row: Record<string, unknown>; options: { startsOn: string; endsOn: string }[]; kind: EventKind } | { error: string } {
  const r = rulesOf(d);
  const type = str(f, "type");
  const def = r.types.find((t) => t.key === type && t.active !== false) ?? (existing?.type === type ? typeOf(r, type) : null);
  if (!def) return { error: "Pick an event type." };
  if (!canCreateType(d, type)) return { error: "Only the Board of Training and above create examinations." };
  const title = str(f, "title").slice(0, 100);
  if (!title) return { error: "Give the event a name." };
  const kind = def.kind;
  const poll = str(f, "date_mode") === "poll";
  let startsOn: string | null = str(f, "starts_on") || null, endsOn: string | null = str(f, "ends_on") || startsOn;
  const options: { startsOn: string; endsOn: string }[] = [];
  if (poll) {
    startsOn = null; endsOn = null;
    for (let i = 0; i < 4; i++) {
      const a = str(f, `opt_start_${i}`), b = str(f, `opt_end_${i}`) || a;
      if (!a) continue;
      if (!isDate(a) || !isDate(b) || b < a) return { error: "Each date option needs a start and an end on or after it." };
      options.push({ startsOn: a, endsOn: b });
    }
    if (!options.length && !existing) return { error: "Add at least one date option for the poll." };
  } else {
    if (!startsOn || !isDate(startsOn)) return { error: "Pick the start date (or choose a date poll)." };
    if (!endsOn || !isDate(endsOn) || endsOn < startsOn) return { error: "The end date can't be before the start." };
    if (daysBetween(startsOn, endsOn) > 30) return { error: "An event can run 31 days at most." };
  }
  const me = d.me!.memberId!;
  const pickHost = str(f, "host");
  const host = isPublisher(d) && pickHost && d.members.some((m) => m.id === pickHost && isListed(m)) ? pickHost : existing?.hostMember ?? me;
  const coHosts = list(f, "co_hosts").filter((id) => id !== host && d.members.some((m) => m.id === id && isListed(m))).slice(0, 8);
  const visibility = ["club", "invite", "board"].includes(str(f, "visibility")) ? str(f, "visibility") : "club";
  const invitees = visibility === "invite" ? list(f, "invitees").filter((id) => d.members.some((m) => m.id === id && isListed(m))) : [];
  if (visibility === "invite" && !invitees.length) return { error: "Pick who's invited." };
  const deadline = str(f, "rsvp_deadline");
  if (deadline && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(deadline)) return { error: "Use a date and time for the RSVP deadline." };
  const coverUrl = str(f, "cover_url");
  if (coverUrl && !/^https:\/\/\S+$/.test(coverUrl)) return { error: "The cover image must be an https:// link." };
  const details: EventDetails = {};
  const hb = str(f, "host_board") as HostBoard | "";
  if (hb && hb !== existing?.details.hostBoard && !hostableBoards(d).includes(hb)) return { error: "You can only host as a board you sit on." };
  if (hb) details.hostBoard = hb;
  const text = (k: string, n = 500) => str(f, k).slice(0, n) || undefined;
  details.dressCode = text("dress_code", 200);
  if (kind === "exam") {
    details.examiners = text("examiners", 300);
    details.grades = list(f, "grades").filter((g) => EXAM_TARGETS.includes(g)).sort((a, b) => EXAM_TARGETS.indexOf(a) - EXAM_TARGETS.indexOf(b));
    details.fee = num(f, "fee") ?? undefined;
    if (!details.grades.length) return { error: "Pick the grades this exam tests." };
    // Panel for the grading sheet (Sò, 2026-12-15): verified 3 dan+, chosen by BoT and above.
    const before = existing?.details.examinerIds ?? [];
    const picked = list(f, "examiner_ids");
    if (canRecordResults(d)) {
      const ok = new Set(eligibleExaminers(d).map((m) => m.id));
      details.examinerIds = picked.filter((x) => ok.has(x) || before.includes(x)).slice(0, 12);
    } else details.examinerIds = before;
    const place = text("venue_place", 200), address = text("venue_address", 300), rawMaps = str(f, "venue_maps");
    const mapsUrl = rawMaps ? cleanMapsUrl(rawMaps) : null;
    if (mapsUrl === "bad") return { error: "The venue map link must be a Google Maps link." };
    if (place || address || mapsUrl) details.venue = { place, address, mapsUrl: mapsUrl ?? undefined };
    if (needsVenue(details.grades) && !(place || address || mapsUrl)) return { error: "1 kyu and above can't be held at the club. Add the exam venue." };
  }
  if (kind === "taikai") {
    details.divisions = text("divisions", 300); details.lineup = text("lineup", 1000); details.entryFee = num(f, "entry_fee") ?? undefined;
    const u = str(f, "organiser_url");
    if (u && !/^https?:\/\/\S+$/.test(u)) return { error: "The organiser link must start with http:// or https://." };
    details.organiserUrl = u || undefined;
  }
  if (kind === "trip" || kind === "camp") {
    details.accommodation = text("accommodation"); details.transport = text("transport"); details.meetingPoint = text("meeting_point", 300); details.packing = text("packing", 1000);
  }
  const bank = str(f, "bank").slice(0, 20), account = str(f, "account").replace(/\s/g, "").slice(0, 30);
  if ((bank || account) && !(bank && account)) return { error: "Give both the bank and the account number, or neither." };
  const row: Record<string, unknown> = {
    type, title, description: str(f, "description").slice(0, 4000) || null, cover_url: coverUrl || null,
    host_member: host, co_hosts: coHosts, visibility, invitees,
    rsvp_deadline: deadline ? new Date(`${deadline}:00+07:00`).toISOString() : null,
    capacity: num(f, "capacity") || null, max_guests: Math.min(10, num(f, "max_guests") ?? 1), expected_pax: num(f, "expected_pax") || null,
    deposit: num(f, "deposit") ?? 0,
    payment: bank ? { bank, account, name: str(f, "acct_name").slice(0, 60) || undefined, note: str(f, "pay_note").slice(0, 200) || undefined } : {},
    counts_activity: f.get("counts_activity") === "on", counts_achievement: f.get("counts_achievement") === "on",
    mandatory: kind === "meeting" && f.get("mandatory") === "on",
    details, updated_at: new Date().toISOString(),
  };
  if (!poll || !existing) { row.starts_on = startsOn; row.ends_on = endsOn; }
  return { row, options, kind };
}

export async function createEvent(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const parsed = eventRow(d, f, null);
  if ("error" in parsed) return parsed;
  const direct = publishesDirectly(d, String(parsed.row.type));
  const svc = supabaseService();
  const { data, error } = await svc.from("events").insert({
    ...parsed.row, dojo_id: d.dojo.id, status: direct ? "published" : "pending", created_by: d.me!.profileId, created_by_member: d.me!.memberId,
    ...(direct ? { decided_by: d.me!.profileId, decided_at: new Date().toISOString() } : {}),
  }).select("*").single();
  if (error) return { error: error.message.includes("events") && error.message.includes("exist") ? "Run SQL 32 (events) in Supabase first." : error.message };
  if (parsed.options.length) await svc.from("event_date_options").insert(parsed.options.map((o) => ({ dojo_id: d.dojo.id, event_id: data.id, starts_on: o.startsOn, ends_on: o.endsOn, proposed_by: d.me!.memberId })));
  const e = (await oneEvent(d, data.id))!.e;
  if (direct) await announce(d, dojo, e);
  else {
    const kind = kindOf(d, e);
    await notifyMembers(d.dojo.id, approverIds(d, e).filter((id) => id !== d.me!.memberId), `Event to approve: ${e.title}`,
      `${d.members.find((m) => m.id === d.me!.memberId)?.name ?? "A member"} proposed ${kind === "exam" ? "an examination" : "an event"} (${range(e.startsOn, e.endsOn)}). Approve it to show it to everyone.`,
      refLink(pageOf(dojo, e.id), "event", e.id));
  }
  revalidatePath(base(dojo));
  redirect(`${pageOf(dojo, data.id)}?created=${direct ? "published" : "pending"}`);
}

async function announce(d: DojoData, dojo: string, e: ClubEvent) {
  const def = typeDefOf(d, e);
  await notifyMembers(d.dojo.id, audience(d, e).filter((id) => id !== d.me?.memberId), `${def.emoji} New event: ${e.title}`,
    `${range(e.startsOn, e.endsOn)}${e.startsOn ? "" : " (vote on the dates)"}. Tap to see the plan and RSVP.`, pageOf(dojo, e.id));
}

export async function updateEvent(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canManage(d, got.e)) return { error: "Only the host, co-hosts and approvers edit this event." };
  if (resultsFinal(got.e)) return { error: "The exam results are approved and final; this exam can't be edited." };
  if (got.e.status === "cancelled" || got.e.status === "rejected") return { error: "This event is closed." };
  const parsed = eventRow(d, f, got.e);
  if ("error" in parsed) return parsed;
  const svc = supabaseService();
  const { error } = await svc.from("events").update(parsed.row).eq("id", id);
  if (error) return { error: error.message };
  if (parsed.options.length) await svc.from("event_date_options").upsert(parsed.options.map((o) => ({ dojo_id: d.dojo.id, event_id: id, starts_on: o.startsOn, ends_on: o.endsOn, proposed_by: d.me!.memberId })), { onConflict: "event_id,starts_on,ends_on", ignoreDuplicates: true });
  const moved = got.e.status === "published" && (parsed.row.starts_on !== undefined && (parsed.row.starts_on !== got.e.startsOn || parsed.row.ends_on !== got.e.endsOn));
  if (moved) await notifyMembers(d.dojo.id, goingIds(got.data.rsvps, id).filter((x) => x !== d.me!.memberId), `${got.e.title}: dates changed`,
    `Now ${range(parsed.row.starts_on as string | null, parsed.row.ends_on as string | null)}.`, pageOf(dojo, id));
  revalidatePath(pageOf(dojo, id));
  redirect(pageOf(dojo, id));
}

/** Approve or deny a proposed event. Throws on errors (the inbox catches them). */
export async function decideEvent(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), approve = str(f, "decision") === "approve";
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got) throw new Error("Event not found.");
  const { e } = got;
  if (!canApprove(d, e)) throw new Error(kindOf(d, e) === "exam" ? "The Head of BoT approves examinations." : "Only Heads, Deputy Heads, the owner and admins approve events.");
  if (e.status !== "pending") throw new Error("This event was already handled.");
  const note = str(f, "note").slice(0, 300) || null;
  const svc = supabaseService();
  const { data: done } = await svc.from("events").update({ status: approve ? "published" : "rejected", decided_by: d.me!.profileId, decided_at: new Date().toISOString(), decision_note: note })
    .eq("id", id).eq("status", "pending").select("id");
  if (!done?.length) throw new Error("This event was already handled.");
  await closeRefs(d.dojo.id, "event", id);
  const owners = [e.createdByMember, e.hostMember].filter((x): x is string => !!x);
  await notifyMembers(d.dojo.id, owners, approve ? `Event approved: ${e.title}` : `Event not approved: ${e.title}`, note ?? (approve ? "It's now on the Events page." : "Talk to the approver for details."), pageOf(dojo, id));
  if (approve) await announce(d, dojo, { ...e, status: "published" });
  revalidatePath(base(dojo));
  revalidatePath(`/d/${dojo}`, "layout");
}
export async function decideEventForm(_: unknown, f: FormData): Promise<S> {
  try { await decideEvent(f); } catch (err) { return { error: err instanceof Error ? err.message : "Couldn't do that." }; }
  return { ok: str(f, "decision") === "approve" ? "Approved and announced." : "Denied." };
}

export async function cancelEvent(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canManage(d, got.e)) return { error: "Only the host, co-hosts and approvers cancel this event." };
  if (resultsFinal(got.e)) return { error: "The exam results are approved and final; this exam can't be cancelled." };
  const svc = supabaseService();
  if (got.e.status === "pending") {
    await svc.from("events").update({ status: "cancelled" }).eq("id", id);
  } else {
    if (got.e.status !== "published") return { error: "This event is already closed." };
    await svc.from("events").update({ status: "cancelled", decision_note: str(f, "reason").slice(0, 300) || null }).eq("id", id);
    await notifyMembers(d.dojo.id, goingIds(got.data.rsvps, id).filter((x) => x !== d.me!.memberId), `Cancelled: ${got.e.title}`, str(f, "reason") || "The host cancelled this event.", pageOf(dojo, id));
  }
  revalidatePath(base(dojo));
  return { ok: "Event cancelled." };
}

/** Delete an event and everything under it (activities, RSVPs, polls, grading sheets). Can't be undone. */
export async function deleteEvent(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got) return { error: "Event not found." };
  if (!canDelete(d, got.e)) return { error: resultsFinal(got.e) ? "The exam results are approved and final; this exam can't be deleted." : "Only the host, co-hosts and approvers delete this event." };
  if (str(f, "confirm").toLowerCase() !== "delete") return { error: "Type DELETE to confirm." };
  const svc = supabaseService();
  const { error } = await svc.from("events").delete().eq("id", id).eq("dojo_id", d.dojo.id);
  if (error) return { error: error.message };
  await closeRefs(d.dojo.id, "event", id);
  await closeRefs(d.dojo.id, "exam_results", id);
  const upcoming = got.e.status === "published" && (!got.e.endsOn || got.e.endsOn >= clubToday());
  if (upcoming) await notifyMembers(d.dojo.id, goingIds(got.data.rsvps, id).filter((x) => x !== d.me!.memberId), `Removed: ${got.e.title}`, "This event was deleted by its organisers.", base(dojo));
  revalidatePath(base(dojo));
  redirect(`${base(dojo)}?deleted=1`);
}

// ---------- Activities ----------

export async function saveActivity(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event"), activityId = str(f, "activity");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canManage(d, got.e)) return { error: "Only the host, co-hosts and approvers change activities." };
  if (got.e.status === "cancelled" || got.e.status === "rejected") return { error: "This event is closed." };
  const r = rulesOf(d);
  const title = str(f, "title").slice(0, 100);
  if (!title) return { error: "Name the activity." };
  // Several types at once are fine (food + drink + karaoke).
  const kind = list(f, "kind").filter((k) => r.activityKinds.some((x) => x.key === k)).slice(0, 6).join(",") || "other";
  const dayNo = Math.max(1, Math.min(31, Number(str(f, "day_no")) || 1));
  const days = got.e.startsOn && got.e.endsOn ? daysBetween(got.e.startsOn, got.e.endsOn) + 1 : 31;
  if (dayNo > days) return { error: `This event has ${days} day(s).` };
  const startsAt = str(f, "starts_at"), endsAt = str(f, "ends_at");
  if ((startsAt && !isTime(startsAt)) || (endsAt && !isTime(endsAt))) return { error: "Use HH:MM for times." };
  if (endsAt && !startsAt) return { error: "Add a start time too." };
  const maps = cleanMapsUrl(str(f, "maps_url"));
  if (maps === "bad") return { error: "Paste a Google Maps link (google.com/maps or maps.app.goo.gl), or leave it empty." };
  const row = {
    title, kind, day_no: dayNo, starts_at: startsAt || null, ends_at: endsAt || null,
    place: str(f, "place").slice(0, 120) || null, address: str(f, "address").slice(0, 300) || null, maps_url: maps,
    cost: num(f, "cost") ?? 0, cost_mode: str(f, "cost_mode") === "shared" ? "shared" : "person",
    capacity: num(f, "capacity") || null, note: str(f, "note").slice(0, 500) || null,
  };
  const svc = supabaseService();
  const { error } = activityId
    ? await svc.from("event_activities").update(row).eq("id", activityId).eq("event_id", id)
    : await svc.from("event_activities").insert({ ...row, dojo_id: d.dojo.id, event_id: id });
  if (error) return { error: error.message };
  revalidatePath(pageOf(dojo, id));
  return { ok: activityId ? "Activity saved." : "Activity added." };
}

export async function deleteActivity(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "event"), activityId = str(f, "activity");
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const got = await oneEvent(ctx.d, id);
  if (!got || !canManage(ctx.d, got.e)) throw new Error("Only the host, co-hosts and approvers change activities.");
  const svc = supabaseService();
  await svc.from("event_activities").delete().eq("id", activityId).eq("event_id", id);
  // Drop it from everyone's picks.
  for (const r of got.data.rsvps.filter((x) => x.activities.includes(activityId)))
    await svc.from("event_rsvps").update({ activities: r.activities.filter((a) => a !== activityId) }).eq("id", r.id);
  revalidatePath(pageOf(dojo, id));
}

// ---------- RSVP ----------

export async function rsvp(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const me = d.me!.memberId!;
  const got = await oneEvent(d, id);
  if (!got || !canSee(d, got.e)) return { error: "Event not found." };
  const { e, data } = got;
  if (e.status !== "published") return { error: "This event isn't open for RSVP." };
  if (registrationFrozen(e)) return { error: resultsFinal(e) ? "The exam results are approved and final; registrations can't change." : "The results are with the Head of BoT; registrations can't change now." };
  const manager = canManage(d, e);
  if (e.rsvpDeadline && Date.now() > Date.parse(e.rsvpDeadline) && !manager) return { error: "RSVP has closed. Ask the host." };
  const span = eventSpan(e.startsOn, e.endsOn, data.activities);
  if (span && Date.now() > span.end) return { error: "This event is over." };
  const kind = kindOf(d, e);
  const want = str(f, "status");
  if (!["going", "maybe", "declined"].includes(want)) return { error: "Pick Going, Maybe or Can't go." };
  const mine = data.rsvps.find((r) => r.memberId === me);
  const guests = kind === "exam" ? 0 : Math.max(0, Math.min(e.maxGuests, Number(str(f, "guests")) || 0));
  const acts = data.activities.map((a) => a.id);
  const whole = kind === "exam" || str(f, "scope") !== "pick";
  const picked = whole ? [] : list(f, "activities").filter((a) => acts.includes(a));
  if (want !== "declined" && !whole && !picked.length) return { error: "Tick the activities you'll join, or choose the whole event." };
  const note = str(f, "note").slice(0, 300) || null;
  if (want === "declined" && e.mandatory && !note) return { error: "This meeting is mandatory. Add a reason for missing it." };
  let examTarget: string | null = null;
  if (kind === "exam" && want !== "declined") {
    examTarget = str(f, "exam_target");
    const m = d.members.find((x) => x.id === me);
    const problem = examProblem(examTarget, e.details.grades ?? [], m?.grade ?? null, Boolean(m?.gradeVerified));
    if (problem) return { error: problem };
  }
  const tripLike = kind === "trip" || kind === "camp";
  const emName = str(f, "emergency_name").slice(0, 80), emPhone = str(f, "emergency_phone").slice(0, 30);
  if (tripLike && want === "going" && !(emName && emPhone)) return { error: "Add an emergency contact (name and phone) for this trip. Only the hosts see it." };
  let status: "going" | "maybe" | "declined" | "waitlist" = want as "going" | "maybe" | "declined";
  if (want === "going") {
    const full = fullActivities(whole ? acts : picked, data.activities, data.rsvps, me, guests);
    if (full.length) return { error: `Full: ${full.map((x) => data.activities.find((a) => a.id === x)?.title).join(", ")}. Untick it or ask the host.` };
    // Keep a seat already held; otherwise going while seats last.
    status = mine?.status === "going" && (mine.guests >= guests) ? "going" : goingOrWaitlist(e.capacity, data.rsvps, me, guests);
  }
  const row = {
    status, whole, activities: picked, guests, note, exam_target: examTarget,
    emergency_name: tripLike ? emName || null : null, emergency_phone: tripLike ? emPhone || null : null, updated_at: new Date().toISOString(),
  };
  const svc = supabaseService();
  const { error } = mine
    ? await svc.from("event_rsvps").update(row).eq("id", mine.id)
    : await svc.from("event_rsvps").insert({ ...row, dojo_id: d.dojo.id, event_id: id, member_id: me });
  if (error) return { error: error.message };
  // A seat freed up: move people up from the waitlist.
  if (mine?.status === "going" && status !== "going") await promote(d, dojo, e);
  revalidatePath(pageOf(dojo, id));
  return {
    ok: status === "waitlist" ? `The event is full, so you're on the waitlist. You'll be told if a seat frees up.`
      : status === "going" ? kind === "exam" ? `Registered for ${examTargetLabel(examTarget!)}.` : "You're going! See you there."
      : status === "maybe" ? "Marked as maybe." : "Got it, you can't make it.",
  };
}

async function promote(d: DojoData, dojo: string, e: ClubEvent) {
  const fresh = await loadEvents(d, { id: e.id, all: true });
  const up = promotable(e.capacity, fresh.rsvps.filter((r) => r.eventId === e.id));
  if (!up.length) return;
  await supabaseService().from("event_rsvps").update({ status: "going" }).eq("event_id", e.id).in("member_id", up);
  await notifyMembers(d.dojo.id, up, `You're in: ${e.title}`, "A seat freed up, so you moved off the waitlist.", pageOf(dojo, e.id));
}

// ---------- Date poll ----------

export async function proposeDates(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canSee(d, got.e) || got.e.status === "cancelled" || got.e.status === "rejected") return { error: "Event not found." };
  if (got.e.startsOn) return { error: "The dates are already set." };
  const a = str(f, "starts_on"), b = str(f, "ends_on") || a;
  if (!isDate(a) || !isDate(b) || b < a) return { error: "Pick a start and an end on or after it." };
  if (a < clubToday()) return { error: "Pick dates from today on." };
  if (daysBetween(a, b) > 30) return { error: "An event can run 31 days at most." };
  if (got.data.options.length >= 12) return { error: "This poll already has 12 options." };
  const svc = supabaseService();
  const { data: opt, error } = await svc.from("event_date_options").insert({ dojo_id: d.dojo.id, event_id: id, starts_on: a, ends_on: b, proposed_by: d.me!.memberId }).select("id").single();
  if (error) return { error: error.message.includes("duplicate") ? "Those dates are already an option." : error.message };
  await svc.from("event_date_votes").insert({ option_id: opt.id, member_id: d.me!.memberId, dojo_id: d.dojo.id });
  revalidatePath(pageOf(dojo, id));
  return { ok: `Added ${range(a, b)} with your vote.` };
}

export async function toggleDateVote(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "event"), option = str(f, "option");
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canSee(d, got.e) || got.e.startsOn) return;
  const o = got.data.options.find((x) => x.id === option);
  if (!o) return;
  const svc = supabaseService();
  if (o.voters.includes(d.me!.memberId!)) await svc.from("event_date_votes").delete().eq("option_id", option).eq("member_id", d.me!.memberId);
  else await svc.from("event_date_votes").insert({ option_id: option, member_id: d.me!.memberId, dojo_id: d.dojo.id });
  revalidatePath(pageOf(dojo, id));
}

/** The host picks the winning dates; everyone who voted or RSVP'd is told. */
export async function pickDates(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "event"), option = str(f, "option");
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || !canManage(d, got.e)) throw new Error("Only the host, co-hosts and approvers pick the dates.");
  const o = got.data.options.find((x) => x.id === option);
  if (!o) throw new Error("Option not found.");
  await supabaseService().from("events").update({ starts_on: o.startsOn, ends_on: o.endsOn, updated_at: new Date().toISOString() }).eq("id", id);
  if (got.e.status === "published") {
    const voters = got.data.options.flatMap((x) => x.voters);
    await notifyMembers(d.dojo.id, [...voters, ...goingIds(got.data.rsvps, id)].filter((x) => x !== d.me!.memberId), `${got.e.title}: dates set`,
      `It's ${range(o.startsOn, o.endsOn)}. RSVP if you haven't.`, pageOf(dojo, id));
  }
  revalidatePath(pageOf(dojo, id));
}

// ---------- On the day ----------

export async function checkIn(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const me = d.me!.memberId!;
  const got = await oneEvent(d, id);
  if (!got || !canSee(d, got.e) || got.e.status !== "published") return { error: "This event isn't open." };
  const st = checkInState(eventSpan(got.e.startsOn, got.e.endsOn, got.data.activities), Date.now(), got.data.rules.checkInOpensMin);
  if (st === "early") return { error: `Check-in opens ${got.data.rules.checkInOpensMin} minutes before the first activity.` };
  if (st !== "open") return { error: "Check-in is closed for this event." };
  const mine = got.data.rsvps.find((r) => r.memberId === me);
  if (mine?.checkedInAt) return { ok: "You're already checked in." };
  const now = new Date().toISOString();
  const svc = supabaseService();
  const { error } = mine
    ? await svc.from("event_rsvps").update({ checked_in_at: now, ...(mine.status === "going" ? {} : { status: "going" }) }).eq("id", mine.id)
    : await svc.from("event_rsvps").insert({ dojo_id: d.dojo.id, event_id: id, member_id: me, status: "going", whole: true, checked_in_at: now });
  if (error) return { error: error.message };
  revalidatePath(pageOf(dojo, id));
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Checked in. Enjoy!" };
}

/** Host side: check someone in or undo it. */
export async function markAttendance(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "event"), member = str(f, "member"), on = str(f, "on") === "1";
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const got = await oneEvent(ctx.d, id);
  if (!got || !canManage(ctx.d, got.e)) throw new Error("Only the host, co-hosts and approvers mark attendance.");
  const r = got.data.rsvps.find((x) => x.memberId === member);
  if (!r) return;
  await supabaseService().from("event_rsvps").update({ checked_in_at: on ? new Date().toISOString() : null }).eq("id", r.id);
  revalidatePath(pageOf(dojo, id));
  revalidatePath(`/d/${dojo}`, "layout");
}

// ---------- Money ----------

/** Real money (VND) a member paid the host or treasurer. */
export async function markPaid(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event"), member = str(f, "member");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const got = await oneEvent(ctx.d, id);
  if (!got || !canTrackPay(ctx.d, got.e)) return { error: "Only the hosts, approvers and the EMB CFO track payments." };
  const r = got.data.rsvps.find((x) => x.memberId === member);
  if (!r) return { error: "That member hasn't RSVP'd." };
  const paid = num(f, "paid") ?? 0;
  const { error } = await supabaseService().from("event_rsvps").update({ paid, paid_at: paid ? new Date().toISOString() : null, paid_by: ctx.d.me!.profileId }).eq("id", r.id);
  if (error) return { error: error.message };
  revalidatePath(pageOf(dojo, id));
  return { ok: "Saved." };
}

export async function saveReport(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const got = await oneEvent(ctx.d, id);
  if (!got || !canWriteReport(ctx.d, got.e)) return { error: "The host, co-hosts and EMB and up write the report." };
  const photos = str(f, "photos_url");
  if (photos && !/^https:\/\/\S+$/.test(photos)) return { error: "The album must be an https:// link." };
  const report = { actualCost: num(f, "actual_cost") ?? undefined, notes: str(f, "notes").slice(0, 4000) || undefined, photosUrl: photos || undefined, at: new Date().toISOString(), by: ctx.d.me!.memberId };
  const { error } = await supabaseService().from("events").update({ report }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(pageOf(dojo, id));
  return { ok: "Report saved." };
}

/** Link a quest (Taikai quest, club quest that pays SHC) to the event. */
export async function linkQuest(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event"), task = str(f, "task");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const got = await oneEvent(ctx.d, id);
  if (!got || !canManage(ctx.d, got.e)) return { error: "Only the host, co-hosts and approvers link a quest." };
  if (task && !ctx.d.tasks.some((t) => t.id === task && t.approval === "approved")) return { error: "Pick an approved quest." };
  const { error } = await supabaseService().from("events").update({ linked_task: task || null }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(pageOf(dojo, id));
  return { ok: task ? "Quest linked." : "Quest unlinked." };
}

// ---------- Examination results ----------

/** BoT and above record pass / fail / absent for each registrant; the Head of BoT approves before grades change. */
export async function saveResults(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  if (!canRecordResults(d)) return { error: "Only the Board of Training and above record exam results." };
  const got = await oneEvent(d, id);
  if (!got || kindOf(d, got.e) !== "exam") return { error: "Exam not found." };
  if (resultsFinal(got.e)) return { error: "These results are approved and final; they can't be changed." };
  if (got.e.resultsStatus === "pending") return { error: "These results are already with the Head of BoT. They can send them back if something needs fixing." };
  if (!got.e.startsOn || got.e.startsOn > clubToday()) return { error: "Record results on or after the exam day." };
  const regs = got.data.rsvps.filter((r) => r.status === "going" && r.examTarget);
  const svc = supabaseService();
  let n = 0, passed = 0;
  // Bogu & kyu test (Sò, 2026-12-15): bogu yes/no plus the kyu given, kept in details.kyuResults.
  const kyuResults: Record<string, KyuResult> = { ...(got.e.details.kyuResults ?? {}) };
  for (const r of regs) {
    let result: string | null;
    if (r.examTarget === KYU_GROUP) {
      const k = str(f, `kyu_${r.memberId}`);
      if (k === "absent") result = "absent";
      else if (k === "none" || KYU_AWARDS.includes(k)) {
        const res = { bogu: str(f, `bogu_${r.memberId}`) === "yes", grade: k === "none" ? null : k };
        kyuResults[r.memberId] = res;
        result = kyuOutcome(res);
      } else result = null;
    } else {
      const v = str(f, `result_${r.memberId}`);
      result = ["pass", "fail", "absent"].includes(v) ? v : null;
    }
    if (result) n++;
    if (result === "pass") passed++;
    await svc.from("event_rsvps").update({ exam_result: result }).eq("id", r.id);
  }
  await svc.from("events").update({ details: { ...got.e.details, kyuResults } }).eq("id", id);
  revalidatePath(`/d/${dojo}/admin/grading`, "layout");
  if (n < regs.length) return { error: `Saved ${n} of ${regs.length}. Give every candidate a result, then submit.` };
  await svc.from("events").update({ results_status: "pending", results_by: d.me!.profileId }).eq("id", id);
  await notifyMembers(d.dojo.id, examApproverIds(d).filter((x) => x !== d.me!.memberId), `Exam results to approve: ${got.e.title}`,
    `${passed} passed (bogu or a grade) out of ${regs.length}. Approving updates their grades and bogu.`,
    refLink(pageOf(dojo, id), "exam_results", id));
  revalidatePath(pageOf(dojo, id));
  revalidatePath(`/d/${dojo}/admin/grading`, "layout");
  return { ok: "Results sent to the Head of BoT for approval." };
}

/** Head of BoT (or owner/admin) approves the results: passes get the grade (or bogu). Deny sends them back. Throws on errors. */
export async function decideResults(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), approve = str(f, "decision") === "approve";
  const ctx = await live(dojo);
  if ("error" in ctx) throw new Error(ctx.error);
  const { d } = ctx;
  if (!isExamApprover(d)) throw new Error("The Head of BoT approves exam results.");
  const got = await oneEvent(d, id);
  if (!got || got.e.resultsStatus !== "pending") throw new Error("These results aren't waiting for approval.");
  const svc = supabaseService();
  await closeRefs(d.dojo.id, "exam_results", id);
  if (!approve) {
    await svc.from("events").update({ results_status: null }).eq("id", id);
    await notifyMembers(d.dojo.id, [got.e.hostMember, ...got.e.coHosts].filter((x): x is string => !!x), `Exam results sent back: ${got.e.title}`, str(f, "note") || "Check the results and submit again.", pageOf(dojo, id));
    revalidatePath(pageOf(dojo, id));
    return;
  }
  const { data: claimed } = await svc.from("events").update({ results_status: "approved" }).eq("id", id).eq("results_status", "pending").select("id");
  if (!claimed?.length) throw new Error("These results were already handled.");
  const regs = got.data.rsvps.filter((r) => r.status === "going" && r.examTarget && r.examResult);
  const problems: string[] = [];
  for (const r of regs) {
    const name = d.members.find((m) => m.id === r.memberId)?.name ?? "?";
    if (r.examTarget === KYU_GROUP) {
      const res = got.e.details.kyuResults?.[r.memberId];
      if (r.examResult !== "absent" && res) {
        // Never lower a grade someone already holds.
        const cur = d.members.find((m) => m.id === r.memberId);
        const higher = !cur?.grade || !cur.gradeVerified || GRADES.indexOf(res.grade ?? "") > GRADES.indexOf(cur.grade);
        if (res.grade && higher) { const err = await setGrade(d, r.memberId, res.grade, "assigned", null, `Bogu & kyu test: ${got.e.title}`); if (err) problems.push(`${name}: ${err}`); }
        if (res.bogu) { const err = await grantBogu(d, r.memberId); if (err) problems.push(`${name}: ${err}`); }
      }
      await notifyMembers(d.dojo.id, [r.memberId], `Bogu & kyu test result${res && kyuOutcome(res) === "pass" ? " 🎉" : ""}`,
        r.examResult === "absent" ? "Marked absent." : `${kyuResultLabel(res)}. ${res && kyuOutcome(res) === "pass" ? "Your profile is updated." : "Keep training!"}`, pageOf(dojo, id));
      continue;
    }
    if (r.examResult === "pass") {
      const err = r.examTarget === "bogu" ? await grantBogu(d, r.memberId) : await setGrade(d, r.memberId, r.examTarget!, "assigned", null, `Passed: ${got.e.title}`);
      if (err) problems.push(`${name}: ${err}`);
    }
    const what = r.examTarget === "bogu" ? "the bogu test" : gradeLabel(r.examTarget!);
    await notifyMembers(d.dojo.id, [r.memberId], r.examResult === "pass" ? `Passed: ${what} 🎉` : `Exam result: ${what}`,
      r.examResult === "pass" ? `Congratulations! Your ${r.examTarget === "bogu" ? "bogu status" : "grade"} is updated.` : r.examResult === "absent" ? "Marked absent." : "Not this time. Keep training!", pageOf(dojo, id));
  }
  revalidatePath(`/d/${dojo}`, "layout");
  if (problems.length) throw new Error(`Approved, but some updates failed: ${problems.join("; ")}`);
}
export async function decideResultsForm(_: unknown, f: FormData): Promise<S> {
  try { await decideResults(f); } catch (err) { return { error: err instanceof Error ? err.message : "Couldn't do that." }; }
  return { ok: str(f, "decision") === "approve" ? "Approved. Grades are updated." : "Sent back." };
}

// ---------- Admin: event types ----------

export async function saveEventTypes(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  if (!isPublisher(d)) return { error: "Only the owner, admins, Heads and Deputy Heads edit event types." };
  const keys = f.getAll("t_key").map(String);
  const types: EventTypeDef[] = keys.map((key, i) => ({
    key: key.trim().toLowerCase(), label: String(f.getAll("t_label")[i] ?? "").trim().slice(0, 40), emoji: String(f.getAll("t_emoji")[i] ?? "").trim().slice(0, 8) || "📅",
    kind: String(f.getAll("t_kind")[i] ?? "social") as EventKind,
    countsActivity: f.getAll("t_activity").map(String).includes(String(i)), countsAchievement: f.getAll("t_achievement").map(String).includes(String(i)),
    active: !f.getAll("t_hidden").map(String).includes(String(i)),
  })).filter((t) => t.key || t.label);
  for (const t of types) if (!t.key) t.key = t.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24);
  const bad = validateTypes(types);
  if (bad) return { error: bad };
  const kinds: ActivityKind[] = str(f, "activity_kinds").split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const [emoji, ...rest] = line.split(/\s+/);
    const label = rest.join(" ").slice(0, 30) || emoji;
    return { key: label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "other", label, emoji: rest.length ? emoji : "📍" };
  });
  if (!kinds.length) return { error: "Keep at least one activity type." };
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const events = { ...((raw.events as object) ?? {}), types, activityKinds: kinds };
  const { error } = await svc.from("dojos").update({ rules: { ...raw, events } }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: `Saved ${types.length} event types and ${kinds.length} activity types.` };
}

// ---------- Exam grading sheets (Sò, 2026-12-15; SQL 33) ----------

/**
 * A panel examiner saves the score matrix of one sheet (Sò, 2026-12-16): one row per candidate, one 1-10 number per sheet
 * item, plus a comment. Fully blank rows are skipped; rows with some items missing are not saved and are named back.
 * Editable until the results are approved.
 */
export async function saveScores(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo"), id = str(f, "event"), sheetKey = str(f, "sheet") as SheetKey;
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  const got = await oneEvent(d, id);
  if (!got || kindOf(d, got.e) !== "exam") return { error: "Exam not found." };
  if (!isExaminer(d, got.e)) return { error: "Only examiners on this exam's panel score candidates." };
  if (got.e.resultsStatus === "approved") return { error: "The results are approved; scores are closed." };
  if (!got.e.startsOn || got.e.startsOn > clubToday()) return { error: "Scoring opens on the exam day." };
  const sheet = rulesOf(d).grading.sheets[sheetKey];
  if (!sheet) return { error: "Unknown grading sheet." };
  const me = d.me!.memberId!;
  const nameOf = (mid: string) => d.members.find((m) => m.id === mid)?.name ?? "a candidate";
  const rows: { dojo_id: string; event_id: string; candidate: string; examiner: string; scores: Record<string, number>; comment: string | null; updated_at: string }[] = [];
  const partial: string[] = [], bad: string[] = [];
  const now = new Date().toISOString();
  for (const candidate of str(f, "candidates").split(",").filter(Boolean)) {
    if (candidate === me) continue;
    const reg = got.data.rsvps.find((r) => r.memberId === candidate && r.status === "going");
    if (!reg || sheetFor(reg.examTarget) !== sheetKey) continue;
    const raw: Record<string, unknown> = {};
    for (const c of sheet) raw[c.key] = str(f, `s_${candidate}_${c.key}`);
    const comment = str(f, `c_${candidate}`).slice(0, 1000) || null;
    const filled = sheet.filter((c) => String(raw[c.key] ?? "").trim() !== "").length;
    if (!filled) continue;
    if (filled < sheet.length) { partial.push(nameOf(candidate)); continue; }
    const clean = cleanScores(sheet, raw);
    if ("error" in clean) { bad.push(`${nameOf(candidate)} (${clean.error})`); continue; }
    rows.push({ dojo_id: d.dojo.id, event_id: id, candidate, examiner: me, scores: clean.scores, comment, updated_at: now });
  }
  if (rows.length) {
    const { error } = await supabaseService().from("event_scores").upsert(rows, { onConflict: "event_id,candidate,examiner" });
    if (error) return { error: error.message.includes("event_scores") ? "Grading isn't set up yet (SQL 33 not run)." : error.message };
    revalidatePath(`/d/${dojo}/admin/grading`, "layout");
  }
  const notes = [
    partial.length ? `Not saved, fill every item: ${partial.join(", ")}.` : "",
    bad.length ? `Not saved: ${bad.join("; ")}` : "",
  ].filter(Boolean).join(" ");
  if (!rows.length) return { error: notes || "Nothing to save yet. Type a score in every item of a row." };
  return notes ? { error: `Saved ${rows.length} row${rows.length === 1 ? "" : "s"}. ${notes}` } : { ok: `Saved ${rows.length} row${rows.length === 1 ? "" : "s"}.` };
}

/** Grading sheet items and score → result bands. Head of BoT, owner and admins. */
export async function saveGrading(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const ctx = await live(dojo);
  if ("error" in ctx) return ctx;
  const { d } = ctx;
  if (!isExamApprover(d)) return { error: "The Head of BoT, the owner and admins edit grading sheets." };
  const cur = rulesOf(d).grading;
  const sheets = {} as Record<SheetKey, GradingRules["sheets"][SheetKey]>;
  for (const k of ["kyu", "2kyu"] as SheetKey[]) {
    const got = parseSheet(str(f, `sheet_${k}`), cur.sheets[k]);
    if (typeof got === "string") return { error: `${k === "kyu" ? "Bogu & kyu" : "2 kyu"} sheet: ${got}` };
    sheets[k] = got;
  }
  const score = (k: string) => { const v = Number(str(f, k)); return Number.isFinite(v) && v >= 1 && v <= 10 ? Math.round(v * 10) / 10 : null; };
  const boguFrom = score("bogu_from"), pass2 = score("pass_2kyu");
  if (boguFrom === null || pass2 === null) return { error: "Thresholds are averages from 1 to 10." };
  const kyuBands: GradingRules["kyuBands"] = [];
  for (const g of KYU_AWARDS) {
    if (!str(f, `band_${g}`)) continue;
    const v = score(`band_${g}`);
    if (v === null) return { error: `${examTargetLabel(g)}: use an average from 1 to 10, or leave it blank.` };
    kyuBands.push({ grade: g, min: v });
  }
  kyuBands.sort((a, b) => b.min - a.min);
  // Better kyu must need a higher average.
  for (let i = 1; i < kyuBands.length; i++) if (GRADES.indexOf(kyuBands[i].grade) > GRADES.indexOf(kyuBands[i - 1].grade)) return { error: "A higher kyu needs a higher average." };
  const examinerFrom = GRADES.includes(str(f, "examiner_from")) ? str(f, "examiner_from") : cur.examinerFrom;
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const ev = (raw.events as Record<string, unknown>) ?? {};
  const grading: GradingRules = { sheets, examinerFrom, boguFrom, kyuBands, passFrom: { ...cur.passFrom, "2kyu": pass2 } };
  const { error } = await svc.from("dojos").update({ rules: { ...raw, events: { ...ev, grading } } }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Grading sheets saved." };
}
