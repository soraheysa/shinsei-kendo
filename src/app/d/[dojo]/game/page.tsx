import { notFound } from "next/navigation";
import { loadDojo } from "@/lib/data";

export default async function KendoGame({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  const d = await loadDojo(dojo);
  if (!d) notFound();
  const url = d.rules.extras?.kendoGameUrl ?? null;
  const note = d.rules.extras?.kendoGameNote ?? null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="h-display text-4xl font-semibold">Kendo Game</h1>
        <p className="mt-2 text-ink-soft">{note ?? "A kendo video game made by a club member."}</p>
      </div>
      {url ? (
        <div className="card space-y-4 p-6 text-center">
          <a href={url} target="_blank" rel="noreferrer" className="btn btn-primary px-8 py-3 text-base">Play the game ↗</a>
          <p className="text-xs text-ink-soft">Opens in a new tab.</p>
        </div>
      ) : (
        <div className="card p-6 text-center">
          <div className="h-display text-2xl font-semibold">Coming soon</div>
          <p className="mt-2 text-sm text-ink-soft">The game will appear here when it&apos;s ready. Admins can add the link from the admin desk.</p>
        </div>
      )}
    </div>
  );
}
