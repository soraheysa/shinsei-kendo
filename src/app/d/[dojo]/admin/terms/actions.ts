"use server";
import { revalidatePath } from "next/cache";
import { isAdmin, loadDojo } from "@/lib/data";
import { supabaseService } from "@/lib/supabase/server";

const MAX_MD = 200_000;
const s = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").replace(/\r\n/g, "\n").slice(0, max);

/** Save the Terms & Charter text into dojos.rules.terms (owner/admin). Blank = use the built-in copy. */
export async function saveTerms(_: unknown, f: FormData): Promise<{ error?: string; ok?: string }> {
  const dojo = s(f, "dojo", 80);
  const d = await loadDojo(dojo);
  if (!d || d.mode !== "live" || !isAdmin(d.me)) return { error: "Only the owner and admins can edit the Terms & Charter." };
  const reset = f.get("reset") === "1";
  const appMd = s(f, "appMd", MAX_MD + 1), charterMd = s(f, "charterMd", MAX_MD + 1);
  if (appMd.length > MAX_MD || charterMd.length > MAX_MD) return { error: "That text is too long (200,000 characters max per part)." };
  const terms = reset ? null : {
    appMd: appMd.trim(), charterMd: charterMd.trim(),
    meta: { title: s(f, "title", 200).trim(), titleVi: s(f, "titleVi", 200).trim(), version: s(f, "version", 40).trim(), status: s(f, "status", 60).trim(), effective: s(f, "effective", 120).trim() },
    updatedAt: new Date().toISOString(), updatedBy: d.me?.memberId ?? d.me?.email ?? "",
  };
  const svc = supabaseService(); // isAdmin checked above
  const { data: row } = await svc.from("dojos").select("rules").eq("id", d.dojo.id).single();
  const raw = { ...((row?.rules ?? {}) as Record<string, unknown>) };
  if (terms) raw.terms = terms; else delete raw.terms;
  const { error } = await svc.from("dojos").update({ rules: raw }).eq("id", d.dojo.id);
  if (error) return { error: error.message };
  revalidatePath(`/d/${dojo}`, "layout");
  return { ok: reset ? "Back to the built-in text." : "Saved. The Terms page shows it now." };
}
