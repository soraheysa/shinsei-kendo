import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-dvh">
      <header className="brand-band">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-4 py-10 sm:py-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-horizontal.svg" alt="RMIT Shinsei Kendo Club" className="h-16 w-auto sm:h-24" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/stamp.svg" alt="" aria-hidden className="hidden h-20 w-20 rotate-[-4deg] sm:block" />
        </div>
        <div className="brand-rule" />
      </header>
      <main className="mx-auto flex max-w-5xl flex-col px-4 py-12 sm:py-16">
        <h1 className="h-display text-5xl font-semibold sm:text-6xl">Shinsei Challengers</h1>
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
    </div>
  );
}
