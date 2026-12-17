import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { KYU_GROUP, examTargetLabel, kyuResultLabel } from "@/lib/engine/events";
import { SHEET_LABEL, sheetFor, suggest, tally, type SheetKey, type Suggestion } from "@/lib/engine/grading";
import { clubToday } from "@/lib/engine/semester";
import { canOpenSheet, canRecordResults, isExamApprover, isExaminer, kindOf, loadEvents, loadScores } from "@/lib/eventsData";
import { Notice } from "@/components/ui";
import { DecideForm, ResultsForm, ScoreMatrix } from "../../../events/forms";
import { dateRange } from "../../../events/util";

const said = (s: Suggestion | null) => (!s ? "—" : s.kind === "kyu" ? `${s.bogu ? "Bogu ✓" : "No bogu"} · ${s.grade ? examTargetLabel(s.grade) : "no kyu"}` : s.pass ? "Pass" : "Fail");

/**
 * Exam grading sheet (Sò, 2026-12-15; SQL 33). Panel examiners (verified 3 dan+, picked by BoT on the exam) score each
 * candidate 1-10 per item plus a comment; they see the other examiners' scores for a candidate once they have submitted
 * their own. BoT and above see everything. The average suggests a result that BoT confirms on the event page.
 * Layout (Sò, 2026-12-16): one matrix per sheet, criteria across the top, examinees down the side, numbers in the cells.
 */
export default async function GradePage({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const data = await loadEvents(d, { id });
  const e = data.events[0];
  if (!data.ready) return <Notice>Sign in on the live site to grade.</Notice>;
  if (!e || kindOf(d, e) !== "exam") notFound();
  const back = (
    <div className="flex flex-wrap gap-x-4 text-sm text-ink-soft">
      <Link className="underline" href={`/d/${dojo}/admin/grading`}>← Grading</Link>
      <Link className="underline" href={`/d/${dojo}/events/${e.id}`}>Exam event: {e.title} →</Link>
    </div>
  );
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
        <h1 className="h-display text-4xl font-semibold">Grading · {e.title}</h1>
        <p className="text-sm">{dateRange(e)} · Panel: {panel.length ? panel.map(name).join(", ") : "no examiners picked yet (edit the event)"}</p>
        <p className="max-w-3xl text-sm text-ink-soft">
          Type a score from 1 to 10 in each cell (criteria across, examinees down) and add a comment if you like. Save stores every complete row. You see the other examiners&apos; scores for a candidate after you submit yours.
          The average suggests a result; the Board of Training confirms the final kyu at the bottom of this page, then the Head of BoT approves it.
          Candidates see their averages and comments once the results are approved.
        </p>
      </div>
      {e.resultsStatus === "approved" && <Notice>Results are approved; the sheet is closed.</Notice>}
      {!open && <Notice>Scoring opens on the exam day.</Notice>}
      {!examiner && <Notice>You&apos;re viewing as the Board of Training. Only panel examiners score.</Notice>}
      {!candidates.length && <Notice>No one has registered for a test with a grading sheet.</Notice>}

      {(["kyu", "2kyu"] as SheetKey[]).map((sk) => {
        const group = candidates.filter((c) => sheetFor(c.examTarget) === sk);
        if (!group.length) return null;
        const sheet = r.sheets[sk];
        const rows = group.map((c) => {
          const all = scores[c.memberId] ?? [];
          const mine = all.find((x) => x.examiner === myId);
          return { c, all, mine, seeAll: !examiner || !!mine, t: tally(sheet, all) };
        });
        const shown = rows.filter((x) => x.seeAll && x.all.length);
        const hidden = examiner ? rows.filter((x) => !x.mine && x.all.length).length : 0;
        const scorable = rows.filter((x) => x.c.memberId !== myId);
        const cell = "px-1 py-1 text-center tabular-nums";
        return (
          <section key={sk} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="h-display text-xl font-semibold">{SHEET_LABEL[sk]} sheet</h2>
              <span className="text-xs text-ink-soft">{group.length} examinee{group.length === 1 ? "" : "s"}</span>
            </div>
            {examiner && scorable.length > 0 && (
              <ScoreMatrix dojo={dojo} eventId={e.id} sheetKey={sk} sheet={sheet} locked={locked}
                rows={scorable.map((x) => ({ id: x.c.memberId, name: name(x.c.memberId), target: x.c.examTarget!, mine: x.mine ? { scores: x.mine.scores, comment: x.mine.comment } : undefined }))} />
            )}
            {shown.length > 0 && (
              <div className="space-y-2">
                <div className="h-display text-base font-semibold">Panel averages</div>
                <div className="overflow-x-auto rounded-lg border border-line" data-no-pull>
                  <table className="w-full border-collapse text-sm">
                    <thead className="text-xs text-ink-soft">
                      <tr>
                        <th className="sticky left-0 z-10 min-w-36 border-b border-line bg-paper px-2 py-1 text-left">Examinee</th>
                        {sheet.map((it) => <th key={it.key} className="border-b border-line px-1 py-1 text-center align-bottom font-medium">{it.label}</th>)}
                        <th className="border-b border-line px-1 py-1 text-center">Overall</th>
                        <th className="border-b border-line px-1 py-1 text-left">Suggested</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {shown.map((x) => (
                        <tr key={x.c.memberId} id={`c-${x.c.memberId}`}>
                          <th className="sticky left-0 z-10 bg-paper px-2 py-1 text-left font-medium">
                            {name(x.c.memberId)}<span className="block text-xs font-normal text-ink-soft">{examTargetLabel(x.c.examTarget!)} · {x.all.length}/{panel.length || "?"} examiners</span>
                          </th>
                          {sheet.map((it) => <td key={it.key} className={cell} title={x.all.map((s) => `${name(s.examiner)}: ${s.scores[it.key] ?? "—"}`).join("\n")}>{x.t.byItem[it.key] ?? "—"}</td>)}
                          <td className={`${cell} font-semibold`}>{x.t.average ?? "—"}</td>
                          <td className="px-1 py-1 text-left">{said(suggest(r, x.c.examTarget!, x.t.average))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-ink-soft">Each examiner&apos;s scores and comments</summary>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-line" data-no-pull>
                    <table className="w-full border-collapse text-sm">
                      <thead className="text-xs text-ink-soft">
                        <tr>
                          <th className="sticky left-0 z-10 border-b border-line bg-paper px-2 py-1 text-left">Examinee</th>
                          <th className="border-b border-line px-1 py-1 text-left">Examiner</th>
                          {sheet.map((it) => <th key={it.key} className="border-b border-line px-1 py-1 text-center align-bottom font-medium">{it.label}</th>)}
                          <th className="border-b border-line px-1 py-1 text-left">Comment</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {shown.flatMap((x) => x.all.map((s, i) => (
                          <tr key={`${x.c.memberId}-${s.examiner}`}>
                            <th className="sticky left-0 z-10 bg-paper px-2 py-1 text-left font-medium">{i === 0 ? name(x.c.memberId) : ""}</th>
                            <td className="px-1 py-1">{name(s.examiner)}</td>
                            {sheet.map((it) => <td key={it.key} className={cell}>{s.scores[it.key] ?? "—"}</td>)}
                            <td className="min-w-48 whitespace-pre-line px-1 py-1">{s.comment ?? ""}</td>
                          </tr>
                        )))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}
            {hidden > 0 && <p className="text-xs text-ink-soft">Other examiners have scored {hidden} examinee{hidden === 1 ? "" : "s"} you haven&apos;t yet. Save your row to see theirs.</p>}
          </section>
        );
      })}
      {canRecordResults(d) && (() => {
        const regs = data.rsvps.filter((x) => x.status === "going" && x.examTarget)
          .sort((a, b) => order.indexOf(a.examTarget!) - order.indexOf(b.examTarget!) || name(a.memberId).localeCompare(name(b.memberId)));
        if (!regs.length) return null;
        const resultText = (x: (typeof regs)[number]) => x.examResult === "absent" ? "Absent"
          : x.examTarget === KYU_GROUP ? kyuResultLabel(e.details.kyuResults?.[x.memberId]) : x.examResult === "pass" ? "Pass" : x.examResult === "fail" ? "Fail" : "—";
        return (
          <section className="card space-y-3 p-4" id="final">
            <h2 className="h-display text-xl font-semibold">Final result</h2>
            {e.resultsStatus === "approved" ? (
              <ul className="text-sm">{regs.map((x) => <li key={x.id}>{name(x.memberId)} · {examTargetLabel(x.examTarget!)}: <b className={x.examResult === "pass" ? "text-ok" : "text-shu"}>{resultText(x)}</b></li>)}</ul>
            ) : e.resultsStatus === "pending" ? (
              <div className="space-y-2">
                <p className="text-sm">Sent to the Head of BoT for approval.</p>
                <ul className="text-sm">{regs.map((x) => <li key={x.id}>{name(x.memberId)} · {examTargetLabel(x.examTarget!)}: {resultText(x)}</li>)}</ul>
                {isExamApprover(d) && <DecideForm dojo={dojo} id={e.id} what="results" />}
              </div>
            ) : !open ? <p className="text-sm text-ink-soft">The Board of Training confirms the final kyu here on the exam day.</p> : (
              <>
                <p className="text-sm text-ink-soft">Board of Training: pick each examinee&apos;s final kyu (and bogu) here. It starts from the panel&apos;s suggestion, which you can change. Submitting sends it to the Head of BoT for approval.</p>
                <ResultsForm dojo={dojo} eventId={e.id} rows={regs.map((x) => {
                  const sk = sheetFor(x.examTarget);
                  const t = sk ? tally(r.sheets[sk], scores[x.memberId] ?? []) : null;
                  return { memberId: x.memberId, name: name(x.memberId), target: x.examTarget!, result: x.examResult, kyu: e.details.kyuResults?.[x.memberId],
                    average: t?.average ?? null, examiners: t?.examiners ?? 0, suggestion: t ? suggest(r, x.examTarget!, t.average) : null };
                })} />
              </>
            )}
          </section>
        );
      })()}
    </div>
  );
}
