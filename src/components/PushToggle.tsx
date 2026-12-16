"use client";
import { useEffect, useState } from "react";
import { removePushSubscription, savePushSubscription } from "@/app/d/[dojo]/inbox/pushActions";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function toBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** "Turn on phone notifications" for this device. On iPhone it only works in the installed (Home Screen) app. */
export function PushToggle({ dojo }: { dojo: string }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!KEY || !("serviceWorker" in navigator)) return setState("unsupported");
      if (!("PushManager" in window) || !("Notification" in window)) return setState(ios && !installed ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true); setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(KEY!) });
      const r = await savePushSubscription(dojo, sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }, navigator.userAgent);
      if (r.error) { await sub.unsubscribe(); setMsg(r.error); setState("off"); } else { setMsg(r.ok ?? null); setState("on"); }
    } catch {
      setMsg("This browser couldn't turn notifications on.");
    } finally { setBusy(false); }
  }

  async function turnOff() {
    setBusy(true); setMsg(null);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) { await removePushSubscription(dojo, sub.endpoint); await sub.unsubscribe(); }
      setState("off"); setMsg("Notifications are off for this device.");
    } finally { setBusy(false); }
  }

  if (state === "loading" || state === "unsupported") return null;
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <div className="font-semibold">Phone notifications</div>
        <p className="text-sm text-ink-soft">
          {state === "on" ? "On for this device. New Inbox notes also pop up on your phone."
            : state === "denied" ? "Blocked in your browser settings. Allow notifications for this site there, then come back."
              : state === "ios-install" ? "On iPhone, add the app to your Home Screen first (Share → Add to Home Screen), then turn notifications on from there."
                : "Get challenges, bet results, approvals and reminders as phone notifications."}
        </p>
        {msg && <p className="mt-1 text-sm font-medium">{msg}</p>}
      </div>
      {state === "off" && <button className="btn btn-primary" onClick={turnOn} disabled={busy}>{busy ? "Turning on…" : "Turn on"}</button>}
      {state === "on" && <button className="btn" onClick={turnOff} disabled={busy}>{busy ? "Turning off…" : "Turn off"}</button>}
    </div>
  );
}
