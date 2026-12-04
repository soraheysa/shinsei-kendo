"use server";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";
import { isAlreadyRegistered, orphanedLoginId } from "@/lib/orphanLogin";

/**
 * Create an account with email + password and sign in straight away.
 * No confirmation email is sent (Supabase's built-in mailer is rate limited);
 * membership itself is still confirmed by the EMB team after registration.
 */
export async function signUpWithPassword(email: string, password: string): Promise<{ error?: string }> {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use at least 8 characters for your password." };
  const svc = supabaseService();
  let { error } = await svc.auth.admin.createUser({ email: e, password, email_confirm: true });
  if (error && isAlreadyRegistered(error.message)) {
    // An email whose old account is linked to no member and has no open
    // registration (e.g. a rejected application) is released: start fresh.
    const orphan = await orphanedLoginId(svc, e);
    if (orphan && !(await svc.auth.admin.deleteUser(orphan)).error)
      ({ error } = await svc.auth.admin.createUser({ email: e, password, email_confirm: true }));
  }
  if (error) {
    if (isAlreadyRegistered(error.message))
      return { error: "That email already has an account. Sign in instead, or use “Forgot password?” to set a new password." };
    return { error: error.message };
  }
  const { error: signInError } = await (await supabaseServer()).auth.signInWithPassword({ email: e, password });
  return signInError ? { error: signInError.message } : {};
}
