import { notFound } from "next/navigation";
import { fmtNum, isLevel3, isListed, loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { approveTaskClaim, rejectTaskClaim, toggleTask } from "../actions";
import { TaskAwardForm, TaskClaimForm, TaskCreateForm } from "../shc-forms";

export default async function Tasks({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const me = d.me?.memberId ?? null;
  const board = isLevel3(d.me) && d.mode === "live";
  const cur = d.dojo.currency;
  const name = (id: string) => d.members.find((m) => m.id === id)?.name ?? "—";
  const title = (id: string) => d.tasks.find((t) => t.id === id)?.title ?? "Task";
  const open = d.tasks.filter((t) => t.active);
  const closed = d.tasks.filter((t) => !t.active);
  const pending = d.taskClaims.filter((c) => c.status === "pending");
  const mine = me ? d.taskClaims.filter((c) => c.memberId === me) : [];
  const members = d.members.filter((m) => isListed(m) && m.id !== me).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  const status = (taskId: string, repeatable: boolean) => {
    const c = mine.filter((x) => x.taskId === taskId);
    if (c.some((x) => x.status === "pending")) return "Waiting for the board";
    if (!repeatable && c.some((x) => x.status === "approved")) return "Done";
    return null;
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Tasks</h1>
        <p className="text-ink-soft">Help the club and earn {cur}. Say when you&apos;ve done a task; a board member (Level 3) or above confirms it and the reward goes to your wallet. Nobody confirms their own.</p>
      </div>
      {d.mode !== "live" && <Notice>Preview: tasks switch on once the database is connected.</Notice>}

      {board && pending.length > 0 && (
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">To confirm ({pending.length})</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {pending.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1"><b>{name(c.memberId)}</b>: {title(c.taskId)} <span className="num text-ink-soft">(+{fmtNum(d.tasks.find((t) => t.id === c.taskId)?.reward ?? 0)})</span>{c.note && <span className="block text-xs text-ink-soft">“{c.note}”</span>}</span>
                {c.memberId === me ? <span className="text-xs text-ink-soft">Your own: someone else confirms</span> : (
                  <>
                    <form action={approveTaskClaim}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={c.id} /><button className="btn btn-primary py-1 text-xs">Confirm</button></form>
                    <form action={rejectTaskClaim}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={c.id} /><button className="btn py-1 text-xs">Reject</button></form>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-display text-2xl font-semibold">Open tasks</h2>
        {open.length === 0 && <p className="card p-4 text-sm text-ink-soft">No tasks right now.{board ? " Post one below." : ""}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {open.map((t) => {
            const st = status(t.id, t.repeatable);
            return (
              <article key={t.id} className="card space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold">{t.title}</div>
                  <b className="num whitespace-nowrap">+{fmtNum(t.reward)} {cur}</b>
                </div>
                {t.description && <p className="text-sm text-ink-soft">{t.description}</p>}
                <p className="text-xs text-ink-soft">{t.repeatable ? "Can be done more than once" : "Once per member"}</p>
                {me && d.mode === "live" && (st ? <p className="text-sm font-semibold">{st}</p> : <TaskClaimForm dojo={dojo} task={t.id} />)}
                {board && (
                  <div className="space-y-2 border-t border-line pt-2">
                    <TaskAwardForm dojo={dojo} task={t.id} members={members} />
                    <form action={toggleTask}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={t.id} /><button className="text-xs underline text-ink-soft">Close task</button></form>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {board && (
        <section className="card p-4">
          <h2 className="h-display mb-2 text-xl font-semibold">Post a task</h2>
          <TaskCreateForm dojo={dojo} />
          {closed.length > 0 && (
            <div className="mt-4 border-t border-line pt-3 text-sm">
              <div className="mb-1 text-ink-soft">Closed tasks</div>
              {closed.map((t) => (
                <form key={t.id} action={toggleTask} className="flex items-center gap-2"><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={t.id} /><span className="flex-1">{t.title} (+{fmtNum(t.reward)})</span><button className="text-xs underline">Reopen</button></form>
              ))}
            </div>
          )}
        </section>
      )}

      {mine.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">My task history</h2>
          <table className="tbl mt-2"><tbody>
            {mine.map((c) => <tr key={c.id}><td className="num text-ink-soft">{c.createdAt.slice(0, 10)}</td><td>{title(c.taskId)}</td><td className="capitalize">{c.status === "pending" ? "waiting" : c.status}</td></tr>)}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
