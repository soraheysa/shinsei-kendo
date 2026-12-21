"use server";
/**
 * BoT and above confirm a bout's tags (Sò 2026-12-19): each ippon's waza (which sets shikake/ōji and timing),
 * its detail (sei/gyaku dō, morote/katate, hidari/migi) and each side's starting kamae. Changes are appended to the
 * bout's event log as annotate / kamae events plus one tags_confirmed event, so the history stays auditable.
 */
import { revalidatePath } from "next/cache";
import { can, loadDojo } from "@/lib/data";
import { reduceLive, type IpponDetail, type LiveEvent, type Side } from "@/lib/engine/live";
import { cleanDetail, detailQuestions, isKamae } from "@/lib/engine/tags";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const uid = () => Math.random().toString(36).slice(2, 10);

export async function confirmBoutTags(_: S, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!can(d.me, "grade")) return { error: "Only the Board of Training, the owner and admins confirm tags." };
  const svc = supabaseService();
  const { data: m, error } = await svc.from("matches").select("id, events").eq("id", str(f, "match")).eq("dojo_id", d.dojo.id).maybeSingle();
  if (error || !m) return { error: error?.message ?? "Bout not found." };
  const events = (Array.isArray(m.events) ? m.events : []) as LiveEvent[];
  if (!events.length) return { error: "This bout has no live log to tag." };
  const st = reduceLive(events, Date.now());
  const add: LiveEvent[] = [];
  const now = Date.now();
  for (const side of ["red", "white"] as Side[]) {
    const k = str(f, `kamae:${side}`);
    const first = st.kamaeLog.find((x) => x.side === side && x.at === 0)?.kamae;
    if (isKamae(k) && k !== first) add.push({ id: uid(), kind: "kamae", wall: now, at: 0, side, kamae: k });
  }
  // Re-read kamae with the corrections so detail questions match.
  const st2 = reduceLive([...events, ...add], now);
  for (const i of st2.ippons.filter((x) => !x.auto)) {
    const technique = str(f, `technique:${i.id}`);
    const raw: IpponDetail = { dou: str(f, `dou:${i.id}`) as never, grip: str(f, `grip:${i.id}`) as never, hand: str(f, `hand:${i.id}`) as never };
    const detail = cleanDetail(raw, detailQuestions(i.target, i.kamae, i.oppKamae));
    const sameDetail = JSON.stringify(detail) === JSON.stringify(i.detail ?? {});
    if (technique !== (i.technique ?? "") || !sameDetail) {
      add.push({ id: uid(), kind: "annotate", wall: now, ref: i.id, technique, ...detail, ...(sameDetail ? {} : { clearDetail: true }) });
    }
  }
  add.push({ id: uid(), kind: "tags_confirmed", wall: now, by: d.me.profileId });
  const { error: ue } = await svc.from("matches").update({ events: [...events, ...add] }).eq("id", m.id);
  if (ue) return { error: ue.message };
  revalidatePath(`/d/${dojo}/shiai`);
  return { ok: "Tags confirmed." };
}
