"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function LoginForm({ next, initialError, joining }: { next: string; initialError?: string; joining?: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(initialError ?? null);
  const [busy, setBusy] = useState(false);
  // Email links land on /auth/confirm (token_hash, works on any device); Google returns to /auth/callback.
  const emailRedirect = () => `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`;
  const oauthRedirect = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const magic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return; // one request per click: a second one would invalidate the first link
    setBusy(true);
    setErr(null);
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: emailRedirect() } });
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  };
  const google = async () => {
    await supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo: oauthRedirect() } });
  };

  if (sent) return (
    <div className="mt-6 space-y-2">
      <p>Check <b>{email}</b> for {joining ? "the link to create your account" : "a sign-in link"}. It can take a minute; check spam too.</p>
      <button className="text-sm underline" onClick={() => setSent(false)}>Use a different email</button>
    </div>
  );
  return (
    <div className="mt-6 space-y-4">
      <button onClick={google} className="btn w-full justify-center">Continue with Google</button>
      <div className="text-center text-xs uppercase tracking-wider text-ink-soft">or</div>
      <form onSubmit={magic} className="space-y-3">
        <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : joining ? "Email me a link to create my account" : "Email me a sign-in link"}</button>
      </form>
      {err && <p className="text-sm text-shu">{err}</p>}
      <p className="text-xs text-ink-soft">{joining ? "RMIT students and staff: your RMIT email gets you confirmed faster." : "Use the email you registered with, or the one your dojo admin added for you."}</p>
    </div>
  );
}
