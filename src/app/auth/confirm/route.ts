import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";
import { signedInByEmailLink } from "@/lib/authMethod";

/**
 * Email links (password reset, invites) that work on any device or browser: the email template
 * links here with a token_hash, which is verified on the server. Email-link sign-in itself is off
 * (Sò, 2026-12-04): magic-link tokens are refused, and so is any session that came from one.
 */
const OFF = "Email-link sign-in is turned off. Sign in with your email and password, or use “Forgot password?”.";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = (url.searchParams.get("type") ?? "email") as EmailOtpType;
  const next = safeNext(url.searchParams.get("next"));
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(next)}`, url.origin));
  const sb = await supabaseServer();
  if (tokenHash && (type === "email" || type === "magiclink")) return fail(OFF);
  const refuseLink = async () => {
    const { data } = await sb.auth.getSession();
    if (!signedInByEmailLink(data.session?.access_token)) return null;
    await sb.auth.signOut();
    return fail(OFF);
  };
  if (!tokenHash) {
    // Default Supabase template (not yet switched to token_hash): PKCE code, same browser only.
    const code = url.searchParams.get("code");
    if (!code) return fail(url.searchParams.get("error_description") ?? "The sign-in link is incomplete. Please request a new link.");
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return fail("Please open the link in the same browser you requested it from, or request a new link.");
    const off = await refuseLink(); if (off) return off;
    return NextResponse.redirect(new URL(next, url.origin));
  }
  const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) return fail("That link has expired or was already used. Please request a new one.");
  const off = await refuseLink(); if (off) return off;
  return NextResponse.redirect(new URL(next, url.origin));
}
