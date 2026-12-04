"use client";
import { useActionState, useState } from "react";
import { assignQuest, createTask, finishQuest, pickQuest, updateTask } from "../actions";
import { QUEST_TYPES, questType } from "@/lib/engine/quests";

type S = { error?: string; ok?: string };
const Msg = ({ s }: { s: S }) => (<>{s?.error && <p className="w-full text-sm text-shu">{s.error}</p>}{s?.ok && <p className="w-full text-sm text-ok">{s.ok}</p>}</>);

export interface QuestInfo { id: string; title: string; description: string | null; reward: number; repeatable: boolean; category: string; subtype: string | null }

export function QuestEditor({ dojo, quest }: { dojo: string; quest?: QuestInfo }) {
  const [state, action, pending] = useActionState(quest ? updateTask : createTask, {} as S);
  const [cat, setCat] = useState(quest?.category ?? "stamina");
  const subs = questType(cat).subtypes;
  return (
    <form action={action} className="grid gap-2 text-sm sm:grid-cols-2">
      <input type="hidden" name="dojo" value={dojo} />
      {quest && <input type="hidden" name="id" value={quest.id} />}
      <label className="space-y-1">Type
        <select name="category" className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
          {QUEST_TYPES.map((t) => <option key={t.key} value={t.key}>{t.icon} {t.label}</option>)}
        </select>
      </label>
      {subs.length > 0 ? (
        <label className="space-y-1">Kind
          <select name="subtype" className="input" defaultValue={quest?.subtype ?? subs[0].key} key={cat}>
            {subs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      ) : <div />}
      <label className="space-y-1 sm:col-span-2">Title<input name="title" className="input" defaultValue={quest?.title} placeholder="e.g. 300 hayasuburi after practice" required maxLength={120} /></label>
      <label className="space-y-1 sm:col-span-2">Details<textarea name="description" className="input" rows={3} defaultValue={quest?.description ?? ""} placeholder="What counts as done, who to show it to, deadline…" maxLength={1000} /></label>
      <label className="space-y-1">Reward (SHC)<input name="reward" className="input num" inputMode="numeric" defaultValue={quest?.reward} required /></label>
      <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name="repeatable" defaultChecked={quest?.repeatable} /> Can be done more than once</label>
      <button className="btn btn-primary sm:col-span-2" disabled={pending}>{quest ? "Save quest" : "Post quest"}</button>
      <Msg s={state} />
    </form>
  );
}

export function PickQuest({ dojo, task, disabled, reason }: { dojo: string; task: string; disabled?: boolean; reason?: string | null }) {
  const [state, action, pending] = useActionState(pickQuest, {} as S);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <button className="btn btn-primary w-full justify-center" disabled={pending || disabled} title={reason ?? undefined}>Take quest</button>
      {reason && <p className="text-xs text-ink-soft">{reason}</p>}
      <Msg s={state} />
    </form>
  );
}

export function FinishQuest({ dojo, claim }: { dojo: string; claim: string }) {
  const [state, action, pending] = useActionState(finishQuest, {} as S);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="id" value={claim} />
      <input name="note" className="input min-w-0 flex-1 py-1 text-sm" placeholder="What you did (optional)" maxLength={300} />
      <button className="btn btn-primary py-1" disabled={pending}>Done</button>
      <Msg s={state} />
    </form>
  );
}

export function AssignQuest({ dojo, task, members }: { dojo: string; task: string; members: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(assignQuest, {} as S);
  return (
    <form action={action} className="flex flex-wrap gap-2 text-sm">
      <input type="hidden" name="dojo" value={dojo} />
      <input type="hidden" name="task" value={task} />
      <select name="member" className="input min-w-0 flex-1 py-1" required defaultValue="">
        <option value="" disabled>Give to a member…</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <button className="btn py-1" disabled={pending}>Give</button>
      <Msg s={state} />
    </form>
  );
}
