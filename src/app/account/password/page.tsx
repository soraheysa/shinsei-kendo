import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PasswordForm } from "./PasswordForm";

export default async function SetPassword({ searchParams }: { searchParams: Promise<{ forced?: string }> }) {
  const forced = (await searchParams).forced === "1";
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) redirect("/login?next=/account/password");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <Link href="/d/shinsei" className="text-sm text-ink-soft">← Shinsei Challengers</Link>
      <h1 className="h-display mt-6 text-4xl font-semibold">{forced || data.user.user_metadata?.must_change_password ? "Choose your own password" : "Set your password"}</h1>
      {data.user.user_metadata?.must_change_password && <p className="mt-2 rounded-lg bg-washi p-2 text-sm">Your account was set up with a temporary default password. Please choose your own before continuing.</p>}
      <p className="mt-2 text-sm text-ink-soft">For <b>{data.user.email}</b>. After this you can sign in with your email and password, no email link needed.</p>
      <PasswordForm mustChange={Boolean(data.user.user_metadata?.must_change_password)} />
    </main>
  );
}
