// Server only: uses the service key.
import { supabaseService } from "@/lib/supabase/server";

export interface DirectoryRow { memberId: string; email: string | null; linked: boolean; memberType: string | null; joinedAt: string | null }

/** Emails and sign-up info for every member. Service key: call only after an owner/admin check. */
export async function loadDirectory(dojoId: string): Promise<Map<string, DirectoryRow>> {
  const svc = supabaseService();
  const [{ data: members }, { data: regs }] = await Promise.all([
    svc.from("members").select("id, profile_id, invite_email, created_at").eq("dojo_id", dojoId),
    svc.from("registrations").select("member_id, member_type, email").eq("dojo_id", dojoId).not("member_id", "is", null),
  ]);
  const ids = (members ?? []).map((m) => m.profile_id).filter(Boolean) as string[];
  const { data: profiles } = ids.length ? await svc.from("profiles").select("id, email").in("id", ids) : { data: [] as { id: string; email: string | null }[] };
  const emailOf = new Map((profiles ?? []).map((p) => [p.id, p.email as string | null]));
  const regOf = new Map((regs ?? []).map((r) => [r.member_id as string, r]));
  const out = new Map<string, DirectoryRow>();
  for (const m of members ?? []) {
    const r = regOf.get(m.id);
    out.set(m.id, {
      memberId: m.id,
      email: (m.profile_id ? emailOf.get(m.profile_id) : null) ?? m.invite_email ?? r?.email ?? null,
      linked: Boolean(m.profile_id),
      memberType: r?.member_type ?? null,
      joinedAt: m.created_at ?? null,
    });
  }
  return out;
}
