/** Gacha data (SQL 29 + SQL 35 gacha v2), loaded only by the gacha card, its page and its actions. */
import { supabaseConfigured, supabaseServer } from "./supabase/server";
import { GACHA_TABLE, FREE_TABLE, gachaRules, pityLeft, pityState, type GachaRules, type PityState } from "./engine/gacha";
import { clubToday } from "./engine/semester";
import type { DojoData } from "./data";
import type { SupabaseClient } from "@supabase/supabase-js";

export type GachaPaid = "free" | "shc" | "bundle" | "ticket";
export interface GachaPull {
  id: string; memberId: string; pulledOn: string; prizeKey: string; prizeLabel: string; kind: string; tier: string | null;
  paid: GachaPaid; cost: number; net: number; payout: number; tickets: number; pity: string | null;
  item: { name: string; qty: number; category?: string } | null; createdAt: string;
}
export interface GachaMe { freeToday: boolean; tickets: number; pity: PityState; pullsToday: number }
export interface GachaData {
  rules: GachaRules; ready: boolean; v2: boolean; today: string;
  mine: GachaPull[]; todayPull: GachaPull | null; recent: GachaPull[]; me: GachaMe;
}

export const rulesOf = (d: DojoData) => gachaRules((d.rules as { gacha?: Partial<GachaRules> }).gacha);

const KNOWN = [...GACHA_TABLE, ...FREE_TABLE];
/** Tier of a pull; old v1 pulls have none, so look the prize up by key. */
export const tierOf = (x: { tier?: string | null; prize_key?: string; prizeKey?: string }) =>
  x.tier ?? KNOWN.find((p) => p.key === (x.prize_key ?? x.prizeKey))?.tier ?? "blank";

const toPull = (x: Record<string, unknown>): GachaPull => ({
  id: x.id as string, memberId: x.member_id as string, pulledOn: x.pulled_on as string, prizeKey: x.prize_key as string, prizeLabel: x.prize_label as string,
  kind: (x.kind as string) ?? "shc", tier: tierOf(x as { tier?: string; prize_key?: string }), paid: ((x.paid as GachaPaid) ?? "shc"),
  cost: (x.cost as number) ?? 0, net: (x.net as number) ?? 0, payout: (x.payout as number) ?? 0, tickets: (x.tickets as number) ?? 0,
  pity: (x.pity as string) ?? null, item: (x.item as GachaPull["item"]) ?? null, createdAt: x.created_at as string,
});

const NOBODY: GachaMe = { freeToday: false, tickets: 0, pity: { sinceRare: 0, sinceEpic: 0 }, pullsToday: 0 };

/**
 * A member's gacha state from all their pulls: free pull used today, ticket balance (won − used), pity counters.
 * `rows` oldest first, as { tier, prize_key, paid, tickets, pulled_on }.
 */
export function memberState(rows: Record<string, unknown>[], today: string): GachaMe {
  let tickets = 0, freeToday = false, pullsToday = 0;
  for (const r of rows) {
    tickets += ((r.tickets as number) ?? 0) - (r.paid === "ticket" ? 1 : 0);
    if (r.pulled_on === today) { pullsToday++; if (r.paid === "free") freeToday = true; }
  }
  return { freeToday, tickets: Math.max(0, tickets), pity: pityState(rows.map((r) => tierOf(r as { tier?: string; prize_key?: string }))), pullsToday };
}

/** Pity/ticket/free-pull state of one member, read with the given client (service key in actions). Null if v2 SQL hasn't run. */
export async function loadMemberState(sb: SupabaseClient, memberId: string, today: string): Promise<GachaMe | null> {
  const { data, error } = await sb.from("gacha_pulls").select("tier, prize_key, paid, tickets, pulled_on").eq("member_id", memberId).order("created_at", { ascending: true }).limit(5000);
  if (error) return null;
  return memberState(data ?? [], today);
}

/** The signed-in member's pulls (last 60), their state and the club's recent pulls (for the big-wins list). */
export async function loadGacha(d: DojoData): Promise<GachaData> {
  const rules = rulesOf(d);
  const today = clubToday();
  const empty: GachaData = { rules, ready: false, v2: false, today, mine: [], todayPull: null, recent: [], me: NOBODY };
  if (d.mode !== "live" || !supabaseConfigured()) return empty;
  const sb = await supabaseServer();
  const me = d.me?.memberId;
  const [mine, recent, state] = await Promise.all([
    me ? sb.from("gacha_pulls").select("*").eq("dojo_id", d.dojo.id).eq("member_id", me).order("created_at", { ascending: false }).limit(60) : Promise.resolve({ data: [], error: null }),
    sb.from("gacha_pulls").select("*").eq("dojo_id", d.dojo.id).order("created_at", { ascending: false }).limit(200),
    me ? loadMemberState(sb, me, today) : Promise.resolve(NOBODY),
  ]);
  if (recent.error) return empty;
  const minePulls = (mine.data ?? []).map(toPull);
  return {
    rules, ready: true, v2: state !== null, today, mine: minePulls, todayPull: minePulls.find((p) => p.pulledOn === today) ?? null,
    recent: (recent.data ?? []).map(toPull), me: state ?? NOBODY,
  };
}

/** Whether the signed-in member used today's free pull; null when the gacha table isn't there yet. */
export async function pulledToday(d: DojoData, today: string): Promise<boolean | null> {
  const me = d.me?.memberId;
  if (!me || d.mode !== "live" || !supabaseConfigured()) return null;
  const sb = await supabaseServer();
  const v2 = await sb.from("gacha_pulls").select("id").eq("member_id", me).eq("pulled_on", today).eq("paid", "free").limit(1);
  if (!v2.error) return (v2.data?.length ?? 0) > 0;
  const { data, error } = await sb.from("gacha_pulls").select("id").eq("member_id", me).eq("pulled_on", today).limit(1);
  return error ? null : (data?.length ?? 0) > 0;
}

/** Props for the gacha card (components/Gacha GachaCard), minus dojo, currency and admin. */
export function gachaCard(g: GachaData, balance: number, currency: string) {
  const r = g.rules;
  const why = !g.ready ? "The gacha opens soon." : !g.v2 ? "The new gacha opens once SQL 35 has run." : !r.enabled ? "The gacha is switched off."
    : (r.free.enabled && !g.me.freeToday) || g.me.tickets > 0 || balance >= r.cost ? null : `You need ${r.cost} ${currency} for an extra pull.`;
  const left = pityLeft(r.pity, g.me.pity);
  return {
    cost: r.cost, bundle: r.bundle, freeOn: r.free.enabled, freeToday: g.me.freeToday, tickets: g.me.tickets, balance,
    pity: r.pity.enabled && r.pity.show ? { ...left, rareEvery: r.pity.rareEvery, epicHard: r.pity.epicHard } : null, why,
  };
}
