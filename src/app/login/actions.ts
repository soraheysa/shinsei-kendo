"use server";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";

/**
 * Create an account with email + password and sign in straight away.
 * No confirmation email is sent (Supabase's built-in mailer is rate limited);
 * membership itself is still confirmed by the EMB team after registration.
 */
export async function signUpWithPassword(email: string, password: string): Promise<{ error?: string }> {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use at least 8 characters for your password." };
  const { error } = await supabaseService().auth.admin.createUser({ email: e, password, email_confirm: true });
  if (error) {
    if (/already|registered|exists/i.test(error.message))
      return { error: "That email already has an account. Sign in instead, or use “Forgot password?” to set a new password." };
    return { error: error.message };
  }
  const { error: signInError } = await (await supabaseServer()).auth.signInWithPassword({ email: e, password });
  return signInError ? { error: signInError.message } : {};
}
