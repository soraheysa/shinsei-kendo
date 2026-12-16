"use client";
import { useState } from "react";

/** Share the recap card image (phone share sheet), or download it where sharing files isn't supported. */
export function ShareRecap({ dojo, semesterId }: { dojo: string; semesterId: string }) {
  const [busy, setBusy] = useState(false);
  const url = `/d/${dojo}/me/recap/card?s=${encodeURIComponent(semesterId)}`;
  async function share() {
    setBusy(true);
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], "shinsei-recap.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "My Shinsei Challengers recap" });
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); URL.revokeObjectURL(a.href); }
    } catch { /* share sheet closed */ } finally { setBusy(false); }
  }
  return (
    <div className="flex gap-2">
      <a href={url} target="_blank" rel="noreferrer" className="btn">View card</a>
      <button type="button" className="btn btn-primary" onClick={share} disabled={busy}>{busy ? "Preparing…" : "Share"}</button>
    </div>
  );
}
