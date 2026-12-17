import { fmtNum, type DojoData } from "@/lib/data";
import { SkinPreview } from "@/components/SkinPreview";
import { fmtBytes, skinSpec } from "@/lib/engine/skins";
import type { Submission } from "@/lib/creativeData";
import { withdrawSubmission } from "./actions";

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting for review", tone: "text-[#A16207]" },
  approved: { label: "Approved", tone: "text-ok" },
  rejected: { label: "Sent back", tone: "text-shu" },
  withdrawn: { label: "Withdrawn", tone: "text-ink-soft" },
};
const vn = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");

/**
 * A member's own Creative entries with their confirmation details (Sò, 2026-12-17): what was sent and when,
 * the file check, review status, who reviewed it and when, their note, the reward paid, and market status.
 * Used on the quest board's Creative cards and in the Creative studio.
 */
export function MyEntries({ d, dojo, subs, showQuest, single }: { d: DojoData; dojo: string; subs: Submission[]; showQuest?: boolean; single?: boolean }) {
  const cur = d.dojo.currency;
  const reviewer = (pid: string | null | undefined) => (pid ? d.members.find((m) => m.profileId === pid)?.name ?? "Owner / admin" : null);
  const me = d.members.find((m) => m.id === d.me?.memberId);
  return (
    <div className={`grid gap-3 ${single ? "" : "sm:grid-cols-2"}`}>
      {subs.map((s) => {
        const st = s.shop_item_id ? { label: "Approved · in the market", tone: "text-ok" } : STATUS[s.status] ?? { label: s.status, tone: "" };
        const t = d.tasks.find((x) => x.id === s.task_id);
        const fi = s.file_info;
        return (
          <div key={s.id} className="card space-y-2 p-3 text-sm">
            <div className="flex gap-3">
              <div className="w-24 shrink-0"><SkinPreview type={s.skin_type} url={s.url} meta={s.meta} name={me?.name} /></div>
              <div className="min-w-0 space-y-0.5">
                <b className="block truncate">{s.name}</b>
                <span className="block text-xs text-ink-soft">{skinSpec(s.skin_type)?.label}{showQuest && t ? ` · ${t.title}` : ""}</span>
                <span className={`block text-xs font-semibold ${st.tone}`}>{st.label}</span>
              </div>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              <dt className="text-ink-soft">Sent</dt><dd className="num">{vn(s.created_at)}</dd>
              {fi?.format && <><dt className="text-ink-soft">File</dt><dd>{fi.format.toUpperCase()}{fi.width ? `, ${fi.width} × ${fi.height} px` : ""}{fi.bytes ? `, ${fmtBytes(fi.bytes)}` : ""} ✓</dd></>}
              {s.reviewed_at && <><dt className="text-ink-soft">Reviewed</dt><dd><span className="num">{vn(s.reviewed_at)}</span>{reviewer(s.reviewed_by) ? ` by ${reviewer(s.reviewed_by)}` : ""}</dd></>}
              {s.status === "approved" && t && <><dt className="text-ink-soft">Reward</dt><dd className="num font-semibold text-ok">+{fmtNum(t.reward)} {cur} paid</dd></>}
              {s.review_note && <><dt className="text-ink-soft">Note</dt><dd>“{s.review_note}”</dd></>}
            </dl>
            {s.status === "pending" && (
              <form action={withdrawSubmission}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={s.id} /><button className="text-xs underline">Withdraw</button></form>
            )}
          </div>
        );
      })}
    </div>
  );
}
