import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { ProfileForm, type ProfileValues } from "./ProfileForm";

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
  const body = d.bodyMetrics.filter((b) => b.memberId === memberId);
  const last = (k: string) => [...body].reverse().find((b) => b.metrics[k] != null)?.metrics[k];
  const s = (x: unknown) => (x == null ? "" : String(x));
  const v: ProfileValues = {
    displayName: m.name, fullName: s(det?.fullName), phone: s(det?.phone), dateOfBirth: s(det?.dateOfBirth), studentId: s(det?.studentId),
    kendoSince: s(m.kendoSince).slice(0, 7), grade: s(m.grade), gradeIssuedOn: s(det?.gradeIssuedOn), gradeIssuedPlace: s(det?.gradeIssuedPlace), hasCertificate: Boolean(det?.certificatePath), vkfNumber: s(det?.vkfNumber), style: s(m.style), previousDojo: s(det?.previousDojo),
    heightCm: s(last("height_cm")), weightKg: s(last("weight_kg")),
    emergencyName: s(det?.emergencyName), emergencyPhone: s(det?.emergencyPhone), medicalNotes: s(det?.medicalNotes),
  };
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
