"use server";
/** Save or remove this device's push subscription (Sò 2026-12-16, SQL 34). */
import { loadDojo } from "@/lib/data";
import { supabaseService } from "@/lib/supabase/server";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
const okEndpoint = (u: string) => { try { return new URL(u).protocol === "https:" && u.length < 1000; } catch { return false; } };

export async function savePushSubscription(dojo: string, sub: Sub, userAgent: string): Promise<{ error?: string; ok?: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a club member first." };
  if (!sub?.endpoint || !okEndpoint(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return { error: "This browser gave an invalid subscription." };
  const { error } = await supabaseService().from("push_subscriptions").upsert({
    dojo_id: d.dojo.id, member_id: d.me.memberId, profile_id: d.me.profileId,
    endpoint: sub.endpoint, p256dh: sub.keys.p256dh.slice(0, 200), auth: sub.keys.auth.slice(0, 100), user_agent: userAgent.slice(0, 300),
  }, { onConflict: "endpoint" });
  if (error) return { error: error.code === "42P01" ? "Push notifications need SQL 34 to be run first." : error.message };
  return { ok: "Notifications are on for this device." };
}

export async function removePushSubscription(dojo: string, endpoint: string): Promise<{ error?: string; ok?: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  await supabaseService().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("profile_id", d.me.profileId);
  return { ok: "Notifications are off for this device." };
}
