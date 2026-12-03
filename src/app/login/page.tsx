import { supabaseConfigured } from "@/lib/supabase/server";
import { LoginForm } from "./LoginForm";
import { safeNext } from "@/lib/safeNext";
import Link from "next/link";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; mode?: string }> }) {
  const { next, error, mode } = await searchParams;
  const joining = mode === "join";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <Link href="/" className="text-sm text-ink-soft">← Shinsei Challengers</Link>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-mark.svg" alt="RMIT Shinsei Kendo Club" className="mt-8 h-16 w-auto self-start" />
      <h1 className="h-display mt-4 text-4xl font-semibold">{joining ? "Join Shinsei Challengers" : "Sign in"}</h1>
      {joining && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-soft">
          <li>Enter your email (RMIT students and staff: use your RMIT email) or continue with Google. That creates your account; there is no password.</li>
          <li>Open the link we email you. You land on the short registration form.</li>
          <li>The EMB team confirms you, and you&apos;re in.</li>
        </ol>
      )}
      {supabaseConfigured() ? (
        <>
          <LoginForm next={safeNext(next)} initialError={error} joining={joining} />
          <p className="mt-4 text-sm text-ink-soft">
            {joining ? <>Already a member? <Link className="underline" href={`/login?next=${encodeURIComponent(safeNext(next).replace(/\/join$/, ""))}`}>Sign in</Link></>
              : <>New here? <Link className="underline" href="/login?mode=join&next=/d/shinsei/join">Join Shinsei Challengers</Link>. Signing in with a new email creates your account.</>}
          </p>
        </>
      ) : (
        <p className="mt-4 text-ink-soft">Sign-in is not connected yet. The site is running in preview mode with the club&apos;s sheet data.</p>
      )}
    </main>
  );
}
