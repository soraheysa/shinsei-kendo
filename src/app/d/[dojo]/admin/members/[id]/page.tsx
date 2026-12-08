import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, loadDojo } from "@/lib/data";
import { loadDirectory } from "@/lib/directory";
import { supabaseService } from "@/lib/supabase/server";
import { Notice } from "@/components/ui";
import { ProfileForm } from "../../../me/ProfileForm";
import { profileValues } from "../../../me/values";
import { PasswordAdmin } from "./PasswordAdmin";

export default async function EditMember({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isAdmin(d.me)) return <Notice tone="warn">Only the owner and admins can edit member records.</Notice>;
  const m = d.members.find((x) => x.id === id && !x.isBank);
  if (!m || d.mode !== "live") notFound();
  const e = (await loadDirectory(d.dojo.id)).get(m.id);
  const det = d.details.find((x) => x.memberId === m.id);
  let certUrl: string | null = null;
  if (det?.certificatePath) certUrl = (await supabaseService().storage.from("certificates").createSignedUrl(det.certificatePath, 600)).data?.signedUrl ?? null;
  const ownerLocked = m.role === "owner" && d.me?.role !== "owner" && m.id !== d.me?.memberId;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin/members`} className="text-sm underline">← Membership</Link>
        <h1 className="h-display text-4xl font-semibold">{m.name}</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {m.membershipNo ? `Member #${m.membershipNo}` : "No member number"}{m.referralCode && <> · invitation code <b className="num">{m.referralCode}</b></>}
          {e?.joinedAt && <> · on the roster since {e.joinedAt.slice(0, 10)}</>} · <Link className="underline" href={`/d/${dojo}/p/${m.slug}`}>public profile</Link>
          {certUrl && <> · <a className="underline" href={certUrl} target="_blank" rel="noreferrer">certificate</a></>}
        </p>
        <p className="mt-1 text-xs text-ink-soft">Level, board seats and bogu are set under Access in Membership. The member is not notified of changes made here.</p>
      </div>
      {ownerLocked ? <Notice tone="warn">Only the owner can edit the owner&apos;s record.</Notice>
        : <ProfileForm dojo={dojo} v={profileValues(d, m.id)} admin={{ memberId: m.id, email: e?.email ?? "", linked: Boolean(e?.linked) }} />}
      {d.me?.role === "owner" && (() => {
        const resets = ((d.rules as { passwordResets?: { member: string; by: string | null; at: string }[] }).passwordResets ?? []).filter((r) => r.member === m.id).reverse();
        return (
          <section className="card space-y-3 p-5">
            <h2 className="h-display text-xl font-semibold">Password <span className="text-sm font-normal text-ink-soft">(owner only)</span></h2>
            <PasswordAdmin dojo={dojo} member={m.id} hasAccount={Boolean(e?.linked)} hasEmail={Boolean(e?.email)} />
            {resets.length > 0 && <p className="text-xs text-ink-soft">Changed by the owner: {resets.slice(0, 5).map((r) => r.at.slice(0, 16).replace("T", " ")).join(", ")} (UTC). The member gets an inbox notice each time.</p>}
          </section>
        );
      })()}
    </div>
  );
}
