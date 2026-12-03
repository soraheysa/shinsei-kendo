import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { BankDetails, JoinForm, PaymentForm } from "./JoinForm";
import { withdrawApplication } from "../actions";

const STEPS = ["Apply", "Pay fee", "EMB confirms", "Active"];

function Tracker({ at }: { at: number }) {
  return (
    <ol className="flex flex-wrap gap-2 text-sm">
      {STEPS.map((s, i) => (
        <li key={s} className={`rounded-full border px-3 py-1 ${i < at ? "border-ok text-ok" : i === at ? "border-shu font-semibold text-shu" : "border-line text-ink-soft"}`}>
          {i < at ? "✓ " : `${i + 1}. `}{s}
        </li>
      ))}
    </ol>
  );
}

export default async function Join({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ ref?: string }> }) {
  const { dojo } = await params;
  const { ref } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const reg = d.rules.registration;
  const mine = d.me ? d.registrations.find((r) => r.profileId === d.me!.profileId) : undefined; // newest first
  const open = mine && ["pending_payment", "payment_submitted"].includes(mine.status) ? mine : undefined;
  const rejected = mine?.status === "rejected" ? mine : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Join {d.dojo.name}</h1>
        <p className="mt-2 text-ink-soft">Sign in to verify your email, fill in the form, pay the membership fee by bank transfer, and the EMB team activates you once the payment arrives.</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-4">
        {[
          ["1", "Verify email", reg.studentDomains.length ? `Sign in with your email link or Google. A ${reg.studentDomains.map((x) => "@" + x).join(" / ")} address marks you as verified RMIT.` : "Sign in with your email link or Google."],
          ["2", "Apply", "Contact, kendo background, emergency contact, and a member's referral code if you have one."],
          ["3", "Pay the fee", reg.memberTypes.every((t) => t.fee <= 0) ? "Fees for this semester are being finalised. The EMB team will tell you how to pay." : `Bank transfer, then paste the reference.${reg.memberTypes.some((t) => t.fee <= 0) ? ` Free for ${reg.memberTypes.filter((t) => t.fee <= 0).map((t) => t.label).join(", ")}.` : ""}`],
          ["4", "EMB confirms", "The membership team matches your payment and activates you. You get a member number and your own referral code."],
        ].map(([n, t, body]) => (
          <li key={n} className="card p-4"><div className="h-display text-2xl text-shu">{n}</div><div className="font-semibold">{t}</div><p className="mt-1 text-sm text-ink-soft">{body}</p></li>
        ))}
      </ol>
      {reg.referralReward > 0 && (
        <Notice>Members earn <b>{reg.referralReward} {d.dojo.currency}</b> for every newcomer who joins with their referral code{reg.newcomerBonus > 0 ? `, and the newcomer gets ${reg.newcomerBonus} ${d.dojo.currency} too` : ""}.</Notice>
      )}

      {d.mode === "demo" ? (
        <>
          <Notice>Preview only: registration opens once the database is connected. The form below shows what applicants will fill in.</Notice>
          <JoinForm dojo={dojo} email="you@rmit.edu.vn" reg={reg} referral={ref} disabled />
        </>
      ) : !d.me ? (
        <Link href={`/login?next=${encodeURIComponent(`/d/${dojo}/join${ref ? `?ref=${ref}` : ""}`)}`} className="btn btn-primary">Step 1: verify your email</Link>
      ) : d.me.memberId ? (
        <Notice>You&apos;re already a member. <Link className="underline" href={`/d/${dojo}/wallet`}>See your referral code in your wallet</Link>.</Notice>
      ) : open ? (
        <section className="card space-y-4 p-5">
          <Tracker at={open.status === "pending_payment" ? 1 : 2} />
          {open.status === "pending_payment" ? (
            <>
              <p>Thanks, {open.preferredName || open.fullName}. Your application is in. Next, pay the membership fee and tell us the transfer reference.</p>
              {open.adminNote && <Notice tone="warn">EMB team: {open.adminNote}</Notice>}
              <BankDetails reg={reg} fee={open.feeDue} name={open.fullName} />
              <PaymentForm dojo={dojo} />
            </>
          ) : (
            <p>Thanks, {open.preferredName || open.fullName}. {open.feeDue > 0 ? `We have your transfer reference (${open.paymentReference}). ` : ""}The EMB team will confirm and activate you, usually within a few days.</p>
          )}
          <form action={withdrawApplication}><input type="hidden" name="dojo" value={dojo} /><button className="btn text-xs">Withdraw application</button></form>
        </section>
      ) : (
        <>
          {rejected && <Notice tone="warn">Your last application was not approved{rejected.adminNote ? `: ${rejected.adminNote}` : "."} You can apply again below.</Notice>}
          <JoinForm dojo={dojo} email={d.me.email ?? ""} reg={reg} referral={ref} />
        </>
      )}
    </div>
  );
}
