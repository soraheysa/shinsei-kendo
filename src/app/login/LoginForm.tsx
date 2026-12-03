"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { signUpWithPassword } from "./actions";

type Mode = "password" | "link" | "forgot";

export function LoginForm({ next, initialError, joining, google }: { next: string; initialError?: string; joining?: boolean; google?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(initialError ?? null);
  const [busy, setBusy] = useState(false);
  // Email links land on /auth/confirm (token_hash, works on any device); Google returns to /auth/callback.
  const emailRedirect = (to = next) => `${window.location.origin}/auth/confirm?next=${encodeURIComponent(to)}`;
  const oauthRedirect = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return; // one request per click: a second email would invalidate the first link
    setBusy(true); setErr(null);
    try { await fn(); } finally { setBusy(false); }
  };

  const withPassword = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (joining) {
      const r = await signUpWithPassword(email, password);
      if (r.error) { setErr(r.error); return; }
    } else {
      const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
      if (error) { setErr(error.message === "Invalid login credentials" ? "Wrong email or password. If you've only signed in with email links so far, you don't have a password yet: use “Forgot password?” or an email link." : error.message); return; }
    }
    router.replace(next); router.refresh();
  }); };

  const magic = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: emailRedirect() } });
    if (error) setErr(error.message); else setSent(joining ? "the link to create your account" : "a sign-in link");
  }); };

  const forgot = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), { redirectTo: emailRedirect("/account/password") });
    if (error) setErr(error.message); else setSent("a link to set a new password");
  }); };

  const googleSignIn = () => run(async () => {
    const { error } = await supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo: oauthRedirect() } });
    if (error) setErr(error.message);
  });

  if (sent) return (
    <div className="mt-6 space-y-2">
      <p>Check <b>{email}</b> for {sent}. It can take a minute; check spam too.</p>
      <button className="text-sm underline" onClick={() => { setSent(null); setMode("password"); }}>Back</button>
    </div>
  );

  const emailInput = <input className="input" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />;
  return (
    <div className="mt-6 space-y-4">
      {google && (
        <>
          <button onClick={googleSignIn} className="btn w-full justify-center" disabled={busy}>Continue with Google</button>
          <div className="text-center text-xs uppercase tracking-wider text-ink-soft">or</div>
        </>
      )}
      {mode === "forgot" ? (
        <form onSubmit={forgot} className="space-y-3">
          <p className="text-sm text-ink-soft">We&apos;ll email you a link to set a new password. This also works if you&apos;ve never had a password.</p>
          {emailInput}
          <button className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : "Email me a reset link"}</button>
          <button type="button" className="text-sm underline" onClick={() => setMode("password")}>Back to sign in</button>
        </form>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1 text-sm" role="tablist">
            {(["password", "link"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setErr(null); }}
                className={`rounded-lg px-3 py-1.5 ${mode === m ? "bg-ink text-paper" : "text-ink-soft"}`}>{m === "password" ? "Email & password" : "Email link"}</button>
            ))}
          </div>
          {mode === "password" ? (
            <form onSubmit={withPassword} className="space-y-3">
              {emailInput}
              <input className="input" type="password" required minLength={joining ? 8 : undefined} autoComplete={joining ? "new-password" : "current-password"}
                placeholder={joining ? "Choose a password (8+ characters)" : "Password"} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? "Please wait…" : joining ? "Create my account" : "Sign in"}</button>
              {!joining && <button type="button" className="text-sm underline" onClick={() => { setMode("forgot"); setErr(null); }}>Forgot password?</button>}
            </form>
          ) : (
            <form onSubmit={magic} className="space-y-3">
              {emailInput}
              <button className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : joining ? "Email me a link to create my account" : "Email me a sign-in link"}</button>
            </form>
          )}
        </>
      )}
      {err && <p className="text-sm text-shu">{err}</p>}
      <p className="text-xs text-ink-soft">{joining ? "RMIT students and staff: your RMIT email gets you confirmed faster." : "Use the email you registered with, or the one your dojo admin added for you."}</p>
    </div>
  );
}
