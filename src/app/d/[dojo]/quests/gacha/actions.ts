"use server";
/**
 * Gacha v2 (Sò, 2026-12-16; SQL 35, v1 SQL 29). Checks here, then writes with the service key
 * (gacha_pulls is read-only to members under RLS). Modes: the daily free pull, one paid pull, a bundle,
 * or a free pull ticket. The free pull's unique (member, day) index stops a second free pull on a double tap.
 */
import { randomInt, randomUUID } from "node:crypto";
import { notify, type NoteRow } from "@/lib/push";
// 48 random bits: fine enough for the 0.000001% secret prize.
const rnd = () => randomInt(0, 2 ** 48 - 1) / 2 ** 48;
import { revalidatePath } from "next/cache";
import { balances, fmtNum, isAdmin, isListed, loadDojo } from "@/lib/data";
import {
  GACHA_DEFAULTS, TIERS, draw, drawWithPity, fighterOnly, pickItem, pityProblem, stepPity, tableProblem,
  type GachaPity, type GachaPrize, type GachaRules, type GachaTier,
} from "@/lib/engine/gacha";
import { clubToday } from "@/lib/engine/semester";
import { loadMemberState, rulesOf } from "@/lib/gachaData";
import { ownedSkins } from "@/lib/skinData";
import { supabaseService } from "@/lib/supabase/server";

export type GachaWin = {
  key: string; label: string; icon: string; kind: string; tier: string; net: number; payout: number;
  item?: string; tickets?: number; reps?: number; pity?: "rare" | "epic" | null;
};
type S = { error?: string; ok?: string; prize?: GachaWin; prizes?: GachaWin[] };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
type Mode = "free" | "single" | "bundle" | "ticket";

export async function pullGacha(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const mode = (["free", "single", "bundle", "ticket"].includes(str(f, "mode")) ? str(f, "mode") : "single") as Mode;
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a club member first." };
  const me = d.me.memberId;
  const self = d.members.find((m) => m.id === me);
  if (!self || !isListed(self)) return { error: "Only active club members can pull." };
  const r = rulesOf(d);
  if (!r.enabled) return { error: "The gacha is switched off." };
  const cur = d.dojo.currency;
  const bank = d.members.find((m) => m.isBank);
  if (!bank) return { error: "The club bank account is missing." };
  const today = clubToday();
  const svc = supabaseService();
  const state = await loadMemberState(svc, me, today);
  if (!state) return { error: "The new gacha isn't set up yet (SQL 35 needs to run)." };

  if (mode === "free" && !r.free.enabled) return { error: "There is no free pull right now." };
  if (mode === "free" && state.freeToday) return { error: "You've used today's free pull. Come back after midnight (Vietnam time)." };
  if (mode === "ticket" && state.tickets < 1) return { error: "You have no free pull tickets." };
  const count = mode === "bundle" ? Math.max(1, r.bundle.count) : 1;
  const price = mode === "bundle" ? r.bundle.price : mode === "single" ? r.cost : 0;
  const have = balances(d).get(me) ?? 0;
  if (have < price) return { error: `You need ${fmtNum(price)} ${cur} for this (you have ${fmtNum(have)}).` };

  // Skins the member could still get (published, not owned).
  const owned = ownedSkins(d).get(me) ?? new Set<string>();
  const skinPool = d.skins.filter((s) => s.active && !owned.has(s.id));
  const usesItems = !!d.me.bogu;
  const perPull = Math.round(price / count);
  let left = have - price; // what a curse can still take
  let pity = state.pity;
  const batch = count > 1 ? randomUUID() : null;
  const by = d.me.profileId;

  type Won = { prize: GachaPrize; win: GachaWin; row: Record<string, unknown>; move?: Record<string, unknown> };
  const won: Won[] = [];
  for (let i = 0; i < count; i++) {
    const free = mode === "free";
    const pick = free ? { prize: draw(r.free.table, rnd()), pity: null as "rare" | "epic" | null } : drawWithPity(r.table, r.pity, pity, rnd(), rnd());
    const prize = pick.prize;
    const tier: GachaTier = prize.tier ?? "blank";
    pity = stepPity(pity, tier);
    let payout = 0, itemName: string | undefined, tickets = 0, kind: string = prize.kind, gotValue = 0;
    let item: Record<string, unknown> | null = null, move: Record<string, unknown> | undefined;
    if (prize.kind === "shc") {
      payout = prize.prize < 0 ? -Math.min(-prize.prize, Math.max(0, left)) : prize.prize;
    } else if (prize.kind === "item") {
      const it = pickItem(prize, rnd());
      if (!it || (fighterOnly(it.category) && !usesItems)) { payout = prize.value ?? 0; kind = "shc"; }
      else {
        const qty = prize.qty ?? 1;
        const shop = d.shop.find((x) => x.name === it.name && x.category === it.category);
        itemName = `${qty > 1 ? `${qty} × ` : ""}${it.name}`; gotValue = prize.value ?? 0; kind = "item";
        item = { name: it.name, category: it.category, qty };
        move = { dojo_id: d.dojo.id, member_id: me, shop_item_id: it.shopItemId ?? shop?.id ?? null, item_name: it.name, category: it.category, qty, reason: "Gacha", created_by: by };
      }
    } else if (prize.kind === "skin") {
      const s = skinPool.length ? skinPool.splice(Math.floor(rnd() * skinPool.length), 1)[0] : null;
      if (!s) { payout = prize.value ?? 0; kind = "shc"; }
      else {
        itemName = s.name; gotValue = prize.value ?? 0;
        item = { name: s.name, category: "skin", qty: 1 };
        move = { dojo_id: d.dojo.id, member_id: me, shop_item_id: s.id, item_name: s.name, category: "skin", qty: 1, reason: "Gacha", created_by: by };
      }
    } else if (prize.kind === "ticket") {
      tickets = prize.qty ?? 1; gotValue = prize.value ?? 0;
    }
    left += payout;
    const paid = free ? "free" : mode === "bundle" ? "bundle" : mode === "ticket" ? "ticket" : "shc";
    const cost = free || mode === "ticket" ? 0 : perPull;
    const net = payout + gotValue - (mode === "ticket" ? r.cost : cost);
    won.push({
      prize, move,
      win: { key: prize.key, label: prize.label, icon: prize.icon, kind, tier, net, payout, item: itemName, tickets: tickets || undefined, reps: prize.kind === "duty" ? prize.reps : undefined, pity: pick.pity },
      row: {
        dojo_id: d.dojo.id, member_id: me, pulled_on: today, prize_key: prize.key, prize_label: prize.label, kind, tier, paid, cost, net, payout, tickets, batch, pity: pick.pity,
        item: item ?? (prize.kind === "duty" ? { name: `${prize.reps} hayasuburi owed`, category: "duty", qty: prize.reps } : null),
      },
    });
  }

  const { data: ins, error } = await svc.from("gacha_pulls").insert(won.map((w) => w.row)).select("id");
  if (error) {
    if (error.code === "23505") return { error: "You've used today's free pull. Come back after midnight (Vietnam time)." };
    if (error.code === "42703" || error.code === "23514") return { error: "The new gacha isn't set up yet (SQL 35 needs to run)." };
    return { error: error.message };
  }
  const what = mode === "bundle" ? `${count}-pull bundle` : mode === "free" ? "free pull" : mode === "ticket" ? "pull (ticket)" : "pull";
  const rows = [
    ...(price > 0 ? [{ dojo_id: d.dojo.id, from_member: me, to_member: bank.id, amount: price, kind: "gacha", memo: `Gacha ${what}`, created_by: by }] : []),
    ...won.filter((w) => w.win.payout > 0).map((w) => ({ dojo_id: d.dojo.id, from_member: bank.id, to_member: me, amount: w.win.payout, kind: "gacha", memo: `Gacha prize · ${w.prize.label}${w.prize.kind !== "shc" ? " (paid in SHC)" : ""}`, created_by: by })),
    ...won.filter((w) => w.win.payout < 0).map((w) => ({ dojo_id: d.dojo.id, from_member: me, to_member: bank.id, amount: -w.win.payout, kind: "gacha", memo: `Gacha · ${w.prize.label}`, created_by: by })),
  ];
  if (rows.length) {
    const { error: le } = await svc.from("ledger").insert(rows);
    if (le) {
      // Undo the pulls so nothing is half-paid.
      if (ins?.length) await svc.from("gacha_pulls").delete().in("id", ins.map((x) => x.id));
      return { error: le.message };
    }
  }
  const moves = won.flatMap((w) => (w.move ? [w.move] : []));
  if (moves.length) await svc.from("inventory_moves").insert(moves);

  const notes: NoteRow[] = [];
  const duty = won.filter((w) => w.prize.kind === "duty").reduce((s, w) => s + (w.prize.reps ?? 0), 0);
  if (duty && by) notes.push({ dojo_id: d.dojo.id, profile_id: by, title: `🥵 Hayasuburi duty: ${duty} reps`, body: `The gacha says you owe ${duty} hayasuburi at your next practice. A Skip hayasuburi item can cancel it.`, link: `/d/${dojo}/quests?tab=gacha` });
  if (won.some((w) => w.prize.kind === "secret")) {
    // Sò pays for the secret prize in person: tell the owner (and admins) straight away.
    const { data: heads } = await svc.from("members").select("profile_id").eq("dojo_id", d.dojo.id).in("role", ["owner", "admin"]).not("profile_id", "is", null);
    const label = won.find((w) => w.prize.kind === "secret")!.prize.label;
    for (const h of heads ?? []) notes.push({ dojo_id: d.dojo.id, profile_id: h.profile_id, title: `🌟 ${self.name} hit the secret gacha prize`, body: `${label}. Arrange the prize with ${self.name}.`, link: `/d/${dojo}/p/${self.slug}` });
    if (by) notes.push({ dojo_id: d.dojo.id, profile_id: by, title: `🌟 Secret prize: ${label}!`, body: "You hit the secret gacha prize. Sò will contact you to hand it over.", link: `/d/${dojo}/quests?tab=gacha` });
  }
  if (notes.length) await notify(svc, notes);

  revalidatePath(`/d/${dojo}`, "layout");
  const prizes = won.map((w) => w.win);
  const total = prizes.reduce((s, p) => s + p.payout, 0) - price;
  const ok = count > 1 ? `${count} pulls: ${total >= 0 ? "+" : ""}${fmtNum(total)} ${cur} net in SHC.` : `${prizes[0].icon} ${prizes[0].label}`;
  return { ok, prize: prizes[prizes.length - 1], prizes };
}

const cleanTable = (t: GachaPrize[]): GachaPrize[] => t.map((p) => {
  const kind = (["shc", "item", "secret", "ticket", "skin", "duty"].includes(p.kind) ? p.kind : "shc") as GachaPrize["kind"];
  const tier = (TIERS.includes(p.tier as GachaTier) ? p.tier : "blank") as GachaTier;
  return {
    key: String(p.key), label: String(p.label ?? "").slice(0, 40), icon: String(p.icon ?? "").slice(0, 8), kind, tier,
    weight: Number(p.weight), prize: kind === "shc" ? Math.round(Number(p.prize) || 0) : 0,
    ...(kind === "item" ? { items: (p.items ?? []).map((i) => ({ name: String(i.name ?? "").slice(0, 60), category: String(i.category ?? "item"), shopItemId: i.shopItemId ?? null })), qty: Math.max(1, Math.round(Number(p.qty) || 1)) } : {}),
    ...(kind === "ticket" ? { qty: Math.max(1, Math.round(Number(p.qty) || 1)) } : {}),
    ...(kind === "item" || kind === "skin" || kind === "ticket" ? { value: Math.round(Number(p.value) || 0) } : {}),
    ...(kind === "duty" ? { reps: Math.max(1, Math.round(Number(p.reps) || 0)) } : {}),
  };
});

/** Owner/admin: edit prices, both prize tables, pity, on/off and the launch window. Stored in dojos.rules.gacha. */
export async function saveGacha(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!isAdmin(d.me)) return { error: "Only the owner and admins change the gacha." };
  let table: GachaPrize[], freeTable: GachaPrize[];
  try { table = cleanTable(JSON.parse(str(f, "table"))); freeTable = cleanTable(JSON.parse(str(f, "freeTable"))); } catch { return { error: "The prize table could not be read." }; }
  const cost = Math.round(Number(str(f, "cost")));
  const problem = tableProblem(table, cost) ?? (freeTable.length ? tableProblem(freeTable, cost) : null);
  if (problem) return { error: problem };
  const bundle = { count: Math.max(2, Math.min(20, Math.round(Number(str(f, "bundleCount")) || 5))), price: Math.max(1, Math.round(Number(str(f, "bundlePrice")) || 45)) };
  const pity: GachaPity = {
    enabled: f.get("pityOn") === "on", show: f.get("pityShow") === "on",
    rareEvery: Math.round(Number(str(f, "rareEvery"))), epicSoftFrom: Math.round(Number(str(f, "epicSoftFrom"))),
    epicStep: Number(str(f, "epicStep")) / 100, epicHard: Math.round(Number(str(f, "epicHard"))),
  };
  const pp = pityProblem(pity);
  if (pp) return { error: pp };
  const launchOn = str(f, "launchOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(launchOn)) return { error: "Pick a launch date." };
  const popupDays = Math.max(0, Math.min(60, Math.round(Number(str(f, "popupDays")) || 0)));
  const next: GachaRules = {
    version: 2, enabled: f.get("enabled") === "on", cost, bundle, pity, minBalance: cost, launchOn, popupDays, table,
    free: { enabled: f.get("freeOn") === "on", table: freeTable.length ? freeTable : GACHA_DEFAULTS.free.table },
  };
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const { error } = await svc.from("dojos").update({ rules: { ...raw, gacha: next } }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Gacha saved." };
}

/** Owner/admin: back to the default v2 tables. */
export async function resetGacha(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return;
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const old = (raw.gacha ?? {}) as Partial<GachaRules>;
  await svc.from("dojos").update({ rules: { ...raw, gacha: { ...GACHA_DEFAULTS, launchOn: old.launchOn ?? GACHA_DEFAULTS.launchOn, enabled: old.enabled ?? true } } }).eq("id", d.dojo.id);
  revalidatePath(`/d/${dojo}`, "layout");
}
