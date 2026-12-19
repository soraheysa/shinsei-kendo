import Link from "next/link";
import { lookOf } from "@/lib/skinData";
import { nameGradient } from "@/lib/engine/skins";
import { fmtElo } from "@/lib/format";
import { NO_ENTRY_RATING } from "@/lib/engine/entry";
import { GuildPlate } from "@/components/GuildPlate";
import { plateFor } from "@/lib/plateData";
import { notFound } from "next/navigation";
import { balances, loadDojo, standings, titleIconOf, titleOf, materialOf } from "@/lib/data";
import { TitleIcon } from "@/components/TitleIcon";
import { Delta, PlayerLink, Sparkline, Stat, TierBadge } from "@/components/ui";
import { can, isCoach, levelLabel } from "@/lib/data";
import { gradeLabel } from "@/lib/engine/access";
import { supabaseService } from "@/lib/supabase/server";
import { Coaching } from "./Coaching";
import { Stamina } from "./Stamina";
import { QuickGrade } from "./QuickGrade";
import { DecideButtons } from "../../DecideButtons";
import { Radar } from "@/components/Radar";
import { AchievementGrid } from "@/components/Achievements";
import { achievementsFor } from "@/lib/achievementsData";
import { medalPoints } from "@/lib/engine/achievements";

export default async function Profile({ params, searchParams }: { params: Promise<{ dojo: string; slug: string }>; searchParams: Promise<{ remark?: string }> }) {
  const { dojo, slug } = await params;
  const { remark: remarkPreset } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const member = d.members.find((m) => m.slug === slug);
  if (!member || member.isBank) notFound();
  const plate = plateFor(d, member.id);
  const s = standings(d).get(member.id)!;
  const bal = balances(d).get(member.id) ?? 0;
  const byId = new Map(d.members.map((m) => [m.id, m]));
  // Board members (and the member) see VKF number and certificate.
  const det = d.details.find((x) => x.memberId === member.id);
  const privateView = d.mode === "live" && (can(d.me, "manage") || d.me?.memberId === member.id);
  let certUrl: string | null = null;
  if (privateView && det?.certificatePath) {
    const { data } = await supabaseService().storage.from("certificates").createSignedUrl(det.certificatePath, 600);
    certUrl = data?.signedUrl ?? null;
  }
  // BoT and above verify grade claims and change the grade right here (Sò, 2026-12-04).
  const grader = d.mode === "live" && can(d.me, "grade");
  const claims = grader ? d.gradeClaims.filter((c) => c.memberId === member.id && c.status === "pending") : [];
  const claimUrls = new Map<string, string>();
  for (const c of claims) if (c.certificatePath) {
    const { data } = await supabaseService().storage.from("certificates").createSignedUrl(c.certificatePath, 600);
    if (data?.signedUrl) claimUrls.set(c.id, data.signedUrl);
  }
  const ach = achievementsFor(d, s);
  const medals = ach.filter((a) => a.medal).length;
  const titles = (d.rules.titleAwards ?? []).filter((a) => a.member === member.id).reverse();
  const points = [s.history[0]?.ratingBefore ?? s.rating, ...s.history.map((h) => h.ratingAfter)];

  // Head-to-head
  const h2h = new Map<string, { w: number; d: number; l: number; net: number }>();
  for (const h of s.history) {
    const r = h2h.get(h.opponent) ?? { w: 0, d: 0, l: 0, net: 0 };
    if (h.result === "W") r.w++; else if (h.result === "D") r.d++; else r.l++;
    r.net += h.ratingAfter - h.ratingBefore;
    h2h.set(h.opponent, r);
  }
  const targetTotal = Object.values(s.targets).reduce((a, b) => a + b, 0) || 1;
  const years = member.kendoSince ? Math.max(0, (Date.now() - new Date(member.kendoSince).getTime()) / 3.156e10) : null;

  // Skins (Sò, 2026-12-08): profile banner, name colour, victory hanko on wins.
  const look = lookOf(d, member.id);
  const nameStyle = look?.nameColors ? { backgroundImage: nameGradient(look.nameColors), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as React.CSSProperties : undefined;
  // eslint-disable-next-line @next/next/no-img-element
  const hankoImg = look?.hanko ? <img src={look.hanko} alt="" aria-hidden className="ml-1 inline h-5 w-5 -rotate-6 object-contain align-[-4px]" /> : null;
  return (
    <div className="space-y-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {look?.banner && <img src={look.banner} alt="" className="-mb-16 aspect-[3/1] w-full rounded-xl object-cover shadow-sm md:-mb-24" />}
      <div className={`flex flex-wrap items-end gap-4 ${look?.banner ? "relative px-4" : ""}`}>
        {plate && <div className="w-[240px]"><GuildPlate p={plate} /></div>}
        <div>
          <div className="text-sm text-ink-soft">{s.tier.role}</div>
          <h1 className="h-display text-4xl font-semibold"><span style={nameStyle}>{member.name}</span>{titleOf(d, member.id) && <span className="ml-3 align-middle text-base font-normal text-ink-soft"><TitleIcon icon={titleOf(d, member.id)!.icon} /> {titleOf(d, member.id)!.name}</span>}</h1>
          {titles.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {titles.map((t, i) => <span key={i} className="rounded-full border border-[color-mix(in_srgb,var(--shu)_40%,transparent)] px-2 py-0.5 text-xs" title={`${t.seasonName} season`}><TitleIcon icon={titleIconOf(d, t.title)} /> {t.titleName} <span className="text-ink-soft">· {t.seasonName}</span></span>)}
            </div>
          )}
          {d.me?.memberId === member.id && <Link href={`/d/${dojo}/me`} className="text-sm underline">Edit my profile</Link>}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <TierBadge tier={s.tier} />
            <span>{gradeLabel(member.grade ?? (member.dan ? `${member.dan}dan` : null))}{member.grade && !member.gradeVerified && d.mode === "live" && <span className="text-xs text-ink-soft" title="Entered by the member; not yet verified by the Board of Training"> (unverified)</span>}</span>
            <span>· {levelLabel(member.role)}{member.bogu ? " · bogu" : ""}</span>
            {years != null && <span>· {years.toFixed(1)} years of kendo</span>}
          </div>
          {privateView && (det?.vkfNumber || det?.certificatePath) && (
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-soft">
              {det?.vkfNumber && <span>VKF no. <b className="text-ink">{det.vkfNumber}</b></span>}
              {det?.certificatePath && <span>Certificate: {det.gradeIssuedOn ?? "?"}, {det.gradeIssuedPlace ?? "?"}{certUrl && <> · <a className="underline" href={certUrl} target="_blank" rel="noreferrer">view</a></>}</span>}
              <span>(visible to you and the board)</span>
            </div>
          )}
        </div>
      </div>
      {grader && (
        <section id="grade" className={`card space-y-3 p-4 ${claims.length ? "border-shu" : ""}`}>
          <h2 className="h-display text-xl font-semibold">Grade {claims.length > 0 && <span className="text-base font-normal text-shu">· {claims.length} to verify</span>}</h2>
          {claims.map((c) => (
            <div key={c.id} className="rounded-lg border border-line p-3">
              <div className="text-sm"><b>{gradeLabel(c.grade)}</b> claimed · issued {c.issuedOn ?? "?"}, {c.issuedPlace ?? "?"}
                {claimUrls.get(c.id) && <> · <a className="underline" href={claimUrls.get(c.id)} target="_blank" rel="noreferrer">view certificate</a></>}</div>
              <DecideButtons kind="grade" fields={{ dojo, id: c.id }} approve="Verify" deny="Deny" />
            </div>
          ))}
          {!claims.length && member.grade && !member.gradeVerified && <p className="text-sm text-ink-soft">{gradeLabel(member.grade)} is self-declared and not verified yet. Saving it below verifies it.</p>}
          {member.startRating === NO_ENTRY_RATING && <p className="text-sm text-ink-soft">New member: verifying a grade gives bogu (4 kyu+), shiaisha (3 kyu+) and the entry Elo for that grade, once.</p>}
          <QuickGrade dojo={dojo} member={member.id} grade={member.grade ?? null} verified={!!member.gradeVerified} />
          <p className="text-xs text-ink-soft">Only the Board of Training, admins and the owner see this.</p>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Kendo Elo" value={fmtElo(s.rating)} hint={`Peak ${fmtElo(s.peakRating)}`} />
        <Stat label="Record" value={`${s.wins}-${s.draws}-${s.losses}`} hint={s.matches ? `${Math.round((s.wins / s.matches) * 100)}% wins` : undefined} />
        <Stat label="Ippon for / against" value={`${s.ipponsFor} / ${s.ipponsAgainst}`} />
        <Stat label="K-factor now" value={(d.rules.elo.kNumerator / (s.matches + d.rules.elo.kOffset) + d.rules.elo.kFloor).toFixed(1)} hint="Lower = more stable" />
        <Stat label={d.dojo.currency} value={bal} />
      </div>

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="h-display text-xl font-semibold">Achievements <span className="text-base font-normal text-ink-soft">{medals} of {ach.length} · {ach.reduce((t, a) => t + medalPoints(a.medal), 0)} pts</span></h2>
          <Link className="text-sm underline" href={`/d/${dojo}/achievements`}>All achievements</Link>
        </div>
        <AchievementGrid items={ach} tiers={d.rules.tiers} />
      </section>

      <section className="card p-4">
        <h2 className="h-display text-xl font-semibold">Rating journey</h2>
        <Sparkline points={points} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="h-display text-xl font-semibold">Scoring targets</h2>
          <div className="mt-3 space-y-2">
            {(["men", "kote", "do", "tsuki", "hansoku"] as const).map((t) => (
              <div key={t} className="flex items-center gap-3 text-sm">
                <span className="w-16 capitalize">{t === "do" ? "Dō" : t}</span>
                <div className="h-2.5 flex-1 rounded-full bg-line">
                  <div className="h-2.5 rounded-full bg-ai" style={{ width: `${(s.targets[t] / targetTotal) * 100}%` }} />
                </div>
                <span className="num w-8 text-right">{s.targets[t]}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card overflow-x-auto">
          <h2 className="h-display px-4 pt-4 text-xl font-semibold">Head to head</h2>
          <table className="tbl mt-2">
            <thead><tr><th>Opponent</th><th className="text-right">W-D-L</th><th className="text-right">Elo net</th></tr></thead>
            <tbody>
              {[...h2h.entries()].sort((a, b) => b[1].w + b[1].d + b[1].l - (a[1].w + a[1].d + a[1].l)).map(([opp, r]) => (
                <tr key={opp}>
                  <td><PlayerLink dojo={dojo} slug={byId.get(opp)?.slug ?? opp} name={byId.get(opp)?.name ?? opp} title={titleOf(d, opp)} badge={materialOf(d, opp)} look={lookOf(d, opp)} /></td>
                  <td className="num text-right">{r.w}-{r.d}-{r.l}</td>
                  <td className="text-right"><Delta v={r.net} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {d.mode === "demo" ? (
        <div className="card grid items-center gap-4 p-4 md:grid-cols-[1fr_360px]">
          <div>
            <h2 className="h-display text-xl font-semibold">Coach assessment &amp; physical stats</h2>
            <p className="mt-2 text-sm text-ink-soft">Once the database is connected, coaches score each member on the club&apos;s ten dimensions, leave remarks, and track measurements such as weight, height, grip and pull strength, and a BoT-confirmed stamina log (hayasuburi, kirikaeshi, kakarigeiko, push-ups, running). These are private to the member and the coaching team.</p>
            <p className="mt-2 text-xs text-ink-soft">The chart shows the layout with sample numbers. It is not a real assessment.</p>
          </div>
          <Radar axes={d.rules.coaching.dimensions} series={[
            { label: "Previous (sample)", values: Object.fromEntries(d.rules.coaching.dimensions.map((k, i) => [k, 4 + ((i * 3) % 4)])), color: "var(--gold)", dashed: true },
            { label: "Latest (sample)", values: Object.fromEntries(d.rules.coaching.dimensions.map((k, i) => [k, 5 + ((i * 7) % 5)])), color: "var(--ai)" },
          ]} />
        </div>
      ) : (
        <>
          {(isCoach(d.me) || d.me?.memberId === member.id) && <Coaching d={d} memberId={member.id} dojo={dojo} preset={grader ? remarkPreset : undefined} />}
          <Stamina d={d} memberId={member.id} dojo={dojo} />
        </>
      )}

      <section className="card overflow-x-auto">
        <h2 className="h-display px-4 pt-4 text-xl font-semibold">Bout history</h2>
        <table className="tbl mt-2">
          <thead><tr><th>Date</th><th>Opponent</th><th>Result</th><th className="text-right">Score</th><th className="text-right">Win chance</th><th className="text-right">K × M</th><th className="text-right">Elo</th>{grader && <th />}</tr></thead>
          <tbody>
            {[...s.history].reverse().map((h) => (
              <tr key={h.matchId}>
                <td className="num text-ink-soft">{h.playedOn.slice(5).split("-").reverse().join("/")}</td>
                <td><PlayerLink dojo={dojo} slug={byId.get(h.opponent)?.slug ?? h.opponent} name={byId.get(h.opponent)?.name ?? h.opponent} title={titleOf(d, h.opponent)} badge={materialOf(d, h.opponent)} look={lookOf(d, h.opponent)} /></td>
                <td><span className={`font-semibold ${h.result === "W" ? "text-ok" : h.result === "L" ? "text-shu" : "text-ink-soft"}`}>{h.result === "W" ? "Win" : h.result === "L" ? "Loss" : "Draw"}</span>{h.result === "W" && hankoImg}</td>
                <td className="num text-right">{h.ipponsFor}–{h.ipponsAgainst}</td>
                <td className="num text-right">{Math.round(h.expected * 100)}%</td>
                <td className="num text-right text-ink-soft">{h.k.toFixed(1)} × {h.multiplier.toFixed(2)}</td>
                <td className="text-right"><Delta v={h.ratingAfter - h.ratingBefore} /> <span className="num text-ink-soft">→ {fmtElo(h.ratingAfter)}</span></td>
                {grader && <td className="text-right"><a className="text-xs text-ai hover:underline" href={`?remark=bout:${h.matchId}#remarks`}>Remark</a></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
