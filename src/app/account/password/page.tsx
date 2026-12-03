import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PasswordForm } from "./PasswordForm";

export default async function SetPassword() {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) redirect("/login?next=/account/password");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
      <Link href="/d/shinsei" className="text-sm text-ink-soft">← Shinsei Challengers</Link>
      <h1 className="h-display mt-6 text-4xl font-semibold">Set your password</h1>
      <p className="mt-2 text-sm text-ink-soft">For <b>{data.user.email}</b>. After this you can sign in with your email and password, no email link needed.</p>
      <PasswordForm />
    </main>
  );
}
