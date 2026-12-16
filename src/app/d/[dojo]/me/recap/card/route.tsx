import { ImageResponse } from "next/og";
import { loadDojo } from "@/lib/data";
import { fmtElo } from "@/lib/format";
import { defaultRecapSemester, recapFor, recapSemesters } from "@/lib/recapData";

/** The share card (1080×1350 PNG) of the signed-in member's semester recap. Members only, own recap only. */
export async function GET(req: Request, { params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d || !d.me?.memberId) return new Response("Sign in first.", { status: 401 });
  const id = new URL(req.url).searchParams.get("s");
  const sem = recapSemesters(d).find((s) => s.id === id) ?? defaultRecapSemester(d);
  if (!sem) return new Response("No semester yet.", { status: 404 });
  const r = recapFor(d, d.me.memberId, sem);
  if (!r) return new Response("Not found.", { status: 404 });
  const name = d.members.find((m) => m.id === d.me!.memberId)?.name ?? "Member";
  const sign = r.eloChange > 0 ? "+" : "";
  const tile = (label: string, value: string, sub?: string) => (
    <div style={{ display: "flex", flexDirection: "column", width: 290, padding: 28, borderRadius: 28, background: "rgba(255,255,255,0.08)" }}>
      <div style={{ fontSize: 28, color: "#F2AF43" }}>{label}</div>
      <div style={{ fontSize: 64, fontWeight: 700, marginTop: 6 }}>{value}</div>
      {sub ? <div style={{ fontSize: 24, color: "#cfcfcf", marginTop: 4 }}>{sub}</div> : null}
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 72, color: "white", background: "linear-gradient(160deg, #1a1a1a 0%, #0d0d0d 55%, #3a1405 100%)", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", height: 14, width: 220, borderRadius: 7, background: "linear-gradient(90deg, #F2AF43, #EA4607)" }} />
        <div style={{ fontSize: 34, marginTop: 36, color: "#F2AF43" }}>Shinsei Challengers · {sem.name}</div>
        <div style={{ fontSize: 84, fontWeight: 700, marginTop: 10, lineHeight: 1.05 }}>{name}</div>
        <div style={{ fontSize: 38, marginTop: 18, color: "#e6e6e6" }}>Semester recap</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: 56 }}>
          {tile("Bouts", String(r.bouts), `${r.wins}W ${r.draws}D ${r.losses}L`)}
          {tile("Elo", fmtElo(r.eloEnd), `${sign}${fmtElo(r.eloChange)} this semester`)}
          {tile("Ippon", String(r.ippons), r.favourite ? `favourite: ${r.favourite.target}` : undefined)}
          {tile("Win rate", r.winRate == null ? "–" : `${r.winRate}%`, r.longestStreak > 1 ? `best streak ${r.longestStreak}` : undefined)}
          {tile("Check-ins", String(r.checkIns), "practice & training")}
          {tile("Medals", String(r.medals.length), `${r.shcIn} SHC earned`)}
        </div>
        {r.bestWin ? (
          <div style={{ display: "flex", marginTop: 40, fontSize: 32, color: "#e6e6e6" }}>Best win: beat {r.bestWin.opponent} with a {r.bestWin.chance}% chance</div>
        ) : null}
        <div style={{ display: "flex", marginTop: "auto", fontSize: 28, color: "#9a9a9a" }}>RMIT Shinsei Kendo Club</div>
      </div>
    ),
    { width: 1080, height: 1350, headers: { "Cache-Control": "private, no-store" } },
  );
}
