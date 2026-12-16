"use client";
import { useActionState, useState } from "react";
import { TermsDoc } from "@/components/TermsDoc";
import { saveTerms } from "./actions";

type Meta = { title: string; titleVi: string; version: string; status: string; effective: string };

export function TermsEditor({ dojo, appMd, charterMd, meta, custom }: { dojo: string; appMd: string; charterMd: string; meta: Meta; custom: boolean }) {
  const [state, action, pending] = useActionState(saveTerms, {} as { error?: string; ok?: string });
  const [app, setApp] = useState(appMd);
  const [charter, setCharter] = useState(charterMd);
  const [tab, setTab] = useState<"app" | "charter">("app");
  const field = (name: keyof Meta, label: string) => (
    <label className="text-sm">{label}<input className="input mt-1" name={name} defaultValue={meta[name]} /></label>
  );
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="dojo" value={dojo} />
      <details className="card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">How to format the text</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
          <li>Leave a blank line between blocks.</li>
          <li><code>## Article I – Title</code> starts an Article (it gets a jump button). <code>### 1. Section</code> and <code>#### a. Sub-section</code> are smaller headings.</li>
          <li><code>- item</code> is a bullet; <code>{"  - item"}</code> (two spaces first) is a bullet inside the one above.</li>
          <li>Anything else is a normal paragraph.</li>
        </ul>
      </details>

      <div className="flex gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "app"} className={`btn ${tab === "app" ? "btn-primary" : ""}`} onClick={() => setTab("app")}>Part 1 · App terms</button>
        <button type="button" role="tab" aria-selected={tab === "charter"} className={`btn ${tab === "charter" ? "btn-primary" : ""}`} onClick={() => setTab("charter")}>Part 2 · Club Charter</button>
      </div>

      {/* Both stay in the form so one Save keeps both parts. */}
      <div className={tab === "charter" ? "grid gap-3 sm:grid-cols-2" : "hidden"}>
        {field("title", "Charter title")}
        {field("titleVi", "Vietnamese title")}
        {field("version", "Version")}
        {field("status", "Status")}
        <div className="sm:col-span-2">{field("effective", "Effective from")}</div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <textarea name="appMd" value={app} onChange={(e) => setApp(e.target.value)} className={`input min-h-[60vh] font-mono text-xs ${tab === "app" ? "" : "hidden"}`} aria-label="App terms text" />
          <textarea name="charterMd" value={charter} onChange={(e) => setCharter(e.target.value)} className={`input min-h-[60vh] font-mono text-xs ${tab === "charter" ? "" : "hidden"}`} aria-label="Charter text" />
        </div>
        <div className="card max-h-[60vh] space-y-3 overflow-y-auto p-4" aria-label="Preview">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Preview</p>
          <TermsDoc md={tab === "app" ? app : charter} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : "Save"}</button>
        {custom && <button className="btn" name="reset" value="1" disabled={pending} formNoValidate>Reset to built-in text</button>}
        {state.error && <p className="text-sm text-shu">{state.error}</p>}
        {state.ok && <p className="text-sm text-ok">{state.ok}</p>}
      </div>
    </form>
  );
}
