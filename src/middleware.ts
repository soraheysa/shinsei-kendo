import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { signedInByEmailLink } from "@/lib/authMethod";

// Keeps the Supabase auth cookie fresh on every request.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return response;
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Several tabs or prefetches can refresh the same token at once; Supabase answers 409 "conflict"
  // to the losers. Retry briefly instead of crashing the request (8 such errors on 2026-12-15).
  let data: { user: User | null } = { user: null };
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await supabase.auth.getUser();
      if (r.error?.status === 409 && attempt < 2) throw r.error;
      data = r.data;
      break;
    } catch {
      if (attempt >= 2) return response;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  // Email-link sign-in is off (Sò, 2026-12-04): a session that came from a magic link is signed out.
  if (data.user) {
    const { data: s } = await supabase.auth.getSession();
    if (signedInByEmailLink(s.session?.access_token)) {
      await supabase.auth.signOut();
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?error=${encodeURIComponent("Email-link sign-in is turned off. Sign in with your email and password, or use “Forgot password?”.")}`;
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
      return redirect;
    }
  }
  // Accounts given a default password must choose their own before using the site.
  const path = request.nextUrl.pathname;
  if (data.user?.user_metadata?.must_change_password && !path.startsWith("/account/password") && !path.startsWith("/auth") && !path.startsWith("/login") && !path.startsWith("/api")) {
    const url = request.nextUrl.clone();
    url.pathname = "/account/password";
    url.search = "?forced=1";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|.*\\.(?:svg|png|jpg|webp)$).*)"] };
