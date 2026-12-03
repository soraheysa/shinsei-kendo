import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-4 py-16">
      <div className="text-sm font-semibold uppercase tracking-[0.2em] text-shu">真正 · Shinsei Kendo Club</div>
      <h1 className="h-display mt-3 text-5xl font-semibold sm:text-6xl">Shinsei Challengers</h1>
      <p className="mt-5 max-w-2xl text-lg text-ink-soft">
        Challenge any member to a shiai. Win to climb the Kendo Elo ladder and earn SHC, the Shinsei Hayasuburi Credit,
        then spend it on gear, buffs, nerfs, or a well-deserved break from hayasuburi.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/d/shinsei" className="btn btn-primary">Open the ladder</Link>
        <Link href="/d/shinsei/join" className="btn">Join the dojo</Link>
        <Link href="/login" className="btn">Sign in</Link>
      </div>
      <div className="mt-16 grid gap-4 sm:grid-cols-3">
        {[
          ["Kendo Elo", "Ratings that weigh ippon scoreline, bout time and experience, not just wins."],
          ["SHC economy", "Stake SHC on a bout. Upsets pay more. Every credit is traceable in a ledger."],
          ["Shiai log", "Record bouts with men, kote, do, tsuki marks. Your opponent confirms the result."],
        ].map(([t, d]) => (
          <div key={t} className="card p-5">
            <div className="h-display text-xl font-semibold">{t}</div>
            <p className="mt-2 text-sm text-ink-soft">{d}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
