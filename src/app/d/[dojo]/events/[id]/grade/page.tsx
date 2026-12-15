import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { examTargetLabel } from "@/lib/engine/events";
import { SHEET_LABEL, sheetFor, suggest, tally, type Suggestion } from "@/lib/engine/grading";
import { clubToday } from "@/lib/engine/semester";
import { canOpenSheet, isExaminer, kindOf, loadEvents, loadScores } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { ScoreForm } from "../../forms";
import { dateRange } from "../../util";

const said = (s: Suggestion | null) => (!s ? "—" : s.kind === "kyu" ? `${s.bogu ? "Bogu ✓" : "No bogu"} · ${s.grade ? examTargetLabel(s.grade) : "no kyu"}` : s.pass ? "Pass" : "Fail");

/**
 * Exam grading sheet (Sò, 2026-12-15; SQL 33). Panel examiners (verified 3 dan+, picked by BoT on the exam) score each
 * candidate 1-10 per item plus a comment; they see the other examiners' scores for a candidate once they have submitted
 * their own. BoT and above see everything. The average suggests a result that BoT confirms on the event page.
 */
export default async function GradePage({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d, { id });
  const e = data.events[0];
  if (!data.ready) return <Notice>Sign in on the live site to grade.</Notice>;
  if (!e || kindOf(d, e) !== "exam") notFound();
  const back = <Link className="text-sm underline text-ink-soft" href={`/d/${dojo}/events/${e.id}`}>← {e.title}</Link>;
  if (!canOpenSheet(d, e)) return <div className="space-y-3">{back}<Notice tone="warn">Only examiners on this exam&apos;s panel and the Board of Training open the grading sheet.</Notice></div>;

  const r = data.rules.grading;
  const myId = d.me?.memberId ?? null;
  const examiner = isExaminer(d, e);
  const name = (mid: string) => d.members.find((m) => m.id === mid)?.name ?? "—";
  const scores = await loadScores(d, e.id);
  const order = ["kyu", "bogu", "9kyu", "8kyu", "7kyu", "6kyu", "5kyu", "4kyu", "3kyu", "2kyu"];
  const candidates = data.rsvps.filter((x) => x.status === "going" && sheetFor(x.examTarget))
    .sort((a, b) => order.indexOf(a.examTarget!) - order.indexOf(b.examTarget!) || name(a.memberId).localeCompare(name(b.memberId)));
  const open = !!e.startsOn && e.startsOn <= clubToday();
  const locked = e.resultsStatus === "approved" || !open;
  const panel = e.details.examinerIds ?? [];

  return (
    <div className="space-y-4">
      <div>
        {back}
        <h1 className="h-display text-4xl font-semibold">Grading sheet</h1>
        <p className="text-sm">{dateRange(e)} · Panel: {panel.length ? panel.map(name).join(", ") : "no examiners picked yet (edit the event)"}</p>
        <p className="max-w-3xl text-sm text-ink-soft">
          Score every item from 1 to 10 and add a comment if you like. You see the other examiners&apos; scores for a candidate after you submit yours.
          The average suggests a result; the Board of Training picks the final result on the event page, then the Head of BoT approves it.
          Candidates see their averages and comments once the results are approved.
        </p>
      </div>
      {e.resultsStatus === "approved" && <Notice>Results are approved; the sheet is closed.</Notice>}
      {!open && <Notice>Scoring opens on the exam day.</Notice>}
      {!examiner && <Notice>You&apos;re viewing as the Board of Training. Only panel examiners score.</Notice>}
      {!candidates.length && <Notice>No one has registered for a test with a grading sheet.</Notice>}

      {candidates.map((c) => {
        const sk = sheetFor(c.examTarget)!;
        const sheet = r.sheets[sk];
        const all = scores[c.memberId] ?? [];
        const mine = all.find((x) => x.examiner === myId);
        const seeAll = !examiner || !!mine;
        const t = tally(sheet, all);
        return (
          <section key={c.memberId} className="card space-y-3 p-4" id={`c-${c.memberId}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="h-display text-xl font-semibold">{name(c.memberId)}</div>
              <div className="text-xs text-ink-soft">{examTargetLabel(c.examTarget!)} · {SHEET_LABEL[sk]} sheet · {all.length}/{panel.length || "?"} examiners in</div>
            </div>
            {examiner && c.memberId !== myId && <ScoreForm dojo={dojo} eventId={e.id} candidate={c.memberId} sheet={sheet} mine={mine} locked={locked} />}
            {seeAll && all.length > 0 && (
              <div className="overflow-x-auto" data-no-pull>
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-ink-soft">
                    <tr><th className="py-1">Item</th>{all.map((x) => <th key={x.examiner} className="px-1 text-right">{name(x.examiner).split(" ")[0]}</th>)}<th className="px-1 text-right">Avg</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sheet.map((it) => (
                      <tr key={it.key}><td className="py-1">{it.group ? `${it.group}: ` : ""}{it.label}</td>
                        {all.map((x) => <td key={x.examiner} className="px-1 text-right">{x.scores[it.key] ?? "—"}</td>)}
                        <td className="px-1 text-right font-semibold">{t.byItem[it.key] ?? "—"}</td></tr>
                    ))}
                    <tr><td className="py-1 font-semibold">Overall</td>{all.map((x) => <td key={x.examiner} />)}<td className="px-1 text-right font-semibold">{t.average ?? "—"}</td></tr>
                  </tbody>
                </table>
                <p className="mt-1 text-sm">Suggested: <b>{said(suggest(r, c.examTarget!, t.average))}</b></p>
                {all.filter((x) => x.comment).map((x) => <p key={x.examiner} className="mt-1 whitespace-pre-line rounded-md bg-washi p-2 text-sm"><b>{name(x.examiner)}:</b> {x.comment}</p>)}
              </div>
            )}
            {examiner && !mine && all.length > 0 && <p className="text-xs text-ink-soft">{all.length} other examiner{all.length === 1 ? " has" : "s have"} scored. Submit yours to see them.</p>}
          </section>
        );
      })}
    </div>
  );
}
