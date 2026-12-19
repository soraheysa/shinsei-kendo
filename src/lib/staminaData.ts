import type { DojoData } from "@/lib/data";
import { supabaseService } from "@/lib/supabase/server";
import { vnDay, type StaminaLog } from "@/lib/engine/stamina";

/** One member's stamina log (SQL 0035), newest first. Missing table (SQL not run yet) = none.
 *  The caller decides who may see it: the member themself, recorders and BoT and above. */
export async function staminaLogsFor(d: DojoData, memberId: string): Promise<StaminaLog[]> {
  if (d.mode !== "live") return [];
  const { data, error } = await supabaseService().from("stamina_logs").select("*")
    .eq("dojo_id", d.dojo.id).eq("member_id", memberId)
    .order("session_on", { ascending: false }).order("created_at", { ascending: false }).limit(500);
  if (error || !data) return [];
  return data.map((r) => ({
    id: r.id, memberId: r.member_id, testKey: r.test_key, sessionOn: r.session_on,
    reps: r.reps == null ? null : Number(r.reps), seconds: r.seconds == null ? null : Number(r.seconds),
    distanceKm: r.distance_km == null ? null : Number(r.distance_km), note: r.note, status: r.status,
    loggedBy: r.logged_by, confirmedBy: r.confirmed_by, createdAt: r.created_at,
  }));
}

/** Member ids checked in (practice or special training) per Vietnam day, for "BoT present at training". */
export function trainingDays(d: DojoData): { memberId: string; on: string }[] {

  return [
    ...(d.practiceCheckIns ?? []).map((c) => ({ memberId: c.memberId, on: c.on })),
    ...d.trainingCheckIns.map((c) => ({ memberId: c.memberId, on: vnDay(c.at) })),
  ];
}
