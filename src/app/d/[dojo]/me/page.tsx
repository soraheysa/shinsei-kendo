import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { ProfileForm } from "./ProfileForm";
import { profileValues } from "./values";

export default async function MyProfile({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const demo = d.mode === "demo";
  const memberId = d.me?.memberId ?? (demo ? d.members[0]?.id : null);
  if (!memberId) {
    return d.me
      ? <Notice>Your profile opens once your registration is confirmed. <Link className="underline" href={`/d/${dojo}/join`}>Check your registration</Link>.</Notice>
      : <Notice><Link className="underline" href={`/login?next=/d/${dojo}/me`}>Sign in</Link> to edit your profile.</Notice>;
  }
  const m = d.members.find((x) => x.id === memberId)!;
  const det = d.details.find((x) => x.memberId === memberId);
  const v = profileValues(d, memberId);
  const missing = [!det?.emergencyName && "emergency contact", !m.kendoSince && "kendo start date"].filter(Boolean);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">My profile</h1>
        <p className="mt-2 text-ink-soft">
          {m.membershipNo ? `Member #${m.membershipNo}` : "Member"}{m.referralCode && <> · invitation code <b className="num">{m.referralCode}</b></>} · <Link className="underline" href={`/d/${dojo}/p/${m.slug}`}>public profile</Link>
        </p>
      </div>
      {demo && <Notice>Preview only: editing opens once the database is connected.</Notice>}
      {!demo && missing.length > 0 && <Notice tone="warn">Please add your {missing.join(" and ")}.</Notice>}
      <ProfileForm dojo={dojo} v={v} disabled={demo} />
    </div>
  );
}
