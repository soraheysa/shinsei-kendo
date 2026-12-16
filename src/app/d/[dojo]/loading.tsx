/**
 * Shown the moment a member taps a link inside the club (Sò 2026-12-16: "after tapping on something,
 * it took a while to go to that page"). Every club page loads the whole club from the database on the
 * server, so without this the old page just sat there until the new one was ready. Now the header and
 * tab bar stay, the tapped tab lights up at once, and this placeholder fills the page until it arrives.
 */
export default function Loading() {
  const bar = "animate-pulse rounded-md bg-current/10";
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="fixed inset-x-0 top-0 z-40 h-0.5 overflow-hidden" aria-hidden>
        <div className="loading-bar h-full w-1/3" style={{ background: "linear-gradient(90deg, var(--brand-amber), var(--brand))" }} />
      </div>
      <div className="space-y-3" aria-hidden>
        <div className={`${bar} h-9 w-56`} />
        <div className={`${bar} h-4 w-full max-w-xl`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-3 p-4">
            <div className={`${bar} h-5 w-40`} />
            <div className={`${bar} h-4 w-full`} />
            <div className={`${bar} h-4 w-3/4`} />
          </div>
        ))}
      </div>
    </div>
  );
}
