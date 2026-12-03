import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, isListed, levelLabel, loadDojo } from "@/lib/data";
import { gradeLabel } from "@/lib/engine/access";
import { loadDirectory } from "@/lib/directory";
import { Notice } from "@/components/ui";
import { DefaultLogins } from "./DefaultLogins";

export default async function MemberDirectory({ params, searchParams }: { params: Promise<{ dojo: string }>; searchParams: Promise<{ q?: string; removed?: string }> }) {
  const { dojo } = await params;
  const { q = "", removed } = await searchParams;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  if (!isAdmin(d.me)) return <Notice tone="warn">The member directory is for the owner and admins.</Notice>;
  if (d.mode !== "live") return <Notice>The member directory opens once the database is connected.</Notice>;
  const dir = await loadDirectory(d.dojo.id);
  const types = new Map<string, string>(d.rules.registration.memberTypes.map((t) => [t.key, t.label]));
  const needle = q.trim().toLowerCase();
  const rows = d.members
    .filter((m) => !m.isBank && (removed ? !isListed(m) : isListed(m)))
    .map((m) => ({ m, det: d.details.find((x) => x.memberId === m.id), e: dir.get(m.id) }))
    .filter(({ m, det, e }) => !needle || [m.name, det?.fullName, e?.email, det?.phone, det?.studentId, det?.vkfNumber, m.membershipNo?.toString()].some((x) => x?.toLowerCase().includes(needle)))
    .sort((a, b) => (a.m.membershipNo ?? 1e9) - (b.m.membershipNo ?? 1e9) || a.m.name.localeCompare(b.m.name));
  const removedCount = d.members.filter((m) => !m.isBank && !isListed(m)).length;
  const cell = (x: string | null | undefined) => x ? x : <span className="text-ink-soft">—</span>;
  return (
    <div className="space-y-5">
      <div>
        <Link href={`/d/${dojo}/admin`} className="text-sm underline">← Admin desk</Link>
        <h1 className="h-display text-4xl font-semibold">Member directory</h1>
        <p className="text-ink-soft">Everyone&apos;s contact and personal details. Only the owner and admins can open this page. Click a name to edit.</p>
      </div>
      {(() => {
        const noLogin = d.members.filter((m) => isListed(m) && dir.get(m.id)?.email && !dir.get(m.id)?.linked).length;
        return noLogin > 0 ? <section className="card p-4"><h2 className="h-display mb-1 text-xl font-semibold">Sign-in accounts</h2><DefaultLogins dojo={dojo} count={noLogin} /></section> : null;
      })()}
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} className="input max-w-sm" placeholder="Search name, email, phone, ID, VKF…" />
        {removed && <input type="hidden" name="removed" value="1" />}
        <button className="btn">Search</button>
        <Link className="btn" href={removed ? `/d/${dojo}/admin/members` : `/d/${dojo}/admin/members?removed=1`}>{removed ? "Show current members" : `Show removed (${removedCount})`}</Link>
      </form>
      <section className="card overflow-x-auto">
        <table className="tbl min-w-[1100px]">
          <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Date of birth</th><th>Student / staff ID</th><th>Type</th><th>Level · grade</th><th>VKF</th><th>Emergency contact</th><th>Medical</th></tr></thead>
          <tbody>
            {rows.map(({ m, det, e }) => (
              <tr key={m.id}>
                <td className="num text-ink-soft">{m.membershipNo ?? "—"}</td>
                <td><Link className="font-medium underline" href={`/d/${dojo}/admin/members/${m.id}`}>{m.name}</Link>{det?.fullName && <div className="text-xs text-ink-soft">{det.fullName}</div>}</td>
                <td>{cell(e?.email)}{e && !e.linked && e.email && <div className="text-xs text-ink-soft">not signed in yet</div>}</td>
                <td className="whitespace-nowrap">{cell(det?.phone)}</td>
                <td className="whitespace-nowrap">{cell(det?.dateOfBirth)}</td>
                <td>{cell(det?.studentId)}</td>
                <td className="text-xs">{cell(e?.memberType ? types.get(e.memberType) ?? e.memberType : null)}</td>
                <td className="text-xs">{levelLabel(m.role)}{m.bogu ? " · bogu" : ""}<div className="text-ink-soft">{gradeLabel(m.grade ?? null)}</div></td>
                <td>{cell(det?.vkfNumber)}</td>
                <td className="text-xs">{det?.emergencyName ? <>{det.emergencyName}<div className="text-ink-soft">{det.emergencyPhone}</div></> : cell(null)}</td>
                <td className="max-w-[200px] text-xs">{cell(det?.medicalNotes)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="text-ink-soft">No members match.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
