import { can, isAdmin, isRecorder, type DojoData } from "@/lib/data";
import { DEFAULT_STAMINA_TESTS, DEFAULT_STAMINA_WINDOW, canConfirm, describe, summarize } from "@/lib/engine/stamina";
import { staminaLogsFor, trainingDays } from "@/lib/staminaData";
import { LogStaminaForm, StaminaDecide } from "./StaminaForms";

const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Stamina log (Sò 2026-12-19, SQL 0035): sustainable level per test = average of the last N confirmed sessions.
 * The member and BoT and above see it; recorders only get the log form (they stand in for team managers).
 */
export async function Stamina({ d, memberId, dojo }: { d: DojoData; memberId: string; dojo: string }) {
  if (d.mode !== "live" || !d.me) return null;
  const self = d.me.memberId === memberId;
  const bot = can(d.me, "grade");
  const logger = self || bot || isRecorder(d.me);
  if (!logger) return null;
  const viewer = self || bot;
  const tests = d.rules.coaching.stamina ?? DEFAULT_STAMINA_TESTS;
  const window = d.rules.coaching.staminaWindow ?? DEFAULT_STAMINA_WINDOW;
  const logs = viewer ? await staminaLogsFor(d, memberId) : [];
  const days = trainingDays(d);
  const byProfile = new Map(d.members.filter((m) => m.profileId).map((m) => [m.profileId!, m.name]));
  const testOf = new Map(tests.map((t) => [t.key, t]));
  const pending = logs.filter((l) => l.status === "pending");
  const recent = logs.filter((l) => l.status !== "pending").slice(0, 15);
  const groups: { key: "core" | "basic"; label: string }[] = [{ key: "core", label: "Kendo core" }, { key: "basic", label: "Basic" }];
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  return (
    <section id="stamina" className="card space-y-4 p-4">
      <div>
        <h2 className="h-display text-xl font-semibold">Stamina</h2>
        <p className="text-xs text-ink-soft">
          Sustainable level = what can be done regularly at every practice: the average of the last {window} confirmed sessions.
          A BoT member who was at that training confirms each result.
        </p>
      </div>

      {viewer && (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <div key={g.key} className="overflow-x-auto">
              <h3 className="text-sm font-semibold">{g.label}</h3>
              <table className="tbl mt-1">
                <thead><tr><th>Test</th><th className="text-right">Sustainable</th><th className="text-right">Sessions</th><th className="text-right">Last</th></tr></thead>
                <tbody>
                  {tests.filter((t) => t.group === g.key && (!t.off || logs.some((l) => l.testKey === t.key))).map((t) => {
                    const s = summarize(t, logs, window);
                    return (
                      <tr key={t.key}>
                        <td>{t.label}</td>
                        <td className="num text-right">
                          {s.sessions === 0 ? "–" : t.kind === "burst" && s.bySet?.length
                            ? s.bySet.map((b) => <div key={b.size}>{describe(t, { reps: b.size, seconds: b.seconds, distanceKm: null })}</div>)
                            : describe(t, s)}
                        </td>
                        <td className="num text-right text-ink-soft">{s.sessions || ""}</td>
                        <td className="num text-right text-ink-soft">{s.lastOn ? dayLabel(s.lastOn) : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {viewer && pending.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Waiting for confirmation</h3>
          <ul className="mt-1 divide-y divide-line text-sm">
            {pending.map((l) => {
              const t = testOf.get(l.testKey);
              const confirmable = canConfirm({ confirmerMemberId: d.me!.memberId, isBotPlus: bot, isOwnerOrAdmin: isAdmin(d.me), entryMemberId: memberId, sessionOn: l.sessionOn, practiceDays: days });
              const deletable = l.loggedBy === d.me!.profileId || isAdmin(d.me);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="font-medium">{t?.label ?? l.testKey}</span>
                  <span className="num">{t ? describe(t, l) : ""}</span>
                  <span className="text-ink-soft">· {dayLabel(l.sessionOn)} · logged by {byProfile.get(l.loggedBy ?? "") ?? "?"}</span>
                  {l.note && <span className="w-full text-xs text-ink-soft">{l.note}</span>}
                  <StaminaDecide dojo={dojo} id={l.id} confirm={confirmable} remove={deletable} />
                </li>
              );
            })}
          </ul>
          {bot && !pending.some((l) => canConfirm({ confirmerMemberId: d.me!.memberId, isBotPlus: bot, isOwnerOrAdmin: isAdmin(d.me), entryMemberId: memberId, sessionOn: l.sessionOn, practiceDays: days })) && (
            <p className="mt-1 text-xs text-ink-soft">You can confirm results from trainings where you checked in.</p>
          )}
        </div>
      )}

      {viewer && recent.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">History</summary>
          <table className="tbl mt-1 text-sm">
            <thead><tr><th>Date</th><th>Test</th><th className="text-right">Result</th><th>Status</th></tr></thead>
            <tbody>
              {recent.map((l) => {
                const t = testOf.get(l.testKey);
                return (
                  <tr key={l.id}>
                    <td className="num text-ink-soft">{dayLabel(l.sessionOn)}</td>
                    <td>{t?.label ?? l.testKey}</td>
                    <td className="num text-right">{t ? describe(t, l) : ""}</td>
                    <td className={l.status === "confirmed" ? "text-ok" : "text-shu"}>{l.status === "confirmed" ? "Confirmed" : "Rejected"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      )}

      <details className="rounded border border-line p-3">
        <summary className="cursor-pointer font-semibold">Log a session</summary>
        <LogStaminaForm dojo={dojo} memberId={memberId} today={today} tests={tests.filter((t) => !t.off)} />
      </details>
    </section>
  );
}
