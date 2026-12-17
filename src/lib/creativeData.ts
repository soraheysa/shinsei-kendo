import type { DojoData } from "./data";
import { isAdmin } from "./data";
import { supabaseService } from "./supabase/server";

export type Submission = {
  id: string; task_id: string | null; member_id: string; skin_type: string; name: string; description: string | null; file_path: string | null;
  file_info: { format?: string; width?: number; height?: number; bytes?: number; original?: string; drive?: { id: string; link: string | null; at: string } | null; gone?: boolean } | null; meta: Record<string, unknown> | null; suggested_price: number | null;
  status: string; review_note: string | null; reviewed_by?: string | null; reviewed_at?: string | null; shop_item_id: string | null; created_at: string; url?: string | null;
};

/**
 * Creative entries (SQL 30): owner/admin see all, members their own. Files come from the private bucket with
 * 30-minute links. `ready` is false until SQL 30 has run.
 */
export async function loadSubmissions(d: DojoData, opts: { status?: string } = {}): Promise<{ ready: boolean; subs: Submission[] }> {
  const me = d.me?.memberId;
  if (d.mode !== "live" || !me) return { ready: true, subs: [] };
  const svc = supabaseService();
  let q = svc.from("creative_submissions").select("*").eq("dojo_id", d.dojo.id).order("created_at", { ascending: false }).limit(200);
  if (!isAdmin(d.me)) q = q.eq("member_id", me);
  if (opts.status) q = q.eq("status", opts.status);
  const { data, error } = await q;
  if (error) return { ready: false, subs: [] };
  let subs = (data ?? []) as Submission[];
  // Archived to Google Drive (lib/creativeArchive.ts): shown through the app's own file route.
  subs = subs.map((s) => (s.file_info?.drive ? { ...s, url: `/d/${d.dojo.slug}/creative/file/${s.id}` } : s));
  const paths = subs.filter((s) => s.file_path && s.status !== "withdrawn" && !s.file_info?.drive && !s.file_info?.gone).map((s) => s.file_path!);
  if (paths.length) {
    const { data: signed } = await svc.storage.from("creative").createSignedUrls(paths, 1800);
    const byPath = new Map((signed ?? []).map((x) => [x.path, x.signedUrl]));
    subs = subs.map((s) => (s.url ? s : { ...s, url: s.file_path ? byPath.get(s.file_path) ?? null : null }));
  }
  return { ready: true, subs };
}
