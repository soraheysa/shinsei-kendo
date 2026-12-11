import type { DojoData } from "@/lib/data";
import { canEditRemark, remarkKind } from "@/lib/engine/remarks";
import { loadRemarks, remarkViewer } from "@/lib/remarksData";
import { NewRemarkForm, RemarkTools, type LinkOption } from "./RemarkForms";

const dayLabel = (date: string) => new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const stamp = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });

type Item = { id: string; tag: string; tone: string; body: string; author: string; when: string; sortKey: string; hidden: boolean; edited: boolean; editable: boolean };

/**
 * Coach remarks (SQL 31): written by BoT and above, read by the member and BoT and above.
 * Each remark is general, or about one bout, or one special training session. Older remarks saved with
 * a radar assessment are listed here too. Part of the member assessment area on the profile.
 */
export async function Remarks({ d, memberId, dojo, preset }: { d: DojoData; memberId: string; dojo: string; preset?: string }) {
  const v = remarkViewer(d);
  const self = v.memberId === memberId;
  if (!v.botPlus && !self) return null;
  const data = await loadRemarks(d, memberId);
  const name = (id: string | null) => (id && d.members.find((m) => m.id === id)?.name) || "Coach";
  const bout = new Map(d.matches.map((m) => [m.id, m]));
  const session = new Map(data.sessions.map((s) => [s.id, s]));

  const items: Item[] = data.remarks.map((r) => {
    const kind = remarkKind(r);
    let tag = "General";
    if (kind === "bout") {
      const m = r.matchId ? bout.get(r.matchId) : undefined;
      tag = m ? `Bout vs ${name(m.red === memberId ? m.white : m.red)} · ${dayLabel(m.playedOn)}` : "Bout";
    } else if (kind === "training") {
      const s = r.sessionId ? session.get(r.sessionId) : undefined;
      tag = s ? `${s.title} · ${dayLabel(s.heldOn)}` : "Special training";
    }
    return {
      id: r.id, tag, tone: kind === "bout" ? "border-shu" : kind === "training" ? "border-gold" : "border-ai",
      body: r.body, author: name(r.authorId), when: stamp(r.createdAt), sortKey: r.createdAt,
      hidden: !r.visibleToMember, edited: !!r.updatedAt, editable: canEditRemark(r, v),
    };
  });
  // Remarks saved with a radar assessment before SQL 31 (read-only here).
  const coach = v.botPlus;
  for (const a of d.assessments) {
    if (a.memberId !== memberId || !a.remark || !(coach || a.visibleToMember)) continue;
    items.push({ id: `a-${a.id}`, tag: "With assessment", tone: "border-ink-soft", body: a.remark, author: name(a.coachId), when: dayLabel(a.assessedOn), sortKey: a.assessedOn, hidden: !a.visibleToMember, edited: false, editable: false });
  }
  items.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const bouts: LinkOption[] = d.matches.filter((m) => m.red === memberId || m.white === memberId).slice(-30).reverse()
    .map((m) => ({ value: `bout:${m.id}`, label: `${dayLabel(m.playedOn)} vs ${name(m.red === memberId ? m.white : m.red)}` }));
  const sessions: LinkOption[] = data.sessions.map((s) => ({ value: `training:${s.id}`, label: `${dayLabel(s.heldOn)} ${s.startsAt} ${s.title}${s.attended ? " (checked in)" : ""}` }));

  return (
    <section id="remarks" className="card scroll-mt-20 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="h-display text-xl font-semibold">Coach remarks</h2>
        <p className="text-xs text-ink-soft">From the Board of Training. Visible to {self ? "you" : "the member"} and BoT and above.</p>
      </div>
      {!data.ready && v.botPlus && <p className="mt-2 text-sm text-shu">Remarks need SQL 31 (coach_remarks) to be run in Supabase.</p>}
      {v.botPlus && data.ready && (
        <details className="mt-3 rounded-lg border border-line p-3" open={!!preset}>
          <summary className="cursor-pointer font-semibold">New remark</summary>
          <div className="mt-3"><NewRemarkForm dojo={dojo} memberId={memberId} bouts={bouts} sessions={sessions} preset={preset} /></div>
        </details>
      )}
      <div className="mt-3 space-y-3">
        {items.map((it) => (
          <blockquote key={it.id} className={`border-l-2 ${it.tone} pl-3 text-sm`}>
            <p className="text-xs font-semibold text-ink-soft">{it.tag}</p>
            <p className="mt-0.5 whitespace-pre-wrap">{it.body}</p>
            <footer className="mt-1 text-xs text-ink-soft">{it.author} · {it.when}{it.edited && " · edited"}{it.hidden && " · BoT only"}</footer>
            {it.editable && <RemarkTools dojo={dojo} id={it.id} body={it.body} hidden={it.hidden} />}
          </blockquote>
        ))}
        {!items.length && <p className="text-sm text-ink-soft">No remarks yet.</p>}
      </div>
    </section>
  );
}
