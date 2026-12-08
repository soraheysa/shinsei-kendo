import Link from "next/link";
import { notFound } from "next/navigation";
import { LEVELS, isAdmin, isEmb, isListed, levelLabel, loadDojo } from "@/lib/data";
import { gradeLabel } from "@/lib/engine/access";
import { loadDirectory } from "@/lib/directory";
import { Notice } from "@/components/ui";
import { DefaultLogins } from "./DefaultLogins";
import { AddMemberForm } from "../AddMemberForm";
import { Registrations } from "../Registrations";
import { MemberRow } from "../MemberRow";

/** Membership: add and approve members, then one list for access levels, board seats,
 *  contact details, profile editing and removal. Owner and admins only. */
export default async function Membership({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ q?: string; removed?: string; level?: string }> }) {
  const { dojo } = await params;
  const { q = "", removed, level = "" } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isAdmin(d.me)) return <Notice tone="warn">Membership is for the owner and admins.</Notice>;
  const live = d.mode === "live";
  const dir = live ? await loadDirectory(d.dojo.id) : new Map();
  const types = new Map<string, string>(d.rules.registration.memberTypes.map((t) => [t.key, t.label]));
  const needle = q.trim().toLowerCase();
  const all = d.members.filter((m) => !m.isBank && (removed ? !isListed(m) : isListed(m)));
  const rows = all
    .map((m) => ({ m, det: d.details.find((x) => x.memberId === m.id), e: dir.get(m.id) }))
    .filter(({ m }) => !level || m.role === level || (level === "shiaisha" && m.role === "member"))
    .filter(({ m, det, e }) => !needle || [m.name, det?.fullName, e?.email, det?.phone, det?.studentId, det?.vkfNumber, m.membershipNo?.toString()].some((x) => x?.toLowerCase().includes(needle)))
    .sort((a, b) => (a.m.membershipNo ?? 1e9) - (b.m.membershipNo ?? 1e9) || a.m.name.localeCompare(b.m.name));
  const removedCount = d.members.filter((m) => !m.isBank && !isListed(m)).length;
  const noLogin = live ? d.members.filter((m) => isListed(m) && dir.get(m.id)?.email && !dir.get(m.id)?.linked).length : 0;
  const levels = LEVELS.map(({ role, label, level }) => ({ role, label, level }));
  const toggleHref = `/d/${dojo}/admin/members${removed ? "" : "?removed=1"}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin panel</Link>
        <h1 className="h-display text-4xl font-semibold">Membership</h1>
        <p className="text-ink-soft">Add and approve members, set access levels and board seats, and edit or remove anyone. Only the owner and admins can open this page.</p>
      </div>

      <div className={`grid gap-6 ${isEmb(d.me) ? "lg:grid-cols-2" : ""}`}>
        <AddMemberForm dojo={dojo} />
        {isEmb(d.me) && <Registrations d={d} dojo={dojo} />}
      </div>

      {noLogin > 0 && <section className="card p-4"><h2 className="h-display mb-1 text-lg font-semibold">Sign-in accounts</h2><DefaultLogins dojo={dojo} count={noLogin} /></section>}

      <section id="directory" className="card">
        <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
          <div>
            <h2 className="h-display text-xl font-semibold">{removed ? `Removed members (${rows.length})` : `Member directory (${rows.length})`}</h2>
            <p className="text-xs text-ink-soft">{removed ? "Restored members come back as Shiaisha or Non-shiaisha; set their level again if needed." : "Access opens level, board seats, bogu and recorder, plus personal details. Edit profile changes everything else."}</p>
          </div>
          <form className="flex flex-wrap gap-2">
            <input name="q" defaultValue={q} className="input w-56 py-1 text-sm" placeholder="Search name, email, phone, ID, VKF…" />
            <select name="level" defaultValue={level} className="input w-auto py-1 text-sm" aria-label="Filter by level">
              <option value="">All levels</option>
              {levels.map((l) => <option key={l.role} value={l.role}>L{l.level} · {l.label}</option>)}
            </select>
            {removed && <input type="hidden" name="removed" value="1" />}
            <button className="btn py-1 text-sm">Filter</button>
          </form>
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-xs">
          <Link className="underline" href={toggleHref}>{removed ? "← Current members" : `Removed members (${removedCount})`}</Link>
          {!removed && (
            <details className="text-ink-soft">
              <summary className="cursor-pointer">What the levels mean</summary>
              <p className="mt-1 max-w-3xl">
                L1 Owner · L2 Admin · L3 Board (EMB: approves members, no Elo changes · BoA: discipline, no approvals or Elo · BoT: proposes Elo changes for Admin approval, no approvals or {d.dojo.currency} grants) · L4 Shiaisha: challenge and bet · L5 Non-shiaisha: bet.
                Recorder lets anyone log shiai without other powers. Admins and board members need at least one board. EMB can&apos;t join another board. BoT and BoA can&apos;t be Head or Deputy of each other.
              </p>
            </details>
          )}
        </div>
        <div className="border-t border-line">
          {rows.map(({ m, det, e }) => (
            <MemberRow key={m.id} dojo={dojo} canOwner={d.me!.role === "owner"} removed={Boolean(removed)} levels={levels}
              seats={Object.fromEntries(d.boards.filter((b) => b.memberId === m.id).map((b) => [b.board, b.position]))}
              member={{
                id: m.id, name: m.name, fullName: det?.fullName ?? null, no: m.membershipNo ?? null,
                role: m.role, levelLabel: levelLabel(m.role), grade: `${gradeLabel(m.grade ?? null)}${m.grade && !m.gradeVerified ? " (self-declared)" : ""}`,
                bogu: Boolean(m.bogu), recorder: Boolean(m.recorder),
                email: e?.email ?? null, linked: Boolean(e?.linked), phone: det?.phone ?? null,
                self: m.id === d.me!.memberId,
                canDeleteForGood: !([...d.matches, ...d.pending].some((x) => x.red === m.id || x.white === m.id) || d.ledger.some((l) => l.from === m.id || l.to === m.id)),
                details: [
                  ["Type", e?.memberType ? types.get(e.memberType) ?? e.memberType : ""],
                  ["Date of birth", det?.dateOfBirth ?? ""],
                  ["Student / staff ID", det?.studentId ?? ""],
                  ["VKF", det?.vkfNumber ?? ""],
                  ["Emergency", det?.emergencyName ? `${det.emergencyName}${det.emergencyPhone ? ` · ${det.emergencyPhone}` : ""}` : ""],
                  ["Medical", det?.medicalNotes ?? ""],
                  ["On roster since", e?.joinedAt?.slice(0, 10) ?? ""],
                ],
              }} />
          ))}
          {rows.length === 0 && <p className="px-4 py-3 text-sm text-ink-soft">No members match.</p>}
        </div>
      </section>
    </div>
  );
}
