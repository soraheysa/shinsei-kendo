/** Daily gacha data (SQL 29), loaded only by the gacha card, its page and its actions. */
import { supabaseConfigured, supabaseServer } from "./supabase/server";
import { gachaRules, type GachaRules } from "./engine/gacha";
import { clubToday } from "./engine/semester";
import type { DojoData } from "./data";

export interface GachaPull { id: string; memberId: string; pulledOn: string; prizeKey: string; prizeLabel: string; kind: "shc" | "item" | "secret"; cost: number; net: number; payout: number; item: { name: string; qty: number } | null; createdAt: string }
export interface GachaData { rules: GachaRules; ready: boolean; today: string; mine: GachaPull[]; todayPull: GachaPull | null; recent: GachaPull[] }

export const rulesOf = (d: DojoData) => gachaRules((d.rules as { gacha?: Partial<GachaRules> }).gacha);

const toPull = (x: Record<string, unknown>): GachaPull => ({
  id: x.id as string, memberId: x.member_id as string, pulledOn: x.pulled_on as string, prizeKey: x.prize_key as string, prizeLabel: x.prize_label as string,
  kind: (x.kind as GachaPull["kind"]) ?? "shc", cost: (x.cost as number) ?? 0, net: (x.net as number) ?? 0, payout: (x.payout as number) ?? 0,
  item: (x.item as GachaPull["item"]) ?? null, createdAt: x.created_at as string,
});

/** The signed-in member's pulls (last 30), today's pull and the club's recent pulls (for the big-wins list). */
export async function loadGacha(d: DojoData): Promise<GachaData> {
  const rules = rulesOf(d);
  const today = clubToday();
  const empty: GachaData = { rules, ready: false, today, mine: [], todayPull: null, recent: [] };
  if (d.mode !== "live" || !supabaseConfigured()) return empty;
  const sb = await supabaseServer();
  const me = d.me?.memberId;
  const [mine, recent] = await Promise.all([
    me ? sb.from("gacha_pulls").select("*").eq("dojo_id", d.dojo.id).eq("member_id", me).order("pulled_on", { ascending: false }).limit(30) : Promise.resolve({ data: [], error: null }),
    sb.from("gacha_pulls").select("*").eq("dojo_id", d.dojo.id).order("created_at", { ascending: false }).limit(200),
  ]);
  if (recent.error) return empty;
  const minePulls = (mine.data ?? []).map(toPull);
  return { rules, ready: true, today, mine: minePulls, todayPull: minePulls.find((p) => p.pulledOn === today) ?? null, recent: (recent.data ?? []).map(toPull) };
}

/** Whether the signed-in member pulled on `today`; null when the gacha table isn't there yet (SQL 29 not run). */
export async function pulledToday(d: DojoData, today: string): Promise<boolean | null> {
  const me = d.me?.memberId;
  if (!me || d.mode !== "live" || !supabaseConfigured()) return null;
  const sb = await supabaseServer();
  const { data, error } = await sb.from("gacha_pulls").select("id").eq("member_id", me).eq("pulled_on", today).limit(1);
  return error ? null : (data?.length ?? 0) > 0;
}
