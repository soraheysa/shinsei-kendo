import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safeNext";
import { signedInByEmailLink } from "@/lib/authMethod";

/** OAuth (Google) return. Email-link sign-in is off (Sò, 2026-12-04), so a magic-link session is refused here too. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(next)}`, url.origin));
  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) return fail(providerError);
  if (!code) return fail("The sign-in link is missing its code. Please request a new link.");
  const sb = await supabaseServer();
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) return fail("That sign-in link could not be used here (it may have been opened in a different browser, or already used). Please request a new link.");
  const { data } = await sb.auth.getSession();
  if (signedInByEmailLink(data.session?.access_token)) {
    await sb.auth.signOut();
    return fail("Email-link sign-in is turned off. Sign in with your email and password, or use “Forgot password?”.");
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
