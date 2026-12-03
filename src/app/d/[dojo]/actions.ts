"use server";
/**
 * All writes go through these server actions. Row Level Security in Postgres
 * is the real guard; these add business validation and SHC settlement.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { balances, loadDojo } from "@/lib/data";
import { replay } from "@/lib/engine/replay";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}

export async function recordMatch(_: unknown, f: FormData): Promise<{ error?: string }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const red = str(f, "red"), white = str(f, "white");
  if (!red || !white || red === white) return { error: "Pick two different players." };
  const redMarks = JSON.parse(str(f, "redMarks") || "[]") as string[];
  const whiteMarks = JSON.parse(str(f, "whiteMarks") || "[]") as string[];
  if (redMarks.length > 2 || whiteMarks.length > 2) return { error: "A sanbon shobu bout has at most 2 ippon per side." };
  const bet = Number(str(f, "bet") || 0);
  const bal = balances(d);
  if (bet < 0 || !Number.isInteger(bet)) return { error: "Stake must be a whole number." };
  if (bet > 0 && (bet > (bal.get(red) ?? 0) || bet > (bal.get(white) ?? 0)))
    return { error: `Both players need at least ${bet} ${d.dojo.currency} to stake it.` };
  const dur = str(f, "duration");
  const sb = await supabaseServer();
  const { data: season } = await sb.from("seasons").select("id").eq("dojo_id", d.dojo.id).eq("is_active", true).maybeSingle();
  const { error } = await sb.from("matches").insert({
    dojo_id: d.dojo.id, season_id: season?.id ?? null,
    played_on: str(f, "playedOn") || new Date().toISOString().slice(0, 10),
    seq: Date.now() % 2_000_000_000,
    red_id: red, white_id: white, red_marks: redMarks, white_marks: whiteMarks,
    duration_sec: dur ? Number(dur) : null, encho: f.get("encho") === "on", bet,
    notes: str(f, "notes") || null, recorded_by: d.me.profileId, status: "pending",
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}/shiai`);
  redirect(`/d/${dojo}/shiai`);
}

/** Confirm via RPC (opponent or official), then settle the SHC stake. */
export async function confirmMatch(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const sb = await supabaseServer();
  const { error } = await sb.rpc("confirm_match", { p_match: id });
  if (error) throw new Error(error.message);
  await settleShc(dojo, id);
  revalidatePath(`/d/${dojo}`, "layout");
}

async function settleShc(dojo: string, matchId: string) {
  const svc = supabaseService();
  const { data: m } = await svc.from("matches").select("*").eq("id", matchId).single();
  if (!m || m.shc_settled || !m.bet) {
    await svc.from("matches").update({ shc_settled: true }).eq("id", matchId);
    return;
  }
  const d = await loadDojo(dojo);
  if (!d) return;
  const players = d.members.filter((x) => !x.isBank).map((x) => ({ id: x.id, name: x.name, startShc: 0, startRating: x.startRating ?? undefined }));
  const matches = d.matches.some((x) => x.id === matchId)
    ? d.matches
    : [...d.matches, { id: m.id, playedOn: m.played_on, seq: m.seq, red: m.red_id, white: m.white_id, redMarks: m.red_marks, whiteMarks: m.white_marks, durationSec: m.duration_sec, encho: m.encho, bet: m.bet }];
  const table = replay(players, matches, d.rules);
  const line = table.get(m.red_id)?.history.find((h) => h.matchId === matchId);
  const delta = line?.shcDelta ?? 0;
  if (delta !== 0) {
    const [from, to] = delta > 0 ? [m.white_id, m.red_id] : [m.red_id, m.white_id];
    await svc.from("ledger").insert({ dojo_id: m.dojo_id, from_member: from, to_member: to, amount: Math.abs(delta), kind: "match", match_id: matchId, memo: "Shiai stake settlement" });
  }
  await svc.from("matches").update({ shc_settled: true }).eq("id", matchId);
}

export async function voidMatch(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id");
  const sb = await supabaseServer();
  const { error } = await sb.from("matches").update({ status: "void" }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}/shiai`);
}

export async function placeOrder(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "You need to be a signed-in member." };
  const cart = JSON.parse(str(f, "cart") || "{}") as Record<string, number>;
  const lines = Object.entries(cart)
    .filter(([, q]) => q > 0)
    .map(([itemId, qty]) => {
      const it = d.shop.find((s) => s.id === itemId);
      return it && it.price != null ? { item_id: it.id, name: it.name, qty, price: it.price } : null;
    });
  if (!lines.length || lines.some((l) => !l)) return { error: "Your cart is empty or has an item without a price." };
  const total = lines.reduce((s, l) => s + l!.qty * l!.price, 0);
  const have = balances(d).get(d.me.memberId) ?? 0;
  if (total > have) return { error: `That costs ${total} ${d.dojo.currency}; you have ${have}.` };
  const sb = await supabaseServer();
  const { error } = await sb.from("orders").insert({
    dojo_id: d.dojo.id, member_id: d.me.memberId, target_member_id: str(f, "target") || null,
    lines, total, note: str(f, "note") || null, status: "pending",
  });
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}/shop`);
  return { ok: true };
}

export async function decideOrder(f: FormData) {
  const dojo = str(f, "dojo"), id = str(f, "id"), decision = str(f, "decision");
  const d = await loadDojo(dojo);
  if (!d?.me) throw new Error("Not signed in");
  const sb = await supabaseServer();
  const order = d.orders.find((o) => o.id === id);
  if (!order || order.status !== "pending") throw new Error("Order is not pending");
  if (decision === "approve") {
    const bank = d.members.find((m) => m.isBank);
    const have = balances(d).get(order.memberId) ?? 0;
    if (order.total > have) throw new Error("Member no longer has enough credit");
    if (order.total > 0) {
      const { error } = await sb.from("ledger").insert({ dojo_id: d.dojo.id, from_member: order.memberId, to_member: bank?.id ?? null, amount: order.total, kind: "purchase", order_id: order.id, memo: order.lines.map((l) => `${l.qty}× ${l.name}`).join(", "), created_by: d.me.profileId });
      if (error) throw new Error(error.message);
    }
  }
  await sb.from("orders").update({ status: decision === "approve" ? "approved" : "rejected", decided_by: d.me.profileId, decided_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/d/${dojo}`, "layout");
}

export async function grantShc(f: FormData) {
  const dojo = str(f, "dojo");
  const d = await loadDojo(dojo);
  if (!d?.me) throw new Error("Not signed in");
  const amount = Number(str(f, "amount"));
  const member = str(f, "member");
  const direction = str(f, "direction"); // grant | charge
  if (!member || !Number.isInteger(amount) || amount <= 0) throw new Error("Pick a member and a positive whole amount");
  const bank = d.members.find((m) => m.isBank);
  const sb = await supabaseServer();
  const row = direction === "charge"
    ? { from_member: member, to_member: bank?.id ?? null }
    : { from_member: bank?.id ?? null, to_member: member };
  const { error } = await sb.from("ledger").insert({ dojo_id: d.dojo.id, ...row, amount, kind: direction === "charge" ? "adjustment" : "grant", memo: str(f, "memo") || null, created_by: d.me.profileId });
  if (error) throw new Error(error.message);
  revalidatePath(`/d/${dojo}`, "layout");
}
