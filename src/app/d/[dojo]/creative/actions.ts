"use server";
/**
 * Skins, Creative quests and creator royalties (Sò, 2026-12-08; SQL 30). Permissions are checked here, then rows
 * are written with the service key. Creative quests are posted only by the owner or an admin (L1/L2), who also
 * review the artwork and publish it to the market.
 */
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { archiveEntry, archiveEntryById, waitingForArchive } from "@/lib/creativeArchive";
import { driveConfigured } from "@/lib/gdrive";
import { notify } from "@/lib/push";
import { balances, fmtNum, isAdmin, loadDojo, type DojoData } from "@/lib/data";
import { EXT_MIME, checkArtwork, fmtBytes, isSkinType, nameColorProblems, royaltySplit, skinRules, skinSpec, themeProblems, THEME_TOKENS, type ThemeMeta } from "@/lib/engine/skins";
import { ownsSkin } from "@/lib/skinData";
import { supabaseService } from "@/lib/supabase/server";

type S = { error?: string; ok?: string; receipt?: { name: string; quest: string; type: string; file?: string; at: string; pending: number; max: number } };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const NEED_SQL = "Run SQL 30 (skins and creative quests) in Supabase first.";
const sqlErr = (m: string) => (/creative_submissions|skin_type|asset_path|equipped|creator_|royalty|invalid input value for enum/.test(m) ? NEED_SQL : m);
/** Most entries a member can have waiting for review on one quest. */
const MAX_PENDING = 3;

async function ctx(dojo: string): Promise<{ d: DojoData; memberId: string; profileId: string } | { error: string }> {
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !d.me?.memberId) return { error: "Sign in as a member first." };
  return { d, memberId: d.me.memberId, profileId: d.me.profileId };
}
const refresh = (dojo: string) => revalidatePath(`/d/${dojo}`, "layout");
const rulesOf = (d: DojoData) => skinRules((d.rules as { skins?: Partial<{ creatorShare: number; enabled: boolean }> }).skins);

async function notifyMember(d: DojoData, memberId: string, title: string, body: string, link: string) {
  const pid = d.members.find((m) => m.id === memberId)?.profileId;
  if (pid) await notify(supabaseService(), { dojo_id: d.dojo.id, profile_id: pid, title, body, link });
}
async function notifyAdmins(d: DojoData, title: string, body: string, link: string) {
  const rows = d.members.filter((m) => !m.isBank && m.profileId && (m.role === "owner" || m.role === "admin")).map((m) => ({ dojo_id: d.dojo.id, profile_id: m.profileId, title, body, link }));
  if (rows.length) await notify(supabaseService(), rows);
}

/** Run after the response so Drive uploads never slow down a tap. */
function later(fn: () => Promise<unknown>) {
  try { after(fn); } catch { void fn(); }
}

// ───────────── Creative quests ─────────────

/** Owner/admin post a Creative quest: one skin type, a reward per approved entry, an optional closing day. */
export async function postCreativeQuest(_: unknown, f: FormData): Promise<S> {
  const c = await ctx(str(f, "dojo"));
  if ("error" in c) return c;
  const { d } = c;
  if (!isAdmin(d.me)) return { error: "Only the owner or an admin can post Creative quests." };
  const type = str(f, "skinType");
  if (!isSkinType(type)) return { error: "Pick what kind of skin the quest asks for." };
  const title = str(f, "title").slice(0, 120);
  if (!title) return { error: "Give the quest a title." };
  const reward = Math.round(Number(str(f, "reward")));
  if (!(reward > 0)) return { error: "Set a reward of at least 1 for each approved entry." };
  const closes = str(f, "closesOn");
  if (closes && !/^\d{4}-\d{2}-\d{2}$/.test(closes)) return { error: "Closing day must be a date." };
  const { error } = await supabaseService().from("tasks").insert({
    dojo_id: d.dojo.id, title, description: str(f, "description").slice(0, 2000) || null, reward, category: "creative", subtype: type,
    repeatable: true, active: true, posted_as: "club", poster_member: c.memberId, approval: "approved", created_by: c.profileId, event_on: closes || null,
  });
  if (error) return { error: sqlErr(error.message) };
  refresh(str(f, "dojo"));
  return { ok: `Posted “${title}”. Members can send ${skinSpec(type)!.label.toLowerCase()} entries now.` };
}

/** A member sends artwork (or colours) to a Creative quest. Checked against the spec before it is accepted. */
export async function submitArtwork(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  const { d, memberId } = c;
  const t = d.tasks.find((x) => x.id === str(f, "task") && x.category === "creative" && x.active && x.approval === "approved");
  if (!t) return { error: "That Creative quest is closed." };
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  if (t.eventOn && today > t.eventOn) return { error: `This quest closed on ${t.eventOn}.` };
  const type = t.subtype ?? "";
  const spec = skinSpec(type);
  if (!spec || !isSkinType(type)) return { error: "This quest has no skin type." };
  const name = str(f, "name").slice(0, 60);
  if (!name) return { error: "Name your skin." };
  const priceRaw = str(f, "price");
  const price = priceRaw ? Math.round(Number(priceRaw)) : null;
  if (price != null && !(price >= 0)) return { error: "Suggested price must be 0 or more." };
  const svc = supabaseService();
  const { data: mine, error: me } = await svc.from("creative_submissions").select("id").eq("task_id", t.id).eq("member_id", memberId).eq("status", "pending");
  if (me) return { error: sqlErr(me.message) };
  if ((mine?.length ?? 0) >= MAX_PENDING) return { error: `You have ${MAX_PENDING} entries waiting for review on this quest. Wait for a decision or withdraw one.` };

  const row: Record<string, unknown> = { dojo_id: d.dojo.id, task_id: t.id, member_id: memberId, product: "skin", skin_type: type, name, description: str(f, "description").slice(0, 300) || null, suggested_price: price };
  if (spec.input === "file") {
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Attach your artwork file." };
    if (file.size > 6 * 1024 * 1024) return { error: "That file is far too big." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { problems, info } = checkArtwork(type, file.name, bytes);
    if (problems.length) return { error: `The file doesn't meet the spec: ${problems.join(" ")}` };
    const path = `${d.dojo.id}/${t.id}/${memberId}-${Date.now()}.${info!.format}`;
    const { error } = await svc.storage.from("creative").upload(path, bytes, { contentType: EXT_MIME[info!.format], upsert: false });
    if (error) return { error: /not found/i.test(error.message) ? NEED_SQL : error.message };
    Object.assign(row, { file_path: path, file_info: { format: info!.format, width: info!.width, height: info!.height, bytes: bytes.length, original: file.name } });
  } else if (type === "theme") {
    const colors = Object.fromEntries(THEME_TOKENS.map((tok) => [tok.key, str(f, `c_${tok.key}`).toLowerCase()]));
    const meta = { mode: str(f, "mode") === "dark" ? "dark" : "light", colors } as ThemeMeta;
    const p = themeProblems(meta);
    if (p.length) return { error: p.join(" ") };
    row.meta = meta;
  } else {
    const colors = [str(f, "n1"), str(f, "n2"), str(f, "n3")].filter(Boolean).map((x) => x.toLowerCase());
    const p = nameColorProblems(colors);
    if (p.length) return { error: p.join(" ") };
    row.meta = { colors };
  }
  const { error } = await svc.from("creative_submissions").insert(row);
  if (error) return { error: sqlErr(error.message) };
  await notifyAdmins(d, "Creative entry to review", `${d.members.find((m) => m.id === memberId)?.name}: ${name} (${spec.label}) for “${t.title}”`, `/d/${dojo}/creative#review`);
  refresh(dojo);
  const fi = row.file_info as { format: string; width: number; height: number; bytes: number } | undefined;
  const at = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
  return { ok: `Sent “${name}”. The owner or an admin will review it.`, receipt: { name, quest: t.title, type: spec.label, file: fi ? `${fi.format.toUpperCase()}, ${fi.width} × ${fi.height} px, ${fmtBytes(fi.bytes)}` : undefined, at, pending: (mine?.length ?? 0) + 1, max: MAX_PENDING } };
}

export async function withdrawSubmission(f: FormData) {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return;
  const svc = supabaseService();
  const { data: s } = await svc.from("creative_submissions").select("id, file_path").eq("id", str(f, "id")).eq("member_id", c.memberId).eq("status", "pending").maybeSingle();
  if (!s) return;
  await svc.from("creative_submissions").update({ status: "withdrawn" }).eq("id", s.id);
  // With Google Drive connected the file moves to the owner's Drive archive; without it, it is deleted as before.
  if (driveConfigured()) later(() => archiveEntryById(c.d, s.id));
  else if (s.file_path) await svc.storage.from("creative").remove([s.file_path]);
  refresh(dojo);
}

/** Owner/admin approve (pays the quest reward from the Central Bank) or reject an entry. */
export async function reviewSubmission(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  const { d } = c;
  if (!isAdmin(d.me)) return { error: "Only the owner or an admin reviews Creative entries." };
  const approve = str(f, "decision") === "approve";
  const svc = supabaseService();
  const { data: s, error: se } = await svc.from("creative_submissions").select("*").eq("id", str(f, "id")).eq("dojo_id", d.dojo.id).maybeSingle();
  if (se) return { error: sqlErr(se.message) };
  if (!s || s.status !== "pending") return { error: "That entry was already reviewed." };
  if (s.member_id === c.memberId) return { error: "Someone else reviews your own entry." };
  const note = str(f, "note").slice(0, 300) || null;
  if (!approve && !note) return { error: "Say why it isn't accepted, so the creator can fix it." };
  const { data: upd, error } = await svc.from("creative_submissions").update({ status: approve ? "approved" : "rejected", review_note: note, reviewed_by: c.profileId, reviewed_at: new Date().toISOString() }).eq("id", s.id).eq("status", "pending").select("id");
  if (error) return { error: error.message };
  if (!upd?.length) return { error: "That entry was already reviewed." };
  const t = d.tasks.find((x) => x.id === s.task_id);
  if (approve && t) {
    const bank = d.members.find((m) => m.isBank);
    const { error: le } = await svc.from("ledger").insert({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: s.member_id, amount: t.reward, kind: "grant", memo: `Quest · ${t.title} · ${s.name}`, created_by: c.profileId });
    if (le) return { error: `Approved, but the reward couldn't be paid (${le.message}).` };
    // Recorded as a confirmed quest so it counts for quest stats and achievements.
    await svc.from("task_claims").insert({ dojo_id: d.dojo.id, task_id: t.id, member_id: s.member_id, status: "approved", note: s.name, done_at: s.created_at, decided_by: c.profileId, decided_at: new Date().toISOString() });
  }
  if (!approve) later(() => archiveEntryById(d, s.id));
  await notifyMember(d, s.member_id, approve ? `Artwork approved${t ? `: +${fmtNum(t.reward)} ${d.dojo.currency}` : ""}` : "Artwork not accepted", approve ? `${s.name} will go to the market soon. You earn a share of every sale.` : `${s.name}: ${note}`, `/d/${dojo}/creative`);
  refresh(dojo);
  return { ok: approve ? `Approved “${s.name}”${t ? ` and paid ${fmtNum(t.reward)} ${d.dojo.currency}` : ""}. Set a price to publish it.` : `Sent back “${s.name}” with your note.` };
}

/** Owner/admin publish an approved entry as a market skin. The art moves to the public bucket; the creator gets one free. */
export async function publishSkin(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  const { d } = c;
  if (!isAdmin(d.me)) return { error: "Only the owner or an admin publishes skins." };
  const svc = supabaseService();
  const { data: s, error: se } = await svc.from("creative_submissions").select("*").eq("id", str(f, "id")).eq("dojo_id", d.dojo.id).maybeSingle();
  if (se) return { error: sqlErr(se.message) };
  if (!s || s.status !== "approved") return { error: "Only approved entries can be published." };
  if (s.shop_item_id) return { error: "That skin is already in the market." };
  const price = Math.round(Number(str(f, "price")));
  if (!(price >= 0) || str(f, "price") === "") return { error: "Set a price (0 or more)." };
  const name = (str(f, "name") || s.name).slice(0, 60);
  let asset: string | null = null;
  if (s.file_path) {
    const { data: blob, error: de } = await svc.storage.from("creative").download(s.file_path);
    if (de || !blob) return { error: `Couldn't read the artwork (${de?.message ?? "missing"}).` };
    const ext = String(s.file_info?.format ?? s.file_path.split(".").pop());
    asset = `${d.dojo.id}/${s.skin_type}/${s.id}.${ext}`;
    const { error: ue } = await svc.storage.from("skins").upload(asset, blob, { contentType: EXT_MIME[ext] ?? blob.type, upsert: true, cacheControl: "31536000" });
    if (ue) return { error: /not found/i.test(ue.message) ? NEED_SQL : ue.message };
  }
  const { data: item, error } = await svc.from("shop_items").insert({
    dojo_id: d.dojo.id, category: "skin", name, description: (str(f, "description") || s.description || "").slice(0, 300) || null, price, unit: "one per member",
    active: true, sort: 1000, skin_type: s.skin_type, asset_path: asset, meta: s.meta ?? {}, creator_member_id: s.member_id, submission_id: s.id,
  }).select("id").single();
  if (error) return { error: sqlErr(error.message) };
  await svc.from("creative_submissions").update({ shop_item_id: item.id }).eq("id", s.id);
  later(() => archiveEntryById(d, s.id)); // the market copy is in "skins"; the original goes to Drive
  await svc.from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: s.member_id, shop_item_id: item.id, item_name: name, category: "skin", qty: 1, reason: "Creator copy", created_by: c.profileId });
  const share = rulesOf(d).creatorShare;
  await notifyMember(d, s.member_id, `Your skin is in the market: ${name}`, `You earn ${Math.round(share * 100)}% of every sale. Your own copy is in your locker.`, `/d/${dojo}/shop#skins`);
  refresh(dojo);
  return { ok: `“${name}” is in the market for ${fmtNum(price)} ${d.dojo.currency}.` };
}

/** Owner/admin edit a skin's price, name, visibility or creator share (empty = club default). */
export async function updateSkin(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  const { d } = c;
  if (!isAdmin(d.me)) return { error: "Only the owner or an admin edits skins." };
  const s = d.skins.find((x) => x.id === str(f, "id"));
  if (!s) return { error: "Skin not found." };
  const price = str(f, "price") === "" ? null : Math.round(Number(str(f, "price")));
  if (price != null && !(price >= 0)) return { error: "Price must be 0 or more (or empty to stop selling)." };
  const shareRaw = str(f, "share");
  const share = shareRaw === "" ? null : Number(shareRaw) / 100;
  if (share != null && !(share >= 0 && share <= 1)) return { error: "Creator share is a % from 0 to 100." };
  const { error } = await supabaseService().from("shop_items").update({
    name: (str(f, "name") || s.name).slice(0, 60), description: str(f, "description").slice(0, 300) || null, price, active: f.get("active") === "on", creator_share: share,
  }).eq("id", s.id).eq("category", "skin");
  if (error) return { error: sqlErr(error.message) };
  refresh(dojo);
  return { ok: "Saved." };
}

// ───────────── buying and equipping ─────────────

/** Buy a skin: one per member. The buyer pays the bank; the bank pays the creator their share. */
export async function buySkin(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  const { d, memberId, profileId } = c;
  const s = d.skins.find((x) => x.id === str(f, "id") && x.active);
  if (!s || s.price == null) return { error: "That skin isn't for sale." };
  if (ownsSkin(d, memberId, s.id)) return { error: "You already own this skin." };
  const have = balances(d).get(memberId) ?? 0;
  if (s.price > have) return { error: `It costs ${fmtNum(s.price)} ${d.dojo.currency}; you have ${fmtNum(have)}.` };
  const svc = supabaseService();
  const bank = d.members.find((m) => m.isBank);
  const line = { item_id: s.id, name: s.name, qty: 1, price: s.price };
  const { data: order, error } = await svc.from("orders").insert({ dojo_id: d.dojo.id, member_id: memberId, lines: [line], total: s.price, status: "approved", decided_at: new Date().toISOString(), note: "skin" }).select("id").single();
  if (error) return { error: error.message };
  const split = royaltySplit(s.price, s.creatorShare ?? rulesOf(d).creatorShare, s.creatorId === memberId);
  const rows: Record<string, unknown>[] = [];
  if (s.price > 0) rows.push({ dojo_id: d.dojo.id, from_member: memberId, to_member: bank?.id ?? null, amount: s.price, kind: "purchase", order_id: order.id, memo: `Skin · ${s.name}`, created_by: profileId });
  if (split.creator > 0 && s.creatorId) rows.push({ dojo_id: d.dojo.id, from_member: bank?.id ?? null, to_member: s.creatorId, amount: split.creator, kind: "royalty", order_id: order.id, memo: `Royalty · ${s.name}`, created_by: profileId });
  if (rows.length) {
    const { error: le } = await svc.from("ledger").insert(rows);
    if (le) { await svc.from("orders").delete().eq("id", order.id); return { error: sqlErr(le.message) }; }
  }
  const { error: ie } = await svc.from("inventory_moves").insert({ dojo_id: d.dojo.id, member_id: memberId, shop_item_id: s.id, item_name: s.name, category: "skin", qty: 1, reason: "Bought", order_id: order.id, created_by: profileId });
  if (ie) return { error: `Paid, but the skin couldn't be added (${ie.message}). Tell an admin.` };
  if (split.creator > 0 && s.creatorId) await notifyMember(d, s.creatorId, `Royalty +${fmtNum(split.creator)} ${d.dojo.currency}`, `Someone bought your skin “${s.name}”.`, `/d/${dojo}/wallet`);
  refresh(dojo);
  return { ok: `Bought “${s.name}”. Equip it in your locker.` };
}

/** Wear (or take off) a skin you own. One per slot. */
export async function equipSkin(f: FormData) {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return;
  const { d, memberId } = c;
  const slot = str(f, "slot");
  if (!isSkinType(slot)) return;
  const id = str(f, "id");
  if (id && (!ownsSkin(d, memberId, id) || d.skins.find((s) => s.id === id)?.skinType !== slot)) return;
  const cur = { ...(d.members.find((m) => m.id === memberId)?.equipped ?? {}) };
  if (id) cur[slot] = id; else delete cur[slot];
  await supabaseService().from("members").update({ equipped: cur }).eq("id", memberId);
  refresh(dojo);
}

// ───────────── Google Drive archive ─────────────

/** Owner/admin: move reviewed entries whose original is still in Supabase to the Drive archive (20 per tap). */
export async function archiveReviewed(_: unknown, f: FormData): Promise<S> {
  const dojo = str(f, "dojo");
  const c = await ctx(dojo);
  if ("error" in c) return c;
  if (!isAdmin(c.d.me)) return { error: "Only the owner or an admin moves files to Drive." };
  if (!driveConfigured()) return { error: "Google Drive isn't connected yet (Vercel settings GOOGLE_DRIVE_*)." };
  const rows = (await waitingForArchive(c.d)).slice(0, 20);
  let moved = 0, missing = 0;
  try {
    for (const r of rows) {
      const res = await archiveEntry(c.d, r);
      if (res === "moved") moved++;
      else if (res === "missing") missing++;
    }
  } catch (e) {
    refresh(dojo);
    return { error: `Moved ${moved}, then Google Drive refused: ${e instanceof Error ? e.message : String(e)}` };
  }
  refresh(dojo);
  const left = (await waitingForArchive(c.d)).length;
  return { ok: `Moved ${moved} file${moved === 1 ? "" : "s"} to Drive${missing ? ` (${missing} had no file left)` : ""}.${left ? ` ${left} still to move: tap again.` : ""}` };
}
