import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { BankDetails, JoinForm, PaymentForm } from "./JoinForm";
import { withdrawApplication } from "../actions";



function Tracker({ at, paid }: { at: number; paid: boolean }) {
  const STEPS = paid ? ["Register", "Pay fee", "EMB confirms", "Active"] : ["Register", "EMB confirms", "Active"];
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
        <h1 className="h-display text-4xl font-semibold">Join Shinsei Challengers</h1>
        <p className="mt-2 text-ink-soft">Register for the {d.dojo.name} ladder and the {d.dojo.currency} program. RMIT students and staff sign in with their RMIT email; alumni and others can use any email. The EMB team confirms each registration.</p>
      </div>
      {reg.referralReward > 0 && (
        <Notice>Members earn <b>{reg.referralReward} {d.dojo.currency}</b> for every newcomer who registers with their invitation code{reg.newcomerBonus > 0 ? `, and the newcomer gets ${reg.newcomerBonus} ${d.dojo.currency} too` : ""}.</Notice>
      )}

      {d.mode === "demo" ? (
        <>
          <Notice>Preview only: registration opens once the database is connected.</Notice>
          <JoinForm dojo={dojo} email="you@rmit.edu.vn" reg={reg} referral={ref} disabled />
        </>
      ) : !d.me ? (
        <Link href={`/login?next=${encodeURIComponent(`/d/${dojo}/join${ref ? `?ref=${ref}` : ""}`)}`} className="btn btn-primary">Step 1: verify your email</Link>
      ) : d.me.memberId ? (
        <Notice>You&apos;re registered. <Link className="underline" href={`/d/${dojo}/me`}>Edit your profile</Link> or <Link className="underline" href={`/d/${dojo}/wallet`}>see your invitation code</Link>.</Notice>
      ) : open ? (
        <section className="card space-y-4 p-5">
          <Tracker paid={open.feeDue > 0} at={open.feeDue > 0 ? (open.status === "pending_payment" ? 1 : 2) : 1} />
          {open.status === "pending_payment" ? (
            <>
              <p>Thanks, {open.displayName}. Next, pay the fee and tell us the transfer reference.</p>
              {open.adminNote && <Notice tone="warn">EMB team: {open.adminNote}</Notice>}
              <BankDetails reg={reg} fee={open.feeDue} name={open.fullName ?? open.displayName} />
              <PaymentForm dojo={dojo} />
            </>
          ) : (
            <p>Thanks, {open.displayName}. {open.feeDue > 0 ? `We have your transfer reference (${open.paymentReference}). ` : ""}The EMB team will confirm your registration, usually within a few days.</p>
          )}
          <form action={withdrawApplication}><input type="hidden" name="dojo" value={dojo} /><button className="btn text-xs">Withdraw registration</button></form>
        </section>
      ) : (
        <>
          {rejected && <Notice tone="warn">Your last registration was not approved{rejected.adminNote ? `: ${rejected.adminNote}` : "."} You can apply again below.</Notice>}
          <JoinForm dojo={dojo} email={d.me.email ?? ""} reg={reg} referral={ref} />
        </>
      )}
    </div>
  );
}
