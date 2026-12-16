import webpush from "web-push";
import { after } from "next/server";
import { supabaseService } from "./supabase/server";

/**
 * Phone push notifications (Sò 2026-12-16, SQL 34). Every Inbox note goes through `notify()`, which
 * saves it and also pushes it to each device the member turned notifications on for.
 * Needs NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on Vercel; without them it only saves the note.
 */
export type NoteRow = { dojo_id: string; profile_id: string | null | undefined; title: string; body?: string | null; link?: string | null };

type Svc = ReturnType<typeof supabaseService>;

let configured: boolean | null = null;
function ready(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  configured = Boolean(pub && priv);
  if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://shinsei-challengers.vercel.app", pub!, priv!);
  return configured;
}

/** Save Inbox notes (as before) and push them to members' phones. Push failures never block the note. */
export async function notify(svc: Svc, rows: NoteRow | NoteRow[]) {
  const list = (Array.isArray(rows) ? rows : [rows]).filter((r) => r.profile_id);
  if (!list.length) return { error: null };
  const res = await svc.from("notifications").insert(list);
  if (!res.error && ready()) {
    // Send after the response so the member's tap isn't slowed down by the push services.
    const send = () => pushNotes(svc, list).catch(() => undefined);
    try { after(send); } catch { await send(); }
  }
  return res;
}

async function pushNotes(svc: Svc, list: NoteRow[]) {
  if (!ready()) return;
  const ids = [...new Set(list.map((r) => r.profile_id as string))];
  const { data: subs, error } = await svc.from("push_subscriptions").select("id, profile_id, endpoint, p256dh, auth").in("profile_id", ids);
  if (error || !subs?.length) return; // table missing (SQL 34 not run) or nobody subscribed
  const gone: string[] = [], ok: string[] = [];
  await Promise.all(list.flatMap((note) => subs.filter((s) => s.profile_id === note.profile_id).map(async (s) => {
    const payload = JSON.stringify({ title: note.title, body: note.body ?? "", url: note.link || "/d/shinsei/inbox" });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: "normal" });
      ok.push(s.id);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.id); // the phone unsubscribed or the app was removed
    }
  })));
  if (gone.length) await svc.from("push_subscriptions").delete().in("id", gone);
  if (ok.length) await svc.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).in("id", [...new Set(ok)]);
}
