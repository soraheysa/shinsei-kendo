/**
 * Which sign-in methods Supabase Auth has switched on (public settings
 * endpoint). Cached for 5 minutes, so turning Google on in Supabase makes the
 * button appear without a redeploy.
 */
export async function authProviders(): Promise<{ google: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { google: false };
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 300 } });
    if (!res.ok) return { google: false };
    const s = (await res.json()) as { external?: Record<string, boolean> };
    return { google: Boolean(s.external?.google) };
  } catch {
    return { google: false };
  }
}
