/**
 * Creative entries on Google Drive (Sò, 2026-12-16): pending entries stay in the private Supabase bucket so review
 * is instant. Once an entry is sent back, withdrawn, or published to the market (its art is then in the public
 * "skins" bucket), the original file moves to the owner's Drive and is removed from Supabase. The Drive id is kept
 * in creative_submissions.file_info.drive (no SQL). If Drive is off or fails, the file simply stays in Supabase.
 */
import type { DojoData } from "./data";
import { archivePlan, type ArchivableEntry, EXT_MIME } from "./engine/skins";
import { driveConfigured, driveUpload } from "./gdrive";
import { supabaseService } from "./supabase/server";

type Row = ArchivableEntry & { id: string; member_id: string; file_info: Record<string, unknown> | null };

export async function archiveEntry(d: DojoData, s: Row): Promise<"moved" | "skipped" | "missing"> {
  if (!driveConfigured()) return "skipped";
  const m = d.members.find((x) => x.id === s.member_id);
  const plan = archivePlan(s as ArchivableEntry, m?.slug || m?.name || "member");
  if (!plan) return "skipped";
  const svc = supabaseService();
  const { data: blob, error } = await svc.storage.from("creative").download(s.file_path!);
  if (error || !blob) {
    // Withdrawn before the archive existed: the file was already deleted. Mark it so it isn't counted again.
    if (/not.?found|404/i.test(error?.message ?? "not found")) await svc.from("creative_submissions").update({ file_info: { ...(s.file_info ?? {}), gone: true } }).eq("id", s.id);
    return "missing";
  }
  const ext = String((s.file_info as { format?: string } | null)?.format ?? s.file_path!.split(".").pop());
  const f = await driveUpload(plan.subfolders, plan.name, EXT_MIME[ext] ?? blob.type ?? "application/octet-stream", blob);
  const info = { ...(s.file_info ?? {}), drive: { id: f.id, link: f.link, at: new Date().toISOString() } };
  const { error: ue } = await svc.from("creative_submissions").update({ file_info: info }).eq("id", s.id);
  if (ue) throw new Error(ue.message);
  await svc.storage.from("creative").remove([s.file_path!]);
  return "moved";
}

/** Archive one entry by id, swallowing errors (runs after the response; the file stays in Supabase on failure). */
export async function archiveEntryById(d: DojoData, id: string) {
  if (!driveConfigured()) return;
  try {
    const { data } = await supabaseService().from("creative_submissions").select("*").eq("id", id).maybeSingle();
    if (data) await archiveEntry(d, data as Row);
  } catch (e) {
    console.error("[drive archive]", id, e);
  }
}

/** Reviewed entries whose file is still in Supabase (for the admin "Move to Drive" button). */
export async function waitingForArchive(d: DojoData): Promise<Row[]> {
  const { data } = await supabaseService().from("creative_submissions").select("*").eq("dojo_id", d.dojo.id).in("status", ["approved", "rejected", "withdrawn"]).not("file_path", "is", null).limit(500);
  return ((data ?? []) as Row[]).filter((s) => archivePlan(s as ArchivableEntry, "x") && !(s.file_info as { gone?: boolean } | null)?.gone);
}
