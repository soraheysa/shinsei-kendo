import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";

/**
 * Email link sign-in that works on any device or browser: the email template
 * links here with a token_hash, which is verified on the server.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = (url.searchParams.get("type") ?? "email") as EmailOtpType;
  const next = safeNext(url.searchParams.get("next"));
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(next)}`, url.origin));
  const sb = await supabaseServer();
  if (!tokenHash) {
    // Default Supabase template (not yet switched to token_hash): PKCE code, same browser only.
    const code = url.searchParams.get("code");
    if (!code) return fail(url.searchParams.get("error_description") ?? "The sign-in link is incomplete. Please request a new link.");
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return fail("Please open the sign-in link in the same browser you requested it from, or request a new link.");
    return NextResponse.redirect(new URL(next, url.origin));
  }
  const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) return fail("That sign-in link has expired or was already used. Please request a new one.");
  return NextResponse.redirect(new URL(next, url.origin));
}
