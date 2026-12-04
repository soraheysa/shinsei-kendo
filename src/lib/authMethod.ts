/**
 * Email-link (magic link) sign-in is turned off (Sò, 2026-12-04): password (and Google) only.
 * Supabase can't switch magic links off on its own without also switching off email + password, so the
 * app refuses them: a session whose access token says it came from an email OTP/magic link is signed out.
 * Password reset links (method "recovery") still work.
 */
export function signedInByEmailLink(accessToken: string | undefined | null): boolean {
  if (!accessToken) return false;
  try {
    const payload = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { amr?: { method?: string }[] };
    return (payload.amr ?? []).some((a) => a.method === "otp" || a.method === "magiclink");
  } catch {
    return false;
  }
}
