import { isAdmin, loadDojo } from "@/lib/data";
import { EXT_MIME } from "@/lib/engine/skins";
import { driveConfigured, driveDownload } from "@/lib/gdrive";
import { supabaseService } from "@/lib/supabase/server";

/**
 * A Creative entry archived on Google Drive (lib/creativeArchive.ts), streamed through the app so admins and the
 * creator can still see it without access to the owner's Drive. Same people who could see it before: owner/admin
 * or the member who sent it.
 */
export async function GET(_: Request, { params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  const me = d?.me?.memberId;
  if (!d || d.mode !== "live" || !me) return new Response("Not found", { status: 404 });
  const { data: s } = await supabaseService().from("creative_submissions").select("member_id, file_info").eq("id", id).eq("dojo_id", d.dojo.id).maybeSingle();
  const driveId = (s?.file_info as { drive?: { id?: string } } | null)?.drive?.id;
  if (!s || !driveId || !driveConfigured() || (s.member_id !== me && !isAdmin(d.me))) return new Response("Not found", { status: 404 });
  try {
    const res = await driveDownload(driveId);
    const fmt = (s.file_info as { format?: string }).format ?? "";
    return new Response(res.body, {
      headers: {
        "Content-Type": EXT_MIME[fmt] ?? res.headers.get("content-type") ?? "application/octet-stream",
        "Cache-Control": "private, max-age=86400",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Couldn't reach Google Drive", { status: 502 });
  }
}
