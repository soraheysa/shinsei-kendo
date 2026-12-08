"use server";
/**
 * Daily gacha (Sò, 2026-12-08; SQL 29). Checks here, then writes with the service key
 * (gacha_pulls is read-only to members under RLS). The pull row goes in first: its unique
 * (member, day) key is what stops a second pull on the same club day, even on a double tap.
 */
import { randomInt } from "node:crypto";
const rnd = () => randomInt(0, 1_000_000_000) / 1_000_000_000;
import { revalidatePath } from "next/cache";
import { balances, fmtNum, isAdmin, isListed, loadDojo } from "@/lib/data";
import { GACHA_DEFAULTS, draw, payoutOf, pickItem, tableProblem, worstCase, type GachaPrize, type GachaRules } from "@/lib/engine/gacha";
import { clubToday } from "@/lib/engine/semester";
import { rulesOf } from "@/lib/gachaData";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string; prize?: { key: string; label: string; icon: string; net: number; payout: number; item?: string } };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function pullGacha(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a club member first." };
  const me = d.me.memberId;
  const self = d.members.find((m) => m.id === me);
  if (!self || !isListed(self)) return { error: "Only active club members can pull." };
  const r = rulesOf(d);
  if (!r.enabled) return { error: "The gacha is switched off." };
  const cur = d.dojo.currency;
  const need = Math.max(r.minBalance, worstCase(r.table, r.cost));
  const have = balances(d).get(me) ?? 0;
  if (have < need) return { error: `You need at least ${fmtNum(need)} ${cur} to pull (you have ${fmtNum(have)}).` };
  const bank = d.members.find((m) => m.isBank);
  if (!bank) return { error: "The club bank account is missing." };

  const prize = draw(r.table, rnd());
  // Buffs and nerfs go to shiaisha players (bogu); anyone else gets the item's SHC value (Sò, 2026-12-08).
  const usesItems = !!d.me.bogu;
  const item = prize.kind === "item" && usesItems ? pickItem(prize, rnd()) : null;
  const qty = prize.qty ?? 1;
  const payout = payoutOf(prize, usesItems);
  const net = payout - r.cost + (item ? prize.value ?? 0 : 0);
  const today = clubToday();
  const svc = supabaseService();
  const { data: pull, error } = await svc.from("gacha_pulls").insert({
    dojo_id: d.dojo.id, member_id: me, pulled_on: today, prize_key: prize.key, prize_label: prize.label, kind: item ? "item" : "shc",
    cost: r.cost, net, payout, item: item ? { name: item.name, category: item.category, qty } : null,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return { error: "You've already pulled today. Come back after midnight (Vietnam time)." };
    if (error.code === "42P01" || /gacha_pulls/.test(error.message)) return { error: "The gacha isn't set up yet (SQL 29 needs to run)." };
    return { error: error.message };
  }
  const by = d.me.profileId;
  const rows = [
    { dojo_id: d.dojo.id, from_member: me, to_member: bank.id, amount: r.cost, kind: "gacha", memo: "Daily gacha ticket", created_by: by },
    ...(payout > 0 ? [{ dojo_id: d.dojo.id, from_member: bank.id, to_member: me, amount: payout, kind: "gacha", memo: `Daily gacha prize · ${prize.label}${prize.kind === "item" ? " (paid in SHC)" : ""}`, created_by: by }] : []),
    ...(payout < 0 ? [{ dojo_id: d.dojo.id, from_member: me, to_member: bank.id, amount: -payout, kind: "gacha", memo: `Daily gacha · ${prize.label}`, created_by: by }] : []),
  ];
  const { error: le } = await svc.from("ledger").insert(rows);
  if (le) { await svc.from("gacha_pulls").delete().eq("id", pull.id); return { error: le.message }; }
  if (item) {
    const shop = d.shop.find((x) => x.name === item.name && x.category === item.category);
    await svc.from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: me, shop_item_id: item.shopItemId ?? shop?.id ?? null, item_name: item.name, category: item.category, qty, reason: "Daily gacha", created_by: by });
  }
  revalidatePath(`/d/${dojo}`, "layout");
  const ok = item
    ? `${prize.icon} ${prize.label}: ${qty > 1 ? `${qty} × ` : ""}${item.name} is in your inventory.`
    : prize.kind === "item"
      ? `${prize.icon} ${prize.label}: worth ${fmtNum(payout)} ${cur}, paid to your wallet.`
      : net > 0 ? `${prize.icon} ${prize.label}! +${fmtNum(payout)} ${cur} (net +${fmtNum(net)})`
      : net === 0 ? `${prize.icon} ${prize.label}: your ticket back.`
      : `${prize.icon} ${prize.label}: ${payout < 0 ? `${fmtNum(payout)} ${cur} more` : payout > 0 ? `${fmtNum(payout)} ${cur} back` : "nothing this time"} (net ${fmtNum(net)}).`;
  return { ok, prize: { key: prize.key, label: prize.label, icon: prize.icon, net, payout, item: item?.name } };
}

/** Owner/admin: edit the ticket price, the prize table, on/off and the launch window. Stored in dojos.rules.gacha. */
export async function saveGacha(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me) return { error: "Sign in first." };
  if (!isAdmin(d.me)) return { error: "Only the owner and admins change the gacha." };
  let table: GachaPrize[];
  try { table = JSON.parse(str(f, "table")); } catch { return { error: "The prize table could not be read." }; }
  table = table.map((p) => ({
    key: String(p.key), label: String(p.label ?? "").slice(0, 40), icon: String(p.icon ?? "").slice(0, 8), kind: p.kind === "item" ? "item" : "shc",
    weight: Number(p.weight), prize: p.kind === "item" ? 0 : Math.round(Number(p.prize) || 0),
    ...(p.kind === "item" ? { items: (p.items ?? []).map((i) => ({ name: String(i.name ?? "").slice(0, 60), category: i.category === "nerf" ? "nerf" : i.category === "buff" ? "buff" : String(i.category ?? "item"), shopItemId: i.shopItemId ?? null })), qty: Math.max(1, Math.round(Number(p.qty) || 1)), value: Math.round(Number(p.value) || 0) } : {}),
  }));
  const cost = Math.round(Number(str(f, "cost")));
  const problem = tableProblem(table, cost);
  if (problem) return { error: problem };
  const launchOn = str(f, "launchOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(launchOn)) return { error: "Pick a launch date." };
  const popupDays = Math.max(0, Math.min(60, Math.round(Number(str(f, "popupDays")) || 0)));
  const next: GachaRules = { enabled: f.get("enabled") === "on", cost, minBalance: worstCase(table, cost), launchOn, popupDays, table };
  const svc = supabaseService();
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = (row?.rules ?? {}) as Record<string, unknown>;
  const { error } = await svc.from("dojos").update({ rules: { ...raw, gacha: next } }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: "Gacha saved." };
}

/** Owner/admin: back to the Standard table approved by Sò. */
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
