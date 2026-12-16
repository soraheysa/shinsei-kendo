"use client";
import { useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function PasswordForm({ mustChange }: { mustChange?: boolean }) {
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setMsg({ error: "Use at least 8 characters." });
    if (pw !== pw2) return setMsg({ error: "The two passwords don't match." });
    if (/^(\d)\1*$|^12345678$|^password$/i.test(pw)) return setMsg({ error: "Pick something less guessable than that." });
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: pw, data: { must_change_password: false } });
    // Fresh token, so pages that read the sign-in token see must_change_password = false at once.
    if (!error) await sb.auth.refreshSession();
    setBusy(false);
    setMsg(error ? { error: error.message } : { ok: "Password saved. Next time, sign in with your email and this password." });
    if (!error) { setPw(""); setPw2(""); }
  };
  return (
    <form onSubmit={save} className="mt-6 space-y-3">
      <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} />
      <input className="input" type="password" autoComplete="new-password" placeholder="Repeat it" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      <button className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save password"}</button>
      {msg.error && <p className="text-sm text-shu">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-ok">{msg.ok} {mustChange && "You can use the site now."} <Link className="underline" href="/d/shinsei">Go to the club</Link></p>}
    </form>
  );
}
