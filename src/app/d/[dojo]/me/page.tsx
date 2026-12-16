import { GuildPlate } from "@/components/GuildPlate";
import { PushToggle } from "@/components/PushToggle";
import { plateFor } from "@/lib/plateData";
import { AvatarForm } from "./AvatarForm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";
import { Notice } from "@/components/ui";
import { ProfileForm } from "./ProfileForm";
import { GradeClaimForm } from "./GradeClaimForm";
import { gradeLabel } from "@/lib/engine/access";
import { withdrawGradeClaim } from "../actions";
import { profileValues } from "./values";
import { TitleForm } from "./TitleForm";
import { awardId } from "@/lib/engine/season";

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
  const v = profileValues(d, memberId);
  const plate = plateFor(d, memberId);
  const myClaims = d.gradeClaims.filter((c) => c.memberId === memberId);
  const pendingClaim = myClaims.find((c) => c.status === "pending");
  const lastDecided = myClaims.find((c) => c.status === "approved" || c.status === "rejected");
  const myTitles = (d.rules.titleAwards ?? []).filter((a) => a.member === memberId);
  const missing = [!m.kendoSince && "kendo start date"].filter(Boolean); // no emergency-contact reminder (Sò, 2026-12-04)
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">My profile</h1>
        <p className="mt-2 text-ink-soft">
          {m.membershipNo ? `Member #${m.membershipNo}` : "Member"}{m.referralCode && <> · invitation code <b className="num">{m.referralCode}</b></>} · <Link className="underline" href={`/d/${dojo}/p/${m.slug}`}>public profile</Link> · <Link className="underline" href="/account/password">set or change password</Link> · <Link className="underline" href={`/d/${dojo}/me/recap`}>semester recap</Link>
        </p>
      </div>
      <PushToggle dojo={dojo} />
      {demo && <Notice>Preview only: editing opens once the database is connected.</Notice>}
      {!demo && missing.length > 0 && <Notice tone="warn">Please add your {missing.join(" and ")}.</Notice>}
      {plate && (
        <section id="plate" className="card grid items-center gap-5 p-5 sm:grid-cols-[auto_1fr]">
          <div className="w-[250px] justify-self-center"><GuildPlate p={plate} /></div>
          <div className="space-y-2">
            <h2 className="h-display text-xl font-semibold">My guild plate</h2>
            <p className="text-sm text-ink-soft">The material follows your grade; a board seat adds a border. Pronouns and date of birth are set below; only your star sign is shown. <Link className="underline" href={`/d/${dojo}/guild`}>See the Guild Hall</Link>.</p>
            <AvatarForm dojo={dojo} has={!!m.avatarUrl} disabled={demo} />
          </div>
        </section>
      )}
      <ProfileForm dojo={dojo} v={v} disabled={demo} />
      <section id="title" className="card space-y-3 p-5">
        <h2 className="h-display text-xl font-semibold">My titles</h2>
        {myTitles.length ? (
          <>
            <p className="text-sm text-ink-soft">You can show one of your titles next to your display name on the ladder, shiai log and your profile. It&apos;s up to you; the default is none.</p>
            <TitleForm dojo={dojo} disabled={demo} current={d.rules.shownTitles?.[memberId] ?? ""} options={[...myTitles].reverse().map((a) => ({ id: awardId(a), label: `${a.titleName} · ${a.seasonName}` }))} />
          </>
        ) : <p className="text-sm text-ink-soft">No titles yet. Season titles are given when a season (semester) ends; see the <Link className="underline" href={`/d/${dojo}/achievements`}>achievements page</Link>.</p>}
      </section>
      <section id="grade" className="card space-y-3 p-5">
        <h2 className="h-display text-xl font-semibold">Verify a grade (2 kyu and above)</h2>
        <p className="text-sm text-ink-soft">9 kyu to 3 kyu are given by the Board of Training after a club exam. If you already hold 2 kyu or above, send your certificate and the board will confirm it.</p>
        {pendingClaim ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-washi px-3 py-2 text-sm">
            <span className="flex-1"><b>{gradeLabel(pendingClaim.grade)}</b> sent {pendingClaim.createdAt.slice(0, 10)}, waiting for the Board of Training.</span>
            <form action={withdrawGradeClaim}><input type="hidden" name="dojo" value={dojo} /><input type="hidden" name="id" value={pendingClaim.id} /><button className="btn py-1 text-xs">Withdraw</button></form>
          </div>
        ) : <GradeClaimForm dojo={dojo} disabled={demo} />}
        {lastDecided && <p className="text-xs text-ink-soft">Last claim: {gradeLabel(lastDecided.grade)}, {lastDecided.status}{lastDecided.note ? ` (${lastDecided.note})` : ""}.</p>}
      </section>
    </div>
  );
}
