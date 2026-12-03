import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { JoinForm } from "./JoinForm";

export default async function Join({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const reg = d.rules.registration;
  const mine = d.me ? d.registrations.find((r) => r.profileId === d.me!.profileId && r.status === "pending") : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Join {d.dojo.name}</h1>
        <p className="mt-2 text-ink-soft">Three steps: verify your email by signing in, fill in this form, then a board member approves you. You can join Shinsei Challengers and hold {d.dojo.currency} once you&apos;re approved.</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          ["1", "Verify email", reg.studentDomains.length ? `Sign in with your email link or Google. A ${reg.studentDomains.map((x) => "@" + x).join(" / ")} address marks you as a verified student.` : "Sign in with your email link or Google."],
          ["2", "Tell us about you", `Contact, kendo background, emergency contact${reg.requireInviteCode ? ", and this semester's invite code" : ""}.`],
          ["3", "Board approval", "A board member checks your details and approves you."],
        ].map(([n, t, body]) => (
          <li key={n} className="card p-4"><div className="h-display text-2xl text-shu">{n}</div><div className="font-semibold">{t}</div><p className="mt-1 text-sm text-ink-soft">{body}</p></li>
        ))}
      </ol>

      {d.mode === "demo" ? (
        <>
          <Notice>Preview only: registration opens once the database is connected. The form below shows what applicants will fill in.</Notice>
          <JoinForm dojo={dojo} email="you@rmit.edu.vn" requireCode={reg.requireInviteCode} disabled />
        </>
      ) : !d.me ? (
        <Link href={`/login?next=/d/${dojo}/join`} className="btn btn-primary">Step 1: verify your email</Link>
      ) : d.me.memberId ? (
        <Notice>You&apos;re already a member. <Link className="underline" href={`/d/${dojo}`}>Go to the ladder</Link>.</Notice>
      ) : mine ? (
        <Notice>Thanks, {mine.preferredName || mine.fullName}. Your application from {mine.createdAt.slice(0, 10)} is waiting for a board member to approve it.</Notice>
      ) : (
        <JoinForm dojo={dojo} email={d.me.email ?? ""} requireCode={reg.requireInviteCode} />
      )}
    </div>
  );
}
