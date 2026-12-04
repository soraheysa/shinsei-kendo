import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A sign-in account is "orphaned" when its email has an account but that
 * account is linked to no member in any dojo and has no open registration
 * (for example an application that was rejected, or a sign-up that never
 * made it into the member list). Such an email is released: it can be
 * registered again or given a login by the club.
 *
 * Returns the orphaned account's id, or null if the email has no account
 * or the account is still in use.
 */
export async function orphanedLoginId(svc: SupabaseClient, email: string): Promise<string | null> {
  const e = email.trim().toLowerCase();
  if (!e) return null;
  const pattern = e.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: profs } = await svc.from("profiles").select("id").ilike("email", pattern).limit(2);
  if (!profs || profs.length !== 1) return null;
  const id = String(profs[0].id);
  const [{ count: linked }, { count: open }] = await Promise.all([
    svc.from("members").select("id", { count: "exact", head: true }).eq("profile_id", id),
    svc.from("registrations").select("id", { count: "exact", head: true }).eq("profile_id", id).in("status", ["pending_payment", "payment_submitted"]),
  ]);
  return (linked ?? 1) === 0 && (open ?? 1) === 0 ? id : null;
}

export const isAlreadyRegistered = (msg: string) => /already|registered|exists/i.test(msg);
