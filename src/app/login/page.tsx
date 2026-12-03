import { supabaseConfigured } from "@/lib/supabase/server";
import { LoginForm } from "./LoginForm";
import { safeNext } from "@/lib/safeNext";
import Link from "next/link";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <Link href="/" className="text-sm text-ink-soft">← Shinsei Challengers</Link>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo-mark.svg" alt="RMIT Shinsei Kendo Club" className="mt-8 h-16 w-auto self-start" />
      <h1 className="h-display mt-4 text-4xl font-semibold">Sign in</h1>
      {supabaseConfigured() ? (
        <LoginForm next={safeNext(next)} initialError={error} />
      ) : (
        <p className="mt-4 text-ink-soft">Sign-in is not connected yet. The site is running in preview mode with the club&apos;s sheet data.</p>
      )}
    </main>
  );
}
